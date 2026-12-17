// Minimal bridge: lets the web know it runs inside the PC app (the UA tag is the primary signal).
"use strict";
const { contextBridge } = require("electron");
try {
  contextBridge.exposeInMainWorld("parkizmusDesktop", { version: "1.0.0", platform: process.platform });
} catch {}
