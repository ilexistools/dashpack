const DB_NAME = "dashpack-browser";
const FILE_STORE = "virtual-files";
const SESSION_STORE = "sessions";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const scope = new URL(self.registration.scope);
  const requestUrl = new URL(event.request.url);
  const previewPrefix = `${scope.pathname}preview/`;

  if (!requestUrl.pathname.startsWith(previewPrefix)) {
    return;
  }

  event.respondWith(handlePreviewRequest(requestUrl, previewPrefix));
});

async function handlePreviewRequest(requestUrl, previewPrefix) {
  const relative = requestUrl.pathname.slice(previewPrefix.length);
  const slashIndex = relative.indexOf("/");
  if (slashIndex === -1) {
    return new Response("Invalid preview path", { status: 400 });
  }

  const sessionId = relative.slice(0, slashIndex);
  let filePath = relative.slice(slashIndex + 1);
  if (!filePath || filePath.endsWith("/")) {
    filePath += "index.html";
  }

  filePath = sanitizePath(decodeURIComponent(filePath));
  if (!filePath) {
    return new Response("Invalid path", { status: 400 });
  }

  const session = await loadSession(sessionId);
  if (!session || session.expiresAt <= Date.now()) {
    return new Response("Session expired", { status: 410 });
  }

  const entry = await loadFile(sessionId, filePath);
  if (!entry) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(entry.bytes, {
    status: 200,
    headers: {
      "Content-Type": entry.type,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

async function loadFile(sessionId, filePath) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(FILE_STORE, "readonly");
    const request = tx.objectStore(FILE_STORE).get(`${sessionId}:${filePath}`);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function loadSession(sessionId) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE, "readonly");
    const request = tx.objectStore(SESSION_STORE).get(sessionId);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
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

function sanitizePath(path) {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "");
  const parts = normalized.split("/").filter(Boolean);
  if (!parts.length) {
    return "";
  }

  for (const part of parts) {
    if (part === "." || part === ".." || /[\u0000-\u001f]/.test(part)) {
      return "";
    }
  }

  return parts.join("/");
}
