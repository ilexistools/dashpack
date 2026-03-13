import { loadClientConfig } from "./lib/client-config.js";
import { persistSession, cleanupExpiredSessions, clearAllSessions, registerServiceWorker } from "./lib/session-store.js";
import { runWorker } from "./lib/worker-client.js";
import { assertBrowserSupport } from "./lib/ui.js";

const scopeUrl = new URL("./", window.location.href);
const isPreviewMode = new URL(window.location.href).searchParams.has("session");

const elements = {
  html: document.documentElement,
  themeBtn: document.getElementById("themeBtn"),
  themeLbl: document.getElementById("themeLbl"),
  keyDot: document.getElementById("keyDot"),
  keyLabel: document.getElementById("keyLabel"),
  tabPack: document.getElementById("tabPack"),
  tabOpen: document.getElementById("tabOpen"),
  customPasswordToggle: document.getElementById("customPasswordToggle"),
  passwordBox: document.getElementById("passwordBox"),
  customPasswordInput: document.getElementById("customPasswordInput"),
  pastePasswordBtn: document.getElementById("pastePasswordBtn"),
  togglePasswordBtn: document.getElementById("togglePasswordBtn"),
  togglePasswordIcon: document.getElementById("togglePasswordIcon"),
  panelPack: document.getElementById("panelPack"),
  panelOpen: document.getElementById("panelOpen"),
  packInput: document.getElementById("packInput"),
  packZone: document.getElementById("packZone"),
  packZoneTitle: document.getElementById("packZoneTitle"),
  packBtn: document.getElementById("packBtn"),
  packLog: document.getElementById("packLog"),
  openInput: document.getElementById("openInput"),
  openZone: document.getElementById("openZone"),
  openZoneTitle: document.getElementById("openZoneTitle"),
  openBtn: document.getElementById("openBtn"),
  clearBtn: document.getElementById("clearBtn"),
  openLog: document.getElementById("openLog"),
};

let dashpackKey = "";

window.switchTab = switchTab;
window.resetLog = resetLog;

boot().catch((error) => {
  setKeyState("error", "falha na chave");
  resetLog("packLog", `Falha ao iniciar: ${error.message}`, "err");
  resetLog("openLog", `Falha ao iniciar: ${error.message}`, "err");
});

async function boot() {
  if (isPreviewMode) {
    document.body.classList.add("preview-mode");
    return;
  }

  assertBrowserSupport();
  initTheme();
  initDropzones();
  bindEvents();

  setKeyState("", "carregando...");
  try {
    const config = await loadClientConfig();
    dashpackKey = config.dashpackKey;
    setKeyState("loaded", "chave ok");
  } catch (error) {
    setKeyState("error", "falha na chave");
    throw error;
  }

  resetLog("packLog", "Aguardando seleção de pasta…", "info");
  resetLog("openLog", "Nenhum pacote carregado.", "info");
  refreshActionState();

  try {
    await registerServiceWorker(scopeUrl);
    await cleanupExpiredSessions();
  } catch (error) {
    appendLog("packLog", `Aviso: ${error.message}`, "warn");
    appendLog("openLog", `Aviso: ${error.message}`, "warn");
  }
}

function initTheme() {
  const saved = localStorage.getItem("dp-theme") || elements.html.getAttribute("data-theme") || "dark";
  applyTheme(saved);
  elements.themeBtn.addEventListener("click", () => {
    const next = elements.html.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem("dp-theme", next);
  });
}

function applyTheme(theme) {
  elements.html.setAttribute("data-theme", theme);
  elements.themeLbl.textContent = theme === "dark" ? "Escuro" : "Claro";
}

