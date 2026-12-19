/**
 * @typedef {Object} DownloadRequest
 * @property {DownloadItem[]} downloads - Los archivos a descargar.
 * @property {string} path - La ruta donde se guardarán los archivos descargados.
 */

import "../util.js"; // registra globalThis.VBD_UTIL

// El servidor devuelve 503 si se lanzan decenas de descargas a la vez, así que
// solo se mantienen unas pocas activas y el resto espera en cola.
const DEFAULT_MAX_ACTIVE = 3;
const QUEUE_KEY = "vbdDownloadQueue";

// URL -> nombre relativo solicitado; sirve para reafirmar la ruta en onDeterminingFilename.
const requestedNames = new Map();
const pending = []; // { id, url, filename }
const active = new Map(); // downloadId -> { id, url, filename }
const starting = new Map(); // id de cola -> item que arranca (ocupa hueco hasta confirmarse)
let maxActive = DEFAULT_MAX_ACTIVE;
let suppressDownloadUi = true;
let uiSuppressed = false;
let seq = 0;

function clampMaxActive(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_MAX_ACTIVE;
  return Math.min(10, Math.max(1, Math.round(number)));
}

function queueState() {
  const view = ({ id, url, filename }) => ({ id, url, filename });
  return {
    pending: pending.map(view),
    // Los que aún arrancan también cuentan como activos para que no desaparezcan de la UI.
    active: [
      ...[...active.values()].map(view),
      ...[...starting.values()].map((item) => ({ id: null, url: item.url, filename: item.filename })),
    ],
    maxActive,
  };
}

function saveQueue() {
  chrome.storage.session.set({ [QUEUE_KEY]: queueState() }).catch(() => {});
  syncDownloadUi();
}

// Oculta el menú/avisos de descargas del navegador mientras la cola tiene
// archivos (si el ajuste está activo) y los restaura al vaciarse.
function setDownloadUiEnabled(enabled) {
  try {
    if (typeof chrome.downloads.setUiOptions === "function") {
      const result = chrome.downloads.setUiOptions({ enabled });
      result?.catch?.(() => {});
    } else {
      chrome.downloads.setShelfEnabled?.(enabled);
    }
  } catch (err) {
    console.warn("No se pudo cambiar la UI de descargas:", err);
  }
}

function syncDownloadUi() {
  const busy = active.size + starting.size > 0 || pending.length > 0;
  const suppress = suppressDownloadUi && busy;
  if (suppress === uiSuppressed) return;
  uiSuppressed = suppress;
  setDownloadUiEnabled(!suppress);
}

function pump() {
  while (active.size + starting.size < maxActive && pending.length) {
    start(pending.shift());
  }
  saveQueue();
}

function start(item) {
  requestedNames.set(item.url, item.filename);
  starting.set(item.id, item);
  chrome.downloads.download({ url: item.url, filename: item.filename }, (downloadId) => {
    if (chrome.runtime.lastError || !downloadId) {
      starting.delete(item.id);
      console.warn("Descarga fallida:", item.filename, chrome.runtime.lastError?.message);
      saveQueue();
      pump();
      return;
    }
    // onChanged puede llegar antes que este callback (p. ej. si IDM cancela la
    // descarga al vuelo). Confirmamos el estado real para no ocupar el hueco
    // con una descarga que ya terminó; hasta aquí el hueco lo ocupó `starting`.
    chrome.downloads.search({ id: downloadId }, (items) => {
      starting.delete(item.id);
      if (items?.[0]?.state === "in_progress") {
        active.set(downloadId, item);
        console.log("Descarga iniciada:", downloadId, item.filename);
      }
      saveQueue();
      pump();
    });
  });
}

// La cola vive en storage.session para sobrevivir a reinicios del service worker.
const ready = (async () => {
  uiSuppressed = false;
  setDownloadUiEnabled(true); // limpia un bloqueo dejado por un reinicio anterior
  try {
    const stored = (await chrome.storage.session.get(QUEUE_KEY))[QUEUE_KEY];
    if (stored) {
      pending.push(...(stored.pending || []));
      seq = pending.reduce((max, item) => Math.max(max, item.id || 0), 0);
      const running = new Set(
        (await chrome.downloads.search({ state: "in_progress" })).map((item) => item.id)
      );
      for (const item of stored.active || []) {
        if (!running.has(item.id)) continue;
        active.set(item.id, item);
        requestedNames.set(item.url, item.filename);
      }
    }
    const saved = await chrome.storage.sync.get({
      maxActive: DEFAULT_MAX_ACTIVE,
      suppressDownloadUi: true,
    });
    maxActive = clampMaxActive(saved.maxActive);
    suppressDownloadUi = saved.suppressDownloadUi !== false;
  } catch (err) {
    console.warn("No se pudo restaurar la cola:", err);
  }
  pump();
})();

/**
 * Maneja las descargas enviadas por mensajes
 * @param {DownloadRequest} request - El mensaje recibido.
 */
async function handleDownloads(request) {
  const { sanitizeSegment, sanitizeFileName } = globalThis.VBD_UTIL;
  const folder =
    String(request.path || "")
      .split("/")
      .map((segment) => sanitizeSegment(segment, ""))
      .filter(Boolean)
      .join("/") || "descargas";

  await ready;
  pending.push(
    ...request.downloads.map((download) => ({
      id: ++seq,
      url: download.link,
      filename: `${folder}/${sanitizeFileName(download.name, "archivo")}`,
    }))
  );
  saveQueue();
  pump();
  return queueState();
}

function handleQueueMessage(request, sendResponse) {
  if (request.action === "queue:remove") {
    const index = pending.findIndex((item) => item.id === request.id);
    if (index !== -1) pending.splice(index, 1);
    saveQueue();
  } else if (request.action === "queue:clear") {
    pending.length = 0;
    saveQueue();
  } else if (request.action === "queue:cancel") {
    if (active.has(request.id)) {
      chrome.downloads.cancel(request.id, () => void chrome.runtime.lastError);
      active.delete(request.id);
      saveQueue();
      pump();
    }
  } else if (request.action !== "queue:get") {
    return false;
  }
  sendResponse(queueState());
  return true;
}

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
  if (!request) return;
  if (request.action === "download" && Array.isArray(request.downloads)) {
    handleDownloads(request).then((state) => sendResponse(state));
    return true;
  }
  if (typeof request.action === "string" && request.action.startsWith("queue:")) {
    ready.then(() => {
      handleQueueMessage(request, sendResponse);
    });
    return true;
  }
});

// Otras extensiones (p. ej. IDM) pueden sugerir un nombre sin carpeta y aplanar
// la descarga; volvemos a sugerir nuestra ruta relativa para las propias.
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId && item.byExtensionId !== chrome.runtime.id) return;
  const filename = requestedNames.get(item.finalUrl) || requestedNames.get(item.url);
  if (filename) suggest({ filename });
});

chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state?.current !== "complete" && delta.state?.current !== "interrupted") return;
  if (active.delete(delta.id)) {
    saveQueue();
    pump();
  }
});

// Si el usuario borra una descarga del panel, también libera su hueco.
chrome.downloads.onErased.addListener((downloadId) => {
  if (active.delete(downloadId)) {
    saveQueue();
    pump();
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync") return;
  if (changes.maxActive) {
    maxActive = clampMaxActive(changes.maxActive.newValue);
    pump();
  }
  if (changes.suppressDownloadUi) {
    suppressDownloadUi = changes.suppressDownloadUi.newValue !== false;
    syncDownloadUi();
  }
});
