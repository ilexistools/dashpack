export function assertBrowserSupport() {
  if (!window.crypto?.subtle) {
    throw new Error("Web Crypto indisponivel neste navegador.");
  }
  if (!window.CompressionStream || !window.DecompressionStream) {
    throw new Error("CompressionStream/DecompressionStream nao disponiveis.");
  }
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service Worker nao suportado neste navegador.");
  }
  if (!window.Worker) {
    throw new Error("Web Worker nao suportado neste navegador.");
  }
}

export function setBusy(button, busy) {
  button.disabled = busy;
  button.textContent = busy ? "Processando..." : button.dataset.label;
}

export function log(target, message) {
  target.textContent = message;
}

export function appendLog(target, message) {
  target.textContent = target.textContent ? `${target.textContent}\n${message}` : message;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(value) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(2)} MB`;
}
