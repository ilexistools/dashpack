const worker = new Worker(new URL("../crypto-worker.js", import.meta.url), { type: "module" });
let currentRequestId = 0;

export function runWorker(type, payload, onProgress) {
  const id = ++currentRequestId;
  return new Promise((resolve, reject) => {
    const onMessage = (event) => {
      const message = event.data;
      if (message.type === "progress") {
        onProgress?.(message.message);
        return;
      }

      if (message.id !== id) {
        return;
      }

      worker.removeEventListener("message", onMessage);
      if (message.ok) {
        resolve(message.result);
      } else {
        reject(new Error(message.error));
      }
    };

    worker.addEventListener("message", onMessage);
    worker.postMessage({ id, type, payload }, collectTransferables(payload));
  });
}

function collectTransferables(payload) {
  const transfer = [];
  if (payload.packageBytes instanceof ArrayBuffer) {
    transfer.push(payload.packageBytes);
  }
  if (Array.isArray(payload.files)) {
    for (const file of payload.files) {
      if (file.bytes instanceof ArrayBuffer) {
        transfer.push(file.bytes);
      }
    }
  }
  return transfer;
}
