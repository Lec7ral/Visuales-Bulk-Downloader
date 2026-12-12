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
    chrome.downloads.download({ url: download.link, filename: `${folder}/${name}` }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.warn("Descarga fallida:", name, chrome.runtime.lastError.message);
      } else {
        console.log("Descarga iniciada:", downloadId, name);
      }
    });
  });
}

chrome.runtime.onMessage.addListener(handleDownloads);
