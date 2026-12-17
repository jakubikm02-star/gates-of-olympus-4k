// Parkizmus pre PC – tenký Electron obal okolo https://parkizmus.vercel.app.
// Každé nasadenie webu sa tu prejaví samo, bez preinštalovania.
"use strict";
const { app, BrowserWindow, Menu, shell, session } = require("electron");
const path = require("path");

const APP_URL = "https://parkizmus.vercel.app/";
const APP_HOSTS = new Set(["parkizmus.vercel.app", "gates-of-olympus-4k.vercel.app"]);
const PARTITION = "persist:parkizmus";
const UA_TAG = " ParkizmusDesktop/" + app.getVersion();

app.setAppUserModelId("sk.parkizmus.desktop");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let win = null;

  const isAppUrl = (u) => {
    try {
      const x = new URL(u);
      return x.protocol === "https:" && APP_HOSTS.has(x.hostname);
    } catch {
      return false;
    }
  };
  const isWeb = (u) => /^https?:\/\//i.test(u);
  const offlineFile = path.join(__dirname, "offline.html");

  // Chrome-like UA without the Electron/app tokens, plus our own tag so the web knows it runs in the app.
  const baseUa = app.userAgentFallback.replace(/\s(parkizmus-desktop|Parkizmus|Electron)\/\S+/gi, "");
  app.userAgentFallback = baseUa + UA_TAG;

  function showOffline(reason) {
    if (!win || win.isDestroyed()) return;
    win.loadFile(offlineFile, { query: { r: String(reason || "") } }).catch(() => {});
  }

  function createWindow() {
    const ses = session.fromPartition(PARTITION);
    ses.setUserAgent(app.userAgentFallback);

    win = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 800,
      minHeight: 500,
      show: false,
      title: "Parkizmus",
      backgroundColor: "#0b0d10",
      autoHideMenuBar: true,
      icon: path.join(__dirname, "res", "icon.png"),
      webPreferences: {
        partition: PARTITION,
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        autoplayPolicy: "no-user-gesture-required",
        spellcheck: false,
      },
    });
    win.setMenuBarVisibility(false);
    win.once("ready-to-show", () => {
      win.maximize();
      win.show();
    });

    const wc = win.webContents;

    // F11 = celá obrazovka.
    wc.on("before-input-event", (event, input) => {
      if (input.type === "keyDown" && input.key === "F11") {
        event.preventDefault();
        win.setFullScreen(!win.isFullScreen());
      }
    });

    // Hlavné okno ostáva na hre; cudzie odkazy idú do predvoleného prehliadača.
    wc.on("will-navigate", (event, url) => {
      if (isAppUrl(url) || url.startsWith("file:")) return;
      event.preventDefault();
      if (isWeb(url)) shell.openExternal(url).catch(() => {});
    });

    // window.open: popupy hry (prihlásenie, prenos uloženia) ostanú v aplikácii, aby fungoval opener.
    wc.setWindowOpenHandler(({ url, features }) => {
      const popup = /popup|width=/i.test(features || "");
      if (isAppUrl(url) || (popup && isWeb(url))) {
        return {
          action: "allow",
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            backgroundColor: "#0b0d10",
            icon: path.join(__dirname, "res", "icon.png"),
            webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false },
          },
        };
      }
      if (isWeb(url)) shell.openExternal(url).catch(() => {});
      return { action: "deny" };
    });
    wc.on("did-create-window", (child) => child.setMenuBarVisibility(false));

    wc.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
      // -3 = ABORTED (napr. presmerovanie), to nie je chyba.
      if (!isMainFrame || code === -3 || String(url).startsWith("file:")) return;
      showOffline(desc || code);
    });
    wc.on("render-process-gone", () => showOffline("render-process-gone"));

    win.on("closed", () => {
      win = null;
    });

    win.loadURL(APP_URL).catch(() => {});
  }

  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
