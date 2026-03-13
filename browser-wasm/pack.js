import { loadClientConfig } from "./lib/client-config.js";
import { runWorker } from "./lib/worker-client.js";
import { appendLog, assertBrowserSupport, downloadBlob, formatBytes, log, setBusy } from "./lib/ui.js";

const elements = {
  packInput: document.getElementById("packInput"),
  packButton: document.getElementById("packButton"),
  packLog: document.getElementById("packLog"),
  keyStatus: document.getElementById("keyStatus"),
};

let dashpackKey = "";

boot().catch((error) => {
  log(elements.packLog, `Falha ao iniciar: ${error.message}`);
});

async function boot() {
  assertBrowserSupport();
  const config = await loadClientConfig();
  dashpackKey = config.dashpackKey;
  elements.keyStatus.textContent = "Carregada de config.js e pronta para uso.";
  elements.packButton.addEventListener("click", handlePack);
  log(elements.packLog, "Pronto para empacotar.");
}

async function handlePack() {
  try {
    const files = Array.from(elements.packInput.files ?? []);
    if (!files.length) {
      throw new Error("Selecione uma pasta com arquivos.");
    }

    setBusy(elements.packButton, true);
    log(elements.packLog, "Preparando arquivos...");

    const payload = {
      files: await Promise.all(files.map(async (file) => ({
        path: file.webkitRelativePath || file.name,
        bytes: await file.arrayBuffer(),
      }))),
      password: dashpackKey,
    };

    const result = await runWorker("pack", payload, (message) => appendLog(elements.packLog, message));
    const blob = new Blob([result.packageBytes], { type: "application/octet-stream" });
    const filename = `${result.packageName}.dashpack`;
    downloadBlob(blob, filename);

    log(elements.packLog, [
      "Pacote gerado com sucesso.",
      `Arquivos: ${result.stats.fileCount}`,
      `Saida: ${filename}`,
      `Payload: ${formatBytes(result.stats.plainSize)} -> ${formatBytes(result.stats.compressedSize)}`,
      `Arquivo final: ${formatBytes(result.stats.outputSize)}`,
    ].join("\n"));
  } catch (error) {
    log(elements.packLog, `Erro: ${error.message}`);
  } finally {
    setBusy(elements.packButton, false);
  }
}
