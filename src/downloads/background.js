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
const NAMES_KEY = "vbdRequestedNames";
const MAX_REQUESTED_NAMES = 1000;

// URL -> nombre relativo solicitado; sirve para reafirmar la ruta en onDeterminingFilename.
// Se guarda en storage.local para que un reintento del navegador conserve la carpeta
// aunque el service worker se haya reiniciado o se haya cerrado el navegador.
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

let saveChain = Promise.resolve();
function saveQueue() {
  if (!readyDone) return;
  const snapshot = queueState();
  saveChain = saveChain
    .then(() => chrome.storage.session.set({ [QUEUE_KEY]: snapshot }))
    .catch(() => {});
  syncDownloadUi();
}

function saveRequestedNames() {
  chrome.storage.local
    .set({ [NAMES_KEY]: Object.fromEntries(requestedNames) })
    .catch(() => {});
}

function rememberRequestedName(url, filename) {
  requestedNames.delete(url);
  requestedNames.set(url, filename);
  while (requestedNames.size > MAX_REQUESTED_NAMES) {
    requestedNames.delete(requestedNames.keys().next().value);
  }
  saveRequestedNames();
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
  if (!readyDone) return;
  while (active.size + starting.size < maxActive && pending.length) {
    start(pending.shift());
  }
  saveQueue();
}

function start(item) {
  rememberRequestedName(item.url, item.filename);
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
let readyDone = false;
const ready = (async () => {
  uiSuppressed = false;
  setDownloadUiEnabled(true); // limpia un bloqueo dejado por un reinicio anterior
  try {
    const session = await chrome.storage.session.get(QUEUE_KEY);
    const stored = session[QUEUE_KEY];
    const storedNames = (await chrome.storage.local.get(NAMES_KEY))[NAMES_KEY];
    if (storedNames && typeof storedNames === "object") {
      for (const [url, filename] of Object.entries(storedNames)) {
        if (typeof url === "string" && typeof filename === "string") {
          requestedNames.set(url, filename);
        }
      }
    }
    if (stored) {
      const storedActive = stored.active || [];
      pending.push(...(stored.pending || []));
      seq = [
        ...pending,
        ...storedActive.filter((item) => Number.isFinite(item.id)),
      ].reduce((max, item) => Math.max(max, item.id || 0), 0);
      const running = await chrome.downloads.search({ state: "in_progress" });
      const runningById = new Map(running.map((item) => [item.id, item]));
      const claimed = new Set();
      for (const item of storedActive) {
        let downloadId = null;
        if (item.id != null && runningById.has(item.id)) {
          downloadId = item.id;
        } else if (item.id == null) {
          // Se guardó como "iniciando": si la descarga sí arrancó antes de dormir
          // el service worker, adoptarla para que siga ocupando su hueco.
          const match = running.find(
            (dl) =>
              !claimed.has(dl.id) &&
              (dl.url === item.url || dl.finalUrl === item.url)
          );
          if (match) downloadId = match.id;
        }
        if (downloadId == null) continue;
        claimed.add(downloadId);
        active.set(downloadId, { id: item.id, url: item.url, filename: item.filename });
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
  readyDone = true;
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
  const known = () => requestedNames.get(item.finalUrl) || requestedNames.get(item.url);
  if (readyDone) {
    const filename = known();
    if (filename) suggest({ filename });
    return;
  }
  // Debe devolver true: si el listener retorna antes de tiempo, Chromium da la
  // sugerencia por vacía; al resolver `ready` ya hay mapa restaurado.
  ready.then(() => {
    const filename = known();
    if (filename) suggest({ filename });
    else suggest();
  });
  return true;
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
