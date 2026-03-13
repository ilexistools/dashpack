import { app, BrowserWindow, shell } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer } from "./static-server.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let serverHandle;

function resolveWebRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "browser-wasm");
  }
  return path.resolve(__dirname, "../browser-wasm");
}

async function createMainWindow() {
  if (!serverHandle) {
    serverHandle = await startStaticServer(resolveWebRoot());
  }

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    backgroundColor: "#0e1117",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const targetUrl = new URL(url);
    const localOrigin = new URL(serverHandle.origin);
    const sameLocalApp = targetUrl.origin === localOrigin.origin;

    if (!sameLocalApp) {
      shell.openExternal(url);
      return { action: "deny" };
    }

    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 1280,
        height: 860,
        minWidth: 960,
        minHeight: 640,
        autoHideMenuBar: true,
        backgroundColor: "#0e1117",
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
        },
      },
    };
  });

  await mainWindow.loadURL(`${serverHandle.origin}/index.html`);
}

app.whenReady().then(async () => {
  await createMainWindow();

  app.on("activate", async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", async () => {
  if (serverHandle) {
    await serverHandle.close();
    serverHandle = null;
  }
});
