import {
  DB_NAME,
  FILE_STORE,
  SESSION_STORE,
  SESSION_TTL_MS,
} from "./config.js";
import { contentTypeFor, sanitizeRelativePath } from "./format.js";

export async function persistSession({ id, packageName, entrypoint, fileCount, files }) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([FILE_STORE, SESSION_STORE], "readwrite");
    const fileStore = tx.objectStore(FILE_STORE);
    const sessionStore = tx.objectStore(SESSION_STORE);
    const createdAt = Date.now();

    sessionStore.put({
      id,
      packageName,
      entrypoint,
      fileCount,
      createdAt,
      expiresAt: createdAt + SESSION_TTL_MS,
    });

    for (const file of files) {
      const path = sanitizeRelativePath(file.path);
      fileStore.put({
        key: `${id}:${path}`,
        sessionId: id,
        path,
        type: contentTypeFor(path),
        bytes: file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength),
      });
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function cleanupExpiredSessions() {
  const db = await openDatabase();
  const expiredIds = await new Promise((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE, "readonly");
    const request = tx.objectStore(SESSION_STORE).getAll();
    request.onsuccess = () => {
      const now = Date.now();
      resolve(request.result.filter((item) => item.expiresAt <= now).map((item) => item.id));
    };
    request.onerror = () => reject(request.error);
  });

  for (const id of expiredIds) {
    await removeSession(id);
  }
}

export async function clearAllSessions() {
  const db = await openDatabase();
  const sessions = await new Promise((resolve, reject) => {
    const tx = db.transaction(SESSION_STORE, "readonly");
    const request = tx.objectStore(SESSION_STORE).getAllKeys();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  for (const id of sessions) {
    await removeSession(id);
  }
}

export async function registerServiceWorker(scopeUrl) {
  await navigator.serviceWorker.register(new URL("sw.js", scopeUrl), { scope: scopeUrl.pathname });
  await navigator.serviceWorker.ready;
}

export async function removeSession(sessionId) {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([FILE_STORE, SESSION_STORE], "readwrite");
    tx.objectStore(SESSION_STORE).delete(sessionId);

    const request = tx.objectStore(FILE_STORE).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        return;
      }

      if (typeof cursor.key === "string" && cursor.key.startsWith(`${sessionId}:`)) {
        cursor.delete();
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function openDatabase() {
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
