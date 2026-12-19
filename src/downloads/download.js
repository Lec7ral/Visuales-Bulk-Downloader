/**
 * @typedef {Object} DownloadItem
 * @property {string} name - Nombre del archivo
 * @property {boolean} isSelected - Está o no seleccionado
 * @property {string} link - URL del item
 */

const { extensionsToRegex, fileNameFromHref, downloadFolder } = globalThis.VBD_UTIL;

async function main() {
  if (document.getElementById("vbd-root")) return; // ya inyectado

  // 1. Ajustes guardados sobre los valores por defecto
  const defaults = JSON.parse(JSON.stringify(globalThis.VBD_DEFAULTS));
  const saved = await chrome.storage.sync.get(["autoDownloadSubs", "groupSeasons", "categories"]);
  const autoDownloadSubs = saved.autoDownloadSubs ?? defaults.autoDownloadSubs;
  const groupSeasons = saved.groupSeasons ?? defaults.groupSeasons;
  const categories = defaults.categories;
  if (saved.categories) {
    Object.keys(categories).forEach((key) => {
      const cat = saved.categories[key];
      if (!cat) return;
      if (typeof cat.enabled === "boolean") categories[key].enabled = cat.enabled;
      if (typeof cat.extensions === "string") categories[key].extensions = cat.extensions;
    });
  }

  // 2. Detección de archivos por extensión
  const generalRegex = extensionsToRegex(
    Object.entries(categories)
      .filter(([key, cat]) => cat.enabled && key !== "subtitles") // los subs se manejan aparte
      .map(([, cat]) => cat.extensions)
      .join(",")
  );
  const subsRegex = categories.subtitles?.enabled
    ? extensionsToRegex(categories.subtitles.extensions)
    : null;

  const links = [...document.querySelectorAll("a[href]")];
  const seen = new Set();
  const match = (regex) => {
    if (!regex) return [];
    const result = [];
    for (const a of links) {
      const name = fileNameFromHref(a.getAttribute("href"), location.href);
      if (!regex.test(name) || seen.has(a.href)) continue; // un mismo enlace puede repetirse
      seen.add(a.href);
      result.push({ name, link: a.href });
    }
    return result;
  };

  const generalItems = match(generalRegex).map((item) => ({ ...item, isSelected: false }));
  const subsItems = match(subsRegex).map((item) => ({ ...item, isSelected: true }));

  if (generalItems.length === 0 && subsItems.length === 0) return;

  // 3. Estilos e interfaz (solo si hay algo que mostrar)
  const style = document.createElement("style");
  style.textContent = globalStyles;
  document.head.appendChild(style);

  const downloadButton = document.createElement("button");
  downloadButton.className = "download-button";
  downloadButton.textContent = "⬇";
  downloadButton.title = "Descargar seleccionados";
  downloadButton.addEventListener("click", startDownloads);

  const selectAllButton = document.createElement("button");
  selectAllButton.className = "vbd-button";
  selectAllButton.addEventListener("click", toggleAll);

  const title = document.createElement("h4");
  title.className = "subtitle";
  title.textContent = "📁 Archivos en esta carpeta:";

  const itemsView = document.createElement("div");
  itemsView.id = "vbd-root";
  itemsView.className = "items-view";

  const status = document.createElement("div");
  status.className = "vbd-status";
  status.hidden = true;

  const anchor = document.querySelector("h1") || document.body.firstElementChild;
  anchor.insertAdjacentElement("afterend", itemsView);
  anchor.insertAdjacentElement("afterend", selectAllButton);
  anchor.insertAdjacentElement("afterend", title);
  document.body.append(downloadButton, status);

  let includeSubs = subsItems.length > 0 && autoDownloadSubs;

  renderView();

  // 4. Lógica de la vista
  function createRow(item, key) {
    const row = document.createElement("div");
    row.className = "download-item" + (item.isSelected ? " checked" : "");
    row.dataset.key = key;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.isSelected;

    const label = document.createElement("h4");
    label.textContent = item.name;

    row.append(checkbox, label);
    row.addEventListener("click", () => toggle(key));
    return row;
  }

  function allSelected() {
    return generalItems.every((item) => item.isSelected) && (subsItems.length === 0 || includeSubs);
  }

  function renderView() {
    itemsView.textContent = "";
    generalItems.forEach((item, index) => itemsView.append(createRow(item, String(index))));
    if (subsItems.length > 0) {
      itemsView.append(
        createRow({ name: `📄 Subtítulos (${subsItems.length})`, isSelected: includeSubs }, "subs")
      );
    }

    selectAllButton.textContent = allSelected() ? "☐ Deseleccionar todos" : "☑ Seleccionar todos";
    const hasSelection = generalItems.some((item) => item.isSelected) || includeSubs;
    downloadButton.style.display = hasSelection ? "block" : "none";
  }

  function toggle(key) {
    if (key === "subs") includeSubs = !includeSubs;
    else generalItems[Number(key)].isSelected = !generalItems[Number(key)].isSelected;
    renderView();
  }

  function toggleAll() {
    const select = !allSelected();
    generalItems.forEach((item) => (item.isSelected = select));
    if (subsItems.length > 0) includeSubs = select;
    renderView();
  }

  // 5. Descarga
  let statusTimer;
  function showStatus(text, isError = false) {
    status.textContent = text;
    status.hidden = false;
    status.classList.toggle("error", isError);
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (status.hidden = true), isError ? 6000 : 2500);
  }

  async function startDownloads() {
    const downloads = generalItems.filter((item) => item.isSelected);
    if (includeSubs) downloads.push(...subsItems);
    if (downloads.length === 0) return;
    downloadButton.disabled = true; // evita encolar el mismo lote dos veces
    try {
      const state = await chrome.runtime.sendMessage({
        action: "download",
        downloads,
        path: downloadFolder(location.pathname, groupSeasons),
      });
      const waiting = state?.pending?.length;
      showStatus(`✓ ${downloads.length} añadidos a la cola${waiting ? ` (${waiting} esperando)` : ""}`);
    } catch (err) {
      // La extensión se recargó o actualizó con la pestaña abierta.
      console.warn("[VBD] No se pudo encolar:", err);
      showStatus("No se pudo encolar: recarga la página (la extensión se actualizó).", true);
    } finally {
      downloadButton.disabled = false;
    }
  }
}

// Refrescar la vista si cambian los ajustes que afectan a esta página
// (maxActive solo afecta a la cola del service worker y no requiere recargar).
let reloadTimer;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync" || !document.getElementById("vbd-root")) return;
  if (!["autoDownloadSubs", "groupSeasons", "categories"].some((key) => key in changes)) return;
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => location.reload(), 400);
});

main().catch((err) => console.error("[VBD] error:", err));
