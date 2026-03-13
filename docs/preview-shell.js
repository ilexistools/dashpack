const DB_NAME = "dashpack-browser";
const FILE_STORE = "virtual-files";
const SESSION_STORE = "sessions";
const scopeUrl = new URL("./", window.location.href);
const messageNode = document.getElementById("message");
let sqlRuntime;
const sqliteCache = new Map();
const sessionId = new URL(window.location.href).searchParams.get("session");

if (sessionId && messageNode) {
  document.body.classList.add("preview-mode");
  boot().catch((error) => {
    messageNode.textContent = error.message;
  });
}

async function boot() {
  const db = await openDatabase();
  const session = await loadSession(db, sessionId);
  if (!session) {
    throw new Error("Sessao nao encontrada ou expirada.");
  }

  sqlRuntime = await initSqlJs({
    locateFile: (file) => new URL(`vendor/sqljs/${file}`, scopeUrl).href,
  });

  const entry = await loadFile(db, sessionId, session.entrypoint || "index.html");
  if (!entry) {
    throw new Error("Entrypoint do pacote nao encontrado.");
  }

  await exposeDashPackApi(db, sessionId, session);
  const html = new TextDecoder().decode(entry.bytes);
  const baseHref = new URL(`preview/${encodeURIComponent(sessionId)}/`, scopeUrl).href;
  const documentHtml = injectBaseHref(html, baseHref);
  document.open();
  document.write(documentHtml);
  document.close();
}

function injectBaseHref(html, baseHref) {
  const baseTag = `<base href="${escapeHtml(baseHref)}">`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
  }

  return `<!DOCTYPE html><html><head>${baseTag}</head><body>${html}</body></html>`;
}

function escapeHtml(value) {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

async function exposeDashPackApi(db, sessionId, session) {
  const files = await listSessionFiles(db, sessionId);
  const fileIndex = new Map(files.map((entry) => [entry.path, entry]));
  const databaseFiles = files
    .filter((entry) => /\.(sqlite|db)$/i.test(entry.path))
    .map((entry) => entry.path)
    .sort();

  window.DashPack = {
    session: {
      id: sessionId,
      packageName: session.packageName,
      entrypoint: session.entrypoint,
      fileCount: session.fileCount,
    },
    listFiles() {
      return files.map((entry) => entry.path);
    },
    listDatabases() {
      return [...databaseFiles];
    },
    async getFileBytes(path) {
      const normalized = normalizePath(path);
      const entry = fileIndex.get(normalized);
      if (!entry) {
        throw new Error(`Arquivo nao encontrado no pacote: ${normalized}`);
      }
      return new Uint8Array(entry.bytes);
    },
    async getFileText(path) {
      const bytes = await this.getFileBytes(path);
      return new TextDecoder().decode(bytes);
    },
    sqlite: {
      available: true,
      listDatabases() {
        return [...databaseFiles];
      },
      async open(path) {
        const normalized = normalizePath(path ?? databaseFiles[0]);
        if (!normalized) {
          throw new Error("Nenhum banco SQLite disponivel no pacote.");
        }

        if (!databaseFiles.includes(normalized)) {
          throw new Error(`Banco SQLite nao encontrado no pacote: ${normalized}`);
        }

        return openSqliteHandle(fileIndex, normalized);
      },
      async query(path, sql, params = []) {
        const handle = await this.open(path);
        return handle.query(sql, params);
      },
      async exec(path, sql, params = []) {
        const handle = await this.open(path);
        return handle.exec(sql, params);
      },
      async tables(path) {
        const handle = await this.open(path);
        return handle.tables();
      },
    },
  };
}

async function openSqliteHandle(fileIndex, path) {
  if (!sqliteCache.has(path)) {
    const entry = fileIndex.get(path);
    const bytes = new Uint8Array(entry.bytes);
    const database = new sqlRuntime.Database(bytes);
    sqliteCache.set(path, database);
  }

  const database = sqliteCache.get(path);
  return {
    path,
    exec(sql, params = []) {
      return database.exec(sql, params);
    },
    query(sql, params = []) {
      const result = database.exec(sql, params);
      return mapExecResult(result);
    },
    queryOne(sql, params = []) {
      return this.query(sql, params)[0] ?? null;
    },
    tables() {
      return this.query(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      ).map((row) => row.name);
    },
    close() {
      database.close();
      sqliteCache.delete(path);
    },
  };
}

function mapExecResult(result) {
  if (!result.length) {
    return [];
  }

  const first = result[0];
  return first.values.map((row) => Object.fromEntries(first.columns.map((column, index) => [column, row[index]])));
}

function normalizePath(path) {
  if (!path) {
    return "";
  }
  return path.replace(/\\/g, "/").replace(/^\/+/, "").split("/").filter(Boolean).join("/");
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FILE_STORE)) {
        db.createObjectStore(FILE_STORE, { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains(SESSION_STORE)) {
        db.createObjectStore(SESSION_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function loadSession(db, sessionId) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE, "readonly");
    const request = tx.objectStore(SESSION_STORE).get(sessionId);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
}

function loadFile(db, sessionId, path) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, "readonly");
    const request = tx.objectStore(FILE_STORE).get(`${sessionId}:${path}`);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
}

function listSessionFiles(db, sessionId) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, "readonly");
    const request = tx.objectStore(FILE_STORE).getAll();
    request.onsuccess = () => {
      resolve(request.result.filter((entry) => entry.sessionId === sessionId));
    };
    request.onerror = () => reject(request.error);
  });
}
