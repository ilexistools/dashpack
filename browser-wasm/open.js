import { loadClientConfig } from "./lib/client-config.js";
import { persistSession, cleanupExpiredSessions, clearAllSessions, registerServiceWorker } from "./lib/session-store.js";
import { runWorker } from "./lib/worker-client.js";
import { appendLog, assertBrowserSupport, log, setBusy } from "./lib/ui.js";

const scopeUrl = new URL("./", window.location.href);
const elements = {
  openInput: document.getElementById("openInput"),
  openButton: document.getElementById("openButton"),
  openLog: document.getElementById("openLog"),
  keyStatus: document.getElementById("keyStatus"),
  clearCacheButton: document.getElementById("clearCacheButton"),
  viewerStatus: document.getElementById("viewerStatus"),
};

let dashpackKey = "";

boot().catch((error) => {
  log(elements.openLog, `Falha ao iniciar: ${error.message}`);
});

async function boot() {
  assertBrowserSupport();
  const config = await loadClientConfig();
  dashpackKey = config.dashpackKey;
  elements.keyStatus.textContent = "Carregada de config.js e pronta para uso.";
  await registerServiceWorker(scopeUrl);
  await cleanupExpiredSessions();

  elements.openButton.addEventListener("click", handleOpen);
  elements.clearCacheButton.addEventListener("click", handleClearCache);
  log(elements.openLog, "Pronto para abrir um pacote.");
}

async function handleOpen() {
  try {
    const file = elements.openInput.files?.[0];
    if (!file) {
      throw new Error("Selecione um arquivo .dashpack.");
    }

    setBusy(elements.openButton, true);
    log(elements.openLog, "Lendo pacote...");

    const result = await runWorker("open", {
      packageBytes: await file.arrayBuffer(),
      password: dashpackKey,
    }, (message) => appendLog(elements.openLog, message));

    const sessionId = crypto.randomUUID();
    await cleanupExpiredSessions();
    await persistSession({
      id: sessionId,
      packageName: result.manifest?.packageName ?? file.name.replace(/\.dashpack$/i, ""),
      entrypoint: result.manifest?.entrypoint ?? "index.html",
      fileCount: result.files.length,
      files: result.files,
    });

    await navigator.serviceWorker.ready;
    const previewUrl = new URL(`preview-shell.html?session=${encodeURIComponent(sessionId)}`, scopeUrl);
    const previewWindow = window.open(previewUrl.href, "_blank", "noopener");
    if (!previewWindow) {
      throw new Error("O navegador bloqueou a nova guia. Permita pop-ups para este site.");
    }

    elements.viewerStatus.textContent = `${result.manifest?.packageName ?? file.name} com ${result.files.length} arquivos.`;
    log(elements.openLog, [
      "Pacote aberto com sucesso.",
      `Sessao: ${sessionId}`,
      `Nome: ${result.manifest?.packageName ?? "desconhecido"}`,
      `Arquivos: ${result.files.length}`,
      `Entrypoint: ${result.manifest?.entrypoint ?? "index.html"}`,
      `Preview: ${previewUrl.href}`,
    ].join("\n"));
  } catch (error) {
    log(elements.openLog, `Erro: ${error.message}`);
    elements.viewerStatus.textContent = "Falha ao abrir o pacote.";
  } finally {
    setBusy(elements.openButton, false);
  }
}

async function handleClearCache() {
  try {
    await clearAllSessions();
    elements.viewerStatus.textContent = "Cache limpo.";
    log(elements.openLog, "Sessoes locais removidas.");
  } catch (error) {
    log(elements.openLog, `Erro ao limpar cache: ${error.message}`);
  }
}
