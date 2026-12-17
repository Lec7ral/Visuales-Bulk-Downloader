/**
 * @typedef {Object} DownloadRequest
 * @property {DownloadItem[]} downloads - Los archivos a descargar.
 * @property {string} path - La ruta donde se guardarán los archivos descargados.
 */

import "../util.js"; // registra globalThis.VBD_UTIL

/**
 * Maneja las descargas enviadas por mensajes
 * @param {DownloadRequest} request - El mensaje recibido.
 */
// URL -> nombre relativo solicitado; sirve para reafirmar la ruta en onDeterminingFilename.
const requestedNames = new Map();

function handleDownloads(request) {
  if (!request || request.action !== "download" || !Array.isArray(request.downloads)) return;

  const { sanitizeSegment, sanitizeFileName } = globalThis.VBD_UTIL;
  const folder =
    String(request.path || "")
      .split("/")
      .map((segment) => sanitizeSegment(segment, ""))
      .filter(Boolean)
      .join("/") || "descargas";

  request.downloads.forEach((download) => {
    const name = sanitizeFileName(download.name, "archivo");
    const filename = `${folder}/${name}`;
    requestedNames.set(download.link, filename);
    chrome.downloads.download({ url: download.link, filename }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.warn("Descarga fallida:", name, chrome.runtime.lastError.message);
      } else {
        console.log("Descarga iniciada:", downloadId, name);
      }
    });
  });
}

// Otras extensiones (p. ej. IDM) pueden sugerir un nombre sin carpeta y aplanar
// la descarga; volvemos a sugerir nuestra ruta relativa para las propias.
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  if (item.byExtensionId && item.byExtensionId !== chrome.runtime.id) return;
  const filename = requestedNames.get(item.finalUrl) || requestedNames.get(item.url);
  if (filename) suggest({ filename });
});

chrome.runtime.onMessage.addListener(handleDownloads);
