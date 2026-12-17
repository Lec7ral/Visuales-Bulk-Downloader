// Utilidades puras compartidas por content script, popup y service worker.
// Se carga como script clásico (contenido/popup) y se importa como módulo (worker),
// por eso se publica en globalThis en lugar de usar export.
(() => {
  const INVALID = /[\\/:*?"<>|]+/g;
  const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

  /** "mp4, MKV, .avi" -> ["mp4", "MKV", "avi"] (sin símbolos que rompan RegExp) */
  function parseExtensions(value) {
    if (typeof value !== "string") return [];
    return value
      .split(",")
      .map((ext) => ext.trim().replace(/[^a-z0-9]/gi, ""))
      .filter(Boolean);
  }

  /** RegExp que matchea el final del nombre de archivo, o null si no hay extensiones. */
  function extensionsToRegex(value) {
    const exts = parseExtensions(value);
    return exts.length ? new RegExp(`\\.(${exts.join("|")})$`, "i") : null;
  }

  /** Nombre decodificado del archivo apuntado por un href. */
  function fileNameFromHref(href, base) {
    try {
      return decodeURIComponent(new URL(href, base).pathname.split("/").pop() || "");
    } catch {
      return String(href).split("/").pop() || "";
    }
  }

  /** Sanea un segmento de ruta (Windows/Chrome): sin caracteres inválidos ni nombres reservados. */
  function sanitizeSegment(value, fallback = "descargas") {
    let segment = String(value ?? "")
      .replace(INVALID, "_")
      .replace(/[\u0000-\u001f]/g, "")
      .trim()
      .replace(/[. ]+$/g, "");
    if (RESERVED.test(segment)) segment = `_${segment}`;
    return segment || fallback;
  }

  /** Sanea un nombre de archivo, descartando cualquier ruta que traiga. */
  function sanitizeFileName(value, fallback = "archivo") {
    return sanitizeSegment(String(value ?? "").split(/[\\/]/).pop(), fallback);
  }

  /**
   * Ruta relativa de descarga para la página actual.
   * Si la ruta contiene un segmento "serie"/"series" (p. ej. /Series/Ingles/Serie/S02/),
   * se conservan los dos últimos niveles (serie/temporada): "Serie/S02". Con los
   * capítulos directamente en la serie queda "Serie". Se descartan carpetas
   * intermedias ajenas a la serie (p. ej. /Series/Ingles/Otra/Serie/Season 1/).
   * En películas u otros medios devuelve solo la carpeta actual.
   */
  function downloadFolder(pathname, groupSeasons = false) {
    const segments = String(pathname ?? "")
      .split("/")
      .filter(Boolean)
      .map((segment) => {
        try {
          return decodeURIComponent(segment);
        } catch {
          return segment;
        }
      });

    const current = segments[segments.length - 1] || "";
    if (!groupSeasons) return current;

    const marker = segments.findIndex((segment) => /^series?$/i.test(segment));
    if (marker === -1) return current;

    // Después de "Series" viene el subgrupo (idioma/colección) y luego la serie
    // (y su temporada, si la hay). Se conservan como máximo los dos últimos niveles.
    const after = segments.slice(marker + 1);
    return after.length >= 2 ? after.slice(Math.max(after.length - 2, 1)).join("/") : current;
  }

  globalThis.VBD_UTIL = {
    parseExtensions,
    extensionsToRegex,
    fileNameFromHref,
    sanitizeSegment,
    sanitizeFileName,
    downloadFolder,
  };
})();