function initDropzones() {
  [elements.packZone, elements.openZone].forEach((zone) => {
    zone.addEventListener("dragover", (event) => {
      event.preventDefault();
      zone.classList.add("drag-over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
    zone.addEventListener("drop", () => zone.classList.remove("drag-over"));
  });
}

function bindEvents() {
  elements.packInput.addEventListener("change", handlePackSelection);
  elements.openInput.addEventListener("change", handleOpenSelection);
  elements.packBtn.addEventListener("click", handlePack);
  elements.openBtn.addEventListener("click", handleOpen);
  elements.clearBtn.addEventListener("click", handleClearCache);
  elements.customPasswordToggle.addEventListener("change", handlePasswordModeChange);
  elements.customPasswordInput.addEventListener("input", refreshActionState);
  elements.pastePasswordBtn.addEventListener("click", handlePastePassword);
  elements.togglePasswordBtn.addEventListener("click", handleTogglePasswordVisibility);
}

function switchTab(tab) {
  const isPack = tab === "pack";
  elements.tabPack.classList.toggle("active", isPack);
  elements.tabOpen.classList.toggle("active", !isPack);
  elements.panelPack.classList.toggle("active", isPack);
  elements.panelOpen.classList.toggle("active", !isPack);
}

function handlePackSelection() {
  const count = elements.packInput.files.length;
  elements.packZone.classList.toggle("selected", count > 0);
  elements.packZoneTitle.textContent = count
    ? `${count} arquivo${count !== 1 ? "s" : ""} selecionado${count !== 1 ? "s" : ""}`
    : "Selecionar pasta";
  refreshActionState();
  resetLog("packLog", count ? "" : "Aguardando seleção de pasta…", "info");
  if (count) {
    appendLog("packLog", `${count} arquivo(s) prontos para empacotamento.`, "ok");
  }
}

function handleOpenSelection() {
  const file = elements.openInput.files[0];
  elements.openZone.classList.toggle("selected", Boolean(file));
  elements.openZoneTitle.textContent = file ? file.name : "Selecionar .dashpack";
  refreshActionState();
  resetLog("openLog", file ? "" : "Nenhum pacote carregado.", "info");
  if (file) {
    appendLog("openLog", `${file.name} · ${formatBytes(file.size)}`, "ok");
  }
}

async function handlePack() {
  try {
    const files = Array.from(elements.packInput.files ?? []);
    if (!files.length) {
      throw new Error("Selecione uma pasta com arquivos.");
    }

    setBusy(elements.packBtn, true, "Processando…");
    resetLog("packLog");
    appendLog("packLog", "Iniciando Web Worker…", "info");

    const payload = {
      files: await Promise.all(files.map(async (file) => ({
        path: file.webkitRelativePath || file.name,
        bytes: await file.arrayBuffer(),
      }))),
      password: getActivePassword(),
    };

    appendLog("packLog", "Worker instanciado. Aguardando conclusão…", "info");
    const result = await runWorker("pack", payload, (message) => appendLog("packLog", message, "info"));

    const blob = new Blob([result.packageBytes], { type: "application/octet-stream" });
    downloadBlob(blob, `${result.packageName}.dashpack`);

    appendLog("packLog", "Pacote gerado com sucesso.", "ok");
    appendLog("packLog", `Arquivos: ${result.stats.fileCount}`, "ok");
    appendLog("packLog", `Saida: ${result.packageName}.dashpack`, "ok");
    appendLog("packLog", `Payload: ${formatBytes(result.stats.plainSize)} -> ${formatBytes(result.stats.compressedSize)}`, "ok");
    appendLog("packLog", `Arquivo final: ${formatBytes(result.stats.outputSize)}`, "ok");
  } catch (error) {
    appendLog("packLog", error.message, "err");
  } finally {
    setBusy(elements.packBtn, false, "Gerar .dashpack");
  }
}

async function handleOpen() {
  try {
    const file = elements.openInput.files[0];
    if (!file) {
      throw new Error("Selecione um arquivo .dashpack.");
    }

    setBusy(elements.openBtn, true, "Abrindo…");
    resetLog("openLog");
    appendLog("openLog", "Iniciando Web Worker…", "info");

    const payload = {
      packageBytes: await file.arrayBuffer(),
      password: getActivePassword(),
    };

    appendLog("openLog", "Worker instanciado. Aguardando conclusão…", "info");
    const result = await runWorker("open", payload, (message) => appendLog("openLog", message, "info"));

    const sessionId = crypto.randomUUID();
    await cleanupExpiredSessions();
    await persistSession({
      id: sessionId,
      packageName: result.manifest?.packageName ?? file.name.replace(/\.dashpack$/i, ""),
      entrypoint: result.manifest?.entrypoint ?? "index.html",
      fileCount: result.files.length,
      files: result.files,
    });

    const previewUrl = new URL(`index.html?session=${encodeURIComponent(sessionId)}`, scopeUrl);
    const previewWindow = window.open(previewUrl.href, "_blank", "noopener");
    if (!previewWindow) {
      throw new Error("O navegador bloqueou a nova guia. Permita pop-ups para este site.");
    }

    appendLog("openLog", "Pacote aberto com sucesso.", "ok");
    appendLog("openLog", `Sessao: ${sessionId}`, "ok");
    appendLog("openLog", `Nome: ${result.manifest?.packageName ?? "desconhecido"}`, "ok");
    appendLog("openLog", `Arquivos: ${result.files.length}`, "ok");
    appendLog("openLog", `Entrypoint: ${result.manifest?.entrypoint ?? "index.html"}`, "ok");
    appendLog("openLog", `Preview: ${previewUrl.href}`, "ok");
  } catch (error) {
    appendLog("openLog", error.message, "err");
  } finally {
    setBusy(elements.openBtn, false, "Abrir em nova guia");
  }
}

async function handleClearCache() {
  try {
    appendLog("openLog", "Limpando IndexedDB…", "info");
    await clearAllSessions();
    appendLog("openLog", "Cache local removido.", "ok");
  } catch (error) {
    appendLog("openLog", error.message, "err");
  }
}

function handlePasswordModeChange() {
  elements.passwordBox.classList.toggle("active", elements.customPasswordToggle.checked);
  if (!elements.customPasswordToggle.checked) {
    elements.customPasswordInput.value = "";
    elements.customPasswordInput.type = "password";
    elements.togglePasswordBtn.setAttribute("aria-label", "Mostrar senha");
    elements.togglePasswordBtn.setAttribute("title", "Mostrar senha");
    elements.togglePasswordIcon.innerHTML = '<path d="M8 3c3.302 0 5.91 2.146 7.295 4.63a.75.75 0 0 1 0 .74C13.91 10.854 11.302 13 8 13S2.09 10.854.705 8.37a.75.75 0 0 1 0-.74C2.09 5.146 4.698 3 8 3zm0 1.5c-2.545 0-4.66 1.57-5.777 3.5C3.34 9.93 5.455 11.5 8 11.5S12.66 9.93 13.777 8C12.66 6.07 10.545 4.5 8 4.5zm0 1.25a2.25 2.25 0 1 1 0 4.5a2.25 2.25 0 0 1 0-4.5zm0 1.5a.75.75 0 1 0 0 1.5a.75.75 0 0 0 0-1.5z"/>';
  }
  refreshActionState();
}

async function handlePastePassword() {
  try {
    const clipboardText = await navigator.clipboard.readText();
    elements.customPasswordInput.value = clipboardText.trim();
    refreshActionState();
    elements.customPasswordInput.focus();
  } catch (error) {
    const logId = elements.panelPack.classList.contains("active") ? "packLog" : "openLog";
    appendLog(logId, `Nao foi possivel ler a area de transferencia: ${error.message}`, "warn");
  }
}

function handleTogglePasswordVisibility() {
  const isVisible = elements.customPasswordInput.type === "text";
  elements.customPasswordInput.type = isVisible ? "password" : "text";
  elements.togglePasswordBtn.setAttribute("aria-label", isVisible ? "Mostrar senha" : "Ocultar senha");
  elements.togglePasswordBtn.setAttribute("title", isVisible ? "Mostrar senha" : "Ocultar senha");
  elements.togglePasswordIcon.innerHTML = isVisible
    ? '<path d="M8 3c3.302 0 5.91 2.146 7.295 4.63a.75.75 0 0 1 0 .74C13.91 10.854 11.302 13 8 13S2.09 10.854.705 8.37a.75.75 0 0 1 0-.74C2.09 5.146 4.698 3 8 3zm0 1.5c-2.545 0-4.66 1.57-5.777 3.5C3.34 9.93 5.455 11.5 8 11.5S12.66 9.93 13.777 8C12.66 6.07 10.545 4.5 8 4.5zm0 1.25a2.25 2.25 0 1 1 0 4.5a2.25 2.25 0 0 1 0-4.5zm0 1.5a.75.75 0 1 0 0 1.5a.75.75 0 0 0 0-1.5z"/>'
    : '<path d="M1.146 1.146a.5.5 0 1 1 .708.708l1.443 1.443A8.892 8.892 0 0 1 8 2.5c3.302 0 5.91 2.146 7.295 4.63a.75.75 0 0 1 0 .74a10.23 10.23 0 0 1-2.271 2.691l1.33 1.33a.5.5 0 0 1-.708.708l-12.5-12.5zm11.088 8.26A9.13 9.13 0 0 0 13.777 7.5C12.66 5.57 10.545 4 8 4a7.92 7.92 0 0 0-3.97 1.05l1.43 1.43A2.25 2.25 0 0 1 9.52 10.54l2.715 2.715zm-3.43-.602L6.196 6.196a1.25 1.25 0 0 0 2.608 2.608zM5.06 7.474L2.223 4.637A10.236 10.236 0 0 0 .705 7.13a.75.75 0 0 0 0 .74C2.09 10.354 4.698 12.5 8 12.5c1.12 0 2.173-.247 3.12-.68l-1.295-1.295A7.07 7.07 0 0 1 8 11C5.455 11 3.34 9.43 2.223 7.5A9.14 9.14 0 0 1 3.56 5.77l.793.793A2.24 2.24 0 0 0 5.06 7.474z"/>';
  elements.customPasswordInput.focus();
}

function getActivePassword() {
  if (!elements.customPasswordToggle.checked) {
    return dashpackKey;
  }

  const customPassword = elements.customPasswordInput.value.trim();
  if (!customPassword) {
    throw new Error("Informe a senha manual ou desmarque a opcao Senha.");
  }
  return customPassword;
}

function setKeyState(stateClass, label) {
  if (elements.keyDot) {
    elements.keyDot.classList.remove("loaded", "error");
    if (stateClass) {
      elements.keyDot.classList.add(stateClass);
    }
  }
  if (elements.keyLabel) {
    elements.keyLabel.textContent = label;
  }
  refreshActionState();
}

function refreshActionState() {
  const hasPassword = elements.customPasswordToggle.checked
    ? Boolean(elements.customPasswordInput.value.trim())
    : Boolean(dashpackKey);

  elements.packBtn.disabled = !hasPassword || elements.packInput.files.length === 0;
  elements.openBtn.disabled = !hasPassword || !elements.openInput.files[0];
}

function setBusy(button, busy, busyLabel) {
  button.disabled = busy;
  button.textContent = busy ? busyLabel : (button === elements.packBtn ? "Gerar .dashpack" : "Abrir em nova guia");
}

function appendLog(id, message, type = "info") {
  const target = document.getElementById(id);
  const line = document.createElement("span");
  line.className = `log-line ${type}`.trim();
  line.textContent = message;
  if (target.childNodes.length > 0) {
    target.appendChild(document.createTextNode("\n"));
  }
  target.appendChild(line);
  target.scrollTop = target.scrollHeight;
}

function resetLog(id, placeholder = "", type = "info") {
  const target = document.getElementById(id);
  target.innerHTML = "";
  if (placeholder) {
    appendLog(id, placeholder, type);
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(value) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(2)} MB`;
}
