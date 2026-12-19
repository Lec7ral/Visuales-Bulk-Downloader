const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const VIDEO_EXTS = new Set([
  "mp4",
  "mkv",
  "avi",
  "mov",
  "wmv",
  "flv",
  "webm",
  "ogg",
  "mpg",
  "mpeg",
  "m4v",
]);
const SUB_EXTS = new Set(["srt", "txt", "ass", "vtt"]);

const X_ICON = /* html */ `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>`;

const EMPTY_ICON = /* html */ `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13l2.4-7.2A2 2 0 0 1 8.3 4.5h7.4a2 2 0 0 1 1.9 1.3L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M4 13h4l1.5 2.5h5L16 13h4" /></svg>`;

function splitName(filename) {
  const parts = String(filename || "").split("/");
  const base = parts.pop() || "";
  return { base, folder: parts.join("/") };
}

function badgeOf(base) {
  const ext = /\.([a-z0-9]+)$/i.exec(base)?.[1]?.toLowerCase() || "";
  const label = (ext || "file").slice(0, 4);
  const kind = SUB_EXTS.has(ext) ? " sub" : VIDEO_EXTS.has(ext) ? " video" : "";
  return `<span class="file-badge${kind}">${escapeHtml(label)}</span>`;
}

function pendingRow(item) {
  const { base, folder } = splitName(item.filename);
  return /* html */ `
    <div class="item">
      ${badgeOf(base)}
      <div class="item-info">
        <span class="item-name" title="${escapeHtml(base)}">${escapeHtml(base)}</span>
        <span class="item-path" title="${escapeHtml(item.filename)}">${escapeHtml(folder || "Descargas")}</span>
      </div>
      <button type="button" class="icon-btn" data-remove="${escapeHtml(item.id)}" aria-label="Quitar ${escapeHtml(base)} de la cola" title="Quitar de la cola">
        ${X_ICON}
      </button>
    </div>`;
}

function activeRow(item) {
  const { base, folder } = splitName(item.filename);
  const cancelButton =
    item.id == null
      ? ""
      : /* html */ `<button type="button" class="icon-btn" data-cancel="${escapeHtml(item.id)}" aria-label="Cancelar ${escapeHtml(base)}" title="Cancelar descarga">
          ${X_ICON}
        </button>`;
  return /* html */ `
    <div class="item active">
      ${badgeOf(base)}
      <div class="item-info">
        <span class="item-name" title="${escapeHtml(base)}">${escapeHtml(base)}</span>
        <span class="item-path" title="${escapeHtml(item.filename)}">${escapeHtml(folder || "Descargas")}</span>
        <span class="status-line"><span class="dot"></span>${item.id == null ? "Iniciando…" : "Descargando…"}</span>
      </div>
      ${cancelButton}
      <span class="progress" aria-hidden="true"></span>
    </div>`;
}

export default class Settings extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.settings = JSON.parse(JSON.stringify(globalThis.VBD_DEFAULTS));
    this.queue = { pending: [], active: [], maxActive: this.settings.maxActive };
    this.lastQueueKey = "";
    this.queueTimer = null;
  }

  async connectedCallback() {
    await this.loadSettings();
    this.render();
    this.attachEventListeners();
    this.renderQueue(this.queue, true);
    this.refreshQueue();
    this.queueTimer = setInterval(() => this.refreshQueue(), 1000);
  }

  disconnectedCallback() {
    clearInterval(this.queueTimer);
  }

  async loadSettings() {
    const data = await chrome.storage.sync.get([
      "autoDownloadSubs",
      "groupSeasons",
      "categories",
      "maxActive",
      "suppressDownloadUi",
    ]);
    if (data.autoDownloadSubs !== undefined) {
      this.settings.autoDownloadSubs = data.autoDownloadSubs;
    }
    if (data.groupSeasons !== undefined) {
      this.settings.groupSeasons = data.groupSeasons;
    }
    if (data.suppressDownloadUi !== undefined) {
      this.settings.suppressDownloadUi = data.suppressDownloadUi !== false;
    }
    if (data.maxActive !== undefined) {
      const number = Number(data.maxActive);
      this.settings.maxActive = Number.isFinite(number)
        ? Math.min(10, Math.max(1, Math.round(number)))
        : 3;
    }
    if (data.categories) {
      // Solo hereda enabled/extensions guardados; las etiquetas siempre vienen del código
      Object.keys(this.settings.categories).forEach((key) => {
        const saved = data.categories[key];
        if (!saved) return;
        if (typeof saved.enabled === "boolean") this.settings.categories[key].enabled = saved.enabled;
        if (typeof saved.extensions === "string") this.settings.categories[key].extensions = saved.extensions;
      });
    }
    this.queue.maxActive = this.settings.maxActive;
  }

  render() {
    this.shadowRoot.innerHTML = this.template() + this.styles();
  }

  template() {
    const iconUrl = escapeHtml(chrome.runtime.getURL("assets/icon128.png"));

    const categoryRows = Object.entries(this.settings.categories)
      .map(
        ([key, category]) => /* html */ `
          <div class="category-row">
            <label>
              <input
                type="checkbox"
                class="switch"
                role="switch"
                data-category="${escapeHtml(key)}"
                ${category.enabled ? "checked" : ""}
                aria-label="${escapeHtml(category.label)}"
              />
              <span class="cat-name">${escapeHtml(category.label)}</span>
            </label>
            <input
              type="text"
              class="ext"
              data-ext="${escapeHtml(key)}"
              value="${escapeHtml(category.extensions)}"
              placeholder="Extensiones separadas por coma"
              aria-label="Extensiones de ${escapeHtml(category.label)}"
              spellcheck="false"
              autocomplete="off"
            />
          </div>`
      )
      .join("");

    return /* html */ `
      <div class="popup" role="application" aria-label="Visuales Bulk Downloader">
        <header class="header">
          <img class="brand-icon" src="${iconUrl}" alt="" width="34" height="34" />
          <div>
            <h1>Visuales Bulk Downloader</h1>
            <p>visuales.uclv.cu</p>
          </div>
        </header>

        <div class="tabs" role="tablist" aria-label="Secciones del popup">
          <button
            type="button"
            class="tab"
            role="tab"
            id="tab-queue"
            data-tab="queue"
            aria-controls="panel-queue"
            aria-selected="true"
          >
            Cola <span class="badge" data-queue-badge>0</span>
          </button>
          <button
            type="button"
            class="tab"
            role="tab"
            id="tab-settings"
            data-tab="settings"
            aria-controls="panel-settings"
            aria-selected="false"
            tabindex="-1"
          >
            Ajustes
          </button>
          <button
            type="button"
            class="tab"
            role="tab"
            id="tab-help"
            data-tab="help"
            aria-controls="panel-help"
            aria-selected="false"
            tabindex="-1"
          >
            Ayuda
          </button>
        </div>

        <section class="panel" id="panel-queue" role="tabpanel" aria-labelledby="tab-queue">
          <div class="toolbar">
            <div class="field-label">
              <strong>Descargas simultáneas</strong>
              <span>El resto espera en cola</span>
            </div>
            <div class="stepper" role="group" aria-label="Descargas simultáneas">
              <button type="button" data-step="-1" aria-label="Reducir descargas simultáneas">−</button>
              <output data-max-active-output aria-live="polite">${escapeHtml(this.settings.maxActive)}</output>
              <button type="button" data-step="1" aria-label="Aumentar descargas simultáneas">+</button>
            </div>
          </div>
          <div class="queue-body" data-queue-body></div>
        </section>

        <section class="panel" id="panel-settings" role="tabpanel" aria-labelledby="tab-settings" hidden>
          <h2 class="section-title">Comportamiento</h2>
          <div class="group">
            <div class="setting">
              <div class="setting-text">
                <strong>Incluir subtítulos (.srt)</strong>
                <span>Preselecciona la casilla de subtítulos al abrir una carpeta.</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                role="switch"
                data-setting="autoDownloadSubs"
                ${this.settings.autoDownloadSubs ? "checked" : ""}
                aria-label="Incluir subtítulos"
              />
            </div>
            <div class="setting">
              <div class="setting-text">
                <strong>Agrupar temporadas por serie</strong>
                <span>Si la ruta incluye «serie» o «series», guarda como «Serie/Temporada». En películas y otros medios no cambia nada.</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                role="switch"
                data-setting="groupSeasons"
                ${this.settings.groupSeasons ? "checked" : ""}
                aria-label="Agrupar temporadas por serie"
              />
            </div>
            <div class="setting">
              <div class="setting-text">
                <strong>Silenciar avisos de descargas</strong>
                <span>Oculta el menú de descargas del navegador mientras la cola tiene archivos y lo restaura al vaciarse.</span>
              </div>
              <input
                type="checkbox"
                class="switch"
                role="switch"
                data-setting="suppressDownloadUi"
                ${this.settings.suppressDownloadUi !== false ? "checked" : ""}
                aria-label="Silenciar avisos de descargas mientras hay cola"
              />
            </div>
          </div>

          <h2 class="section-title">Categorías de archivos</h2>
          <div class="group">${categoryRows}</div>
          <p class="footnote">Elige qué tipos aparecen en la lista y ajusta sus extensiones.</p>
        </section>

        <section class="panel" id="panel-help" role="tabpanel" aria-labelledby="tab-help" hidden>
          <div class="help-card">
            <h2>Descargas en lote para <code>visuales.uclv.cu</code></h2>
            <p>
              Abre cualquier carpeta de una serie, marca los capítulos que quieras y pulsa el botón ⬇
              que aparece en la página. Los archivos se descargan en cola dentro de una carpeta con el
              nombre de la serie.
            </p>
            <p>
              Los subtítulos se incluyen con la casilla <strong>Subtítulos</strong> de la lista. En la
              pestaña <strong>Ajustes</strong> eliges qué categorías aparecen y qué extensiones tiene
              cada una.
            </p>
            <p>
              En las series, las temporadas se guardan juntas en una carpeta con el nombre de la serie;
              en películas y otros medios se usa solo la carpeta actual.
            </p>
            <p>
              En la pestaña <strong>Cola</strong> puedes ajustar cuántas descargas van a la vez, quitar
              archivos pendientes o cancelar una descarga activa.
            </p>
          </div>
          <div class="callout">
            <p>
              💡 Desactiva «Preguntar dónde se guardará cada archivo antes de descargarlo» para que las
              descargas sean automáticas.
            </p>
            <code>Configuración &gt; Descargas &gt; Preguntar dónde…</code>
          </div>
        </section>
      </div>`;
  }

  attachEventListeners() {
    const root = this.shadowRoot;
    const tabs = [...root.querySelectorAll('[role="tab"]')];

    const selectTab = (name) => {
      for (const tab of tabs) {
        const selected = tab.dataset.tab === name;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        const panel = root.querySelector(`#panel-${tab.dataset.tab}`);
        if (panel) panel.hidden = !selected;
      }
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => selectTab(tab.dataset.tab));
      tab.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        const delta = event.key === "ArrowRight" ? 1 : -1;
        const next = tabs[(index + delta + tabs.length) % tabs.length];
        next.focus();
        selectTab(next.dataset.tab);
      });
    });

    root.querySelector("#panel-queue").addEventListener("click", (event) => {
      const step = event.target.closest("[data-step]");
      if (step) {
        const value = Math.min(
          10,
          Math.max(1, this.settings.maxActive + Number(step.dataset.step))
        );
        if (value === this.settings.maxActive) return;
        this.settings.maxActive = value;
        this.queue.maxActive = value;
        this.updateStepper(value);
        chrome.storage.sync
          .set({ maxActive: value })
          .then(() => setTimeout(() => this.refreshQueue(), 150))
          .catch(() => {});
        return;
      }

      const remove = event.target.closest("[data-remove]");
      if (remove) {
        this.sendQueueAction({ action: "queue:remove", id: Number(remove.dataset.remove) });
        return;
      }

      const cancel = event.target.closest("[data-cancel]");
      if (cancel) {
        this.sendQueueAction({ action: "queue:cancel", id: Number(cancel.dataset.cancel) });
        return;
      }

      if (event.target.closest("[data-queue-clear]")) {
        this.sendQueueAction({ action: "queue:clear" });
      }
    });

    root.querySelector("#panel-settings").addEventListener("change", (event) => {
      const el = event.target;
      if (el.dataset.setting) {
        this.settings[el.dataset.setting] = el.checked;
        chrome.storage.sync.set({ [el.dataset.setting]: el.checked }).catch(() => {});
        return;
      }
      if (el.dataset.category) {
        this.settings.categories[el.dataset.category].enabled = el.checked;
        chrome.storage.sync.set({ categories: this.settings.categories }).catch(() => {});
        return;
      }
      if (el.dataset.ext) {
        this.settings.categories[el.dataset.ext].extensions = el.value;
        chrome.storage.sync.set({ categories: this.settings.categories }).catch(() => {});
      }
    });
  }

  sendQueueAction(message) {
    chrome.runtime
      .sendMessage(message)
      .then((state) => state && this.renderQueue(state, true))
      .catch(() => {});
  }

  updateStepper(value) {
    const root = this.shadowRoot;
    const output = root.querySelector("[data-max-active-output]");
    const minus = root.querySelector('[data-step="-1"]');
    const plus = root.querySelector('[data-step="1"]');
    if (output) output.textContent = String(value);
    if (minus) minus.disabled = value <= 1;
    if (plus) plus.disabled = value >= 10;
  }

  async refreshQueue() {
    let state;
    try {
      state = await chrome.runtime.sendMessage({ action: "queue:get" });
    } catch {
      return; // el service worker todavía no responde
    }
    if (state) this.renderQueue(state);
  }

  renderQueue(state, force = false) {
    if (!state) return;
    const maxNumber = Number(state.maxActive);
    const maxActive = Number.isFinite(maxNumber)
      ? Math.min(10, Math.max(1, Math.round(maxNumber)))
      : this.settings.maxActive;
    const key = JSON.stringify({ ...state, maxActive });
    this.queue = {
      pending: state.pending || [],
      active: state.active || [],
      maxActive,
    };
    if (!force && key === this.lastQueueKey) return;
    this.lastQueueKey = key;
    this.settings.maxActive = maxActive;

    const badge = this.shadowRoot.querySelector("[data-queue-badge]");
    if (badge) badge.textContent = String(this.queue.pending.length);

    this.updateStepper(maxActive);

    const body = this.shadowRoot.querySelector("[data-queue-body]");
    if (!body) return;

    const { active, pending } = this.queue;
    if (!active.length && !pending.length) {
      body.innerHTML = /* html */ `
        <div class="empty">
          ${EMPTY_ICON}
          <strong>No hay descargas en cola</strong>
          <span>Abre una carpeta en visuales.uclv.cu, marca los archivos y pulsa el botón ⬇ de la página.</span>
        </div>`;
      return;
    }

    let html = "";
    if (active.length) {
      html += /* html */ `
        <div class="section-head">
          <h2>Descargando <span class="pill">${active.length}</span></h2>
        </div>
        <div class="list">${active.map(activeRow).join("")}</div>`;
    }
    if (pending.length) {
      html += /* html */ `
        <div class="section-head">
          <h2>En cola <span class="pill">${pending.length}</span></h2>
          <button type="button" class="link-btn" data-queue-clear>Vaciar</button>
        </div>
        <div class="list">${pending.map(pendingRow).join("")}</div>`;
    }
    body.innerHTML = html;
  }

  styles() {
    return /* html */ `
      <style>
        :host {
          --bg: #1c1a1f;
          --surface: #262428;
          --surface-2: #2e2b32;
          --surface-3: #3a363f;
          --border: #3e3c40;
          --border-strong: #57535e;
          --text: #ebebeb;
          --muted: #a6a1ae;
          --accent: #e899fb;
          --accent-soft: rgba(232, 153, 251, 0.14);
          --ok: #2ea043;
          --danger: #ff9a9a;
          display: block;
        }

        * {
          box-sizing: border-box;
        }

        .popup {
          width: 380px;
          max-height: 600px;
          display: flex;
          flex-direction: column;
          background: var(--bg);
          color: var(--text);
          font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
          font-size: 13px;
          -webkit-font-smoothing: antialiased;
          overflow: hidden;
        }

        /* ---------- Header ---------- */
        .header {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 14px 14px 10px;
        }

        .brand-icon {
          flex: none;
          width: 34px;
          height: 34px;
          border-radius: 9px;
          display: block;
          box-shadow: 0 4px 14px rgba(232, 153, 251, 0.22);
        }

        .header h1 {
          margin: 0;
          font-size: 14px;
          font-weight: 650;
          letter-spacing: 0.01em;
        }

        .header p {
          margin: 1px 0 0;
          font-size: 11px;
          color: var(--muted);
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        }

        /* ---------- Tabs ---------- */
        .tabs {
          display: flex;
          gap: 4px;
          margin: 0 14px 10px;
          padding: 4px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 10px;
        }

        .tab {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 10px;
          border: 0;
          border-radius: 7px;
          background: transparent;
          color: var(--muted);
          font: inherit;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }

        .tab:hover {
          color: var(--text);
        }

        .tab[aria-selected="true"] {
          background: var(--surface-3);
          color: var(--text);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.05);
        }

        .tab:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }

        .badge {
          min-width: 18px;
          height: 18px;
          padding: 0 5px;
          border-radius: 9px;
          display: inline-grid;
          place-items: center;
          background: var(--accent-soft);
          color: var(--accent);
          font-size: 10.5px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
        }

        .tab[aria-selected="true"] .badge {
          background: var(--accent);
          color: #1b1024;
        }

        /* ---------- Panels ---------- */
        .panel {
          display: flex;
          flex-direction: column;
          gap: 8px;
          min-height: 0;
          padding: 0 14px 12px;
          overflow-y: auto;
        }

        .panel[hidden] {
          display: none;
        }

        .panel::-webkit-scrollbar {
          width: 8px;
        }

        .panel::-webkit-scrollbar-thumb {
          background: #45414a;
          border-radius: 4px;
          border: 2px solid var(--bg);
        }

        /* ---------- Queue toolbar ---------- */
        .toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 10px 12px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 12px;
          flex: none;
        }

        .field-label strong {
          display: block;
          font-size: 12.5px;
          font-weight: 600;
        }

        .field-label span {
          display: block;
          margin-top: 1px;
          font-size: 10.5px;
          color: var(--muted);
        }

        .stepper {
          display: flex;
          align-items: center;
          gap: 2px;
          padding: 2px;
          background: var(--bg);
          border: 1px solid var(--border);
          border-radius: 9px;
        }

        .stepper button {
          width: 26px;
          height: 26px;
          display: grid;
          place-items: center;
          border: 0;
          border-radius: 6px;
          background: transparent;
          color: var(--text);
          font: inherit;
          font-size: 15px;
          line-height: 1;
          cursor: pointer;
        }

        .stepper button:hover:not(:disabled) {
          background: var(--surface-3);
        }

        .stepper button:disabled {
          opacity: 0.3;
          cursor: default;
        }

        .stepper button:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 1px;
        }

        .stepper output {
          min-width: 22px;
          text-align: center;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
        }

        .queue-body {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        /* ---------- Section headers ---------- */
        .section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .section-head h2 {
          display: flex;
          align-items: center;
          gap: 6px;
          margin: 0;
          font-size: 10.5px;
          font-weight: 650;
          letter-spacing: 0.09em;
          text-transform: uppercase;
          color: var(--muted);
        }

        .pill {
          padding: 1px 7px;
          border-radius: 999px;
          background: var(--surface-3);
          color: var(--muted);
          font-size: 10px;
          font-weight: 600;
          letter-spacing: 0;
          font-variant-numeric: tabular-nums;
        }

        .link-btn {
          padding: 2px 6px;
          border: 0;
          border-radius: 5px;
          background: none;
          color: var(--muted);
          font: inherit;
          font-size: 11px;
          cursor: pointer;
        }

        .link-btn:hover {
          color: var(--danger);
          background: rgba(255, 120, 120, 0.1);
        }

        .link-btn:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 1px;
        }

        /* ---------- Queue lists ---------- */
        .list {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .item {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 8px 8px 10px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 10px;
        }

        .item.active {
          position: relative;
          overflow: hidden;
          padding-bottom: 10px;
        }

        .file-badge {
          flex: none;
          width: 34px;
          height: 34px;
          display: grid;
          place-items: center;
          border-radius: 8px;
          background: var(--surface-3);
          color: var(--muted);
          font-size: 9px;
          font-weight: 800;
          letter-spacing: 0.03em;
          text-transform: uppercase;
        }

        .file-badge.video {
          background: rgba(232, 153, 251, 0.13);
          color: #e899fb;
        }

        .file-badge.sub {
          background: rgba(125, 211, 252, 0.12);
          color: #7dd3fc;
        }

        .item-info {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 1px;
        }

        .item-name {
          font-size: 12.5px;
          font-weight: 550;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .item-path {
          font-size: 10.5px;
          color: var(--muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .status-line {
          display: flex;
          align-items: center;
          gap: 5px;
          margin-top: 1px;
          font-size: 10.5px;
          color: var(--muted);
        }

        .dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #7ee787;
          box-shadow: 0 0 0 0 rgba(126, 231, 135, 0.5);
          animation: pulse 1.6s infinite;
        }

        @keyframes pulse {
          70% {
            box-shadow: 0 0 0 6px rgba(126, 231, 135, 0);
          }
          100% {
            box-shadow: 0 0 0 0 rgba(126, 231, 135, 0);
          }
        }

        .progress {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 2px;
          background: rgba(255, 255, 255, 0.05);
          overflow: hidden;
        }

        .progress::after {
          content: "";
          position: absolute;
          top: 0;
          bottom: 0;
          width: 38%;
          background: linear-gradient(90deg, transparent, var(--accent), transparent);
          animation: slide 1.4s linear infinite;
        }

        @keyframes slide {
          from {
            transform: translateX(-100%);
          }
          to {
            transform: translateX(300%);
          }
        }

        .icon-btn {
          flex: none;
          width: 26px;
          height: 26px;
          display: grid;
          place-items: center;
          border: 0;
          border-radius: 6px;
          background: transparent;
          color: var(--muted);
          cursor: pointer;
          transition: background 0.12s, color 0.12s;
        }

        .icon-btn svg {
          width: 12px;
          height: 12px;
        }

        .icon-btn:hover {
          background: rgba(255, 120, 120, 0.13);
          color: var(--danger);
        }

        .icon-btn:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 1px;
        }

        /* ---------- Empty state ---------- */
        .empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          padding: 26px 18px;
          text-align: center;
          border: 1px dashed var(--border);
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.015);
        }

        .empty svg {
          width: 24px;
          height: 24px;
          color: var(--muted);
          opacity: 0.8;
        }

        .empty strong {
          font-size: 12.5px;
        }

        .empty span {
          max-width: 240px;
          font-size: 11px;
          line-height: 1.45;
          color: var(--muted);
        }

        /* ---------- Settings ---------- */
        .group {
          padding: 1px 12px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 12px;
        }

        .setting {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          padding: 6px 0;
          border-bottom: 1px solid var(--border);
        }

        .setting:last-child {
          border-bottom: 0;
        }

        .setting-text {
          min-width: 0;
        }

        .setting-text strong {
          display: block;
          margin-bottom: 2px;
          font-size: 12.5px;
          font-weight: 600;
        }

        .setting-text span {
          display: block;
          font-size: 10.5px;
          line-height: 1.4;
          color: var(--muted);
        }

        .switch {
          appearance: none;
          flex: none;
          width: 40px;
          height: 22px;
          margin: 1px 0 0;
          border-radius: 999px;
          background: #55525c;
          position: relative;
          cursor: pointer;
          transition: background 0.18s;
        }

        .switch::before {
          content: "";
          position: absolute;
          top: 3px;
          left: 3px;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: #fff;
          transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
        }

        .switch:checked {
          background: var(--ok);
        }

        .switch:checked::before {
          transform: translateX(18px);
        }

        .switch:focus-visible {
          outline: 2px solid var(--accent);
          outline-offset: 2px;
        }

        .section-title {
          margin: 0;
          font-size: 10.5px;
          font-weight: 650;
          letter-spacing: 0.09em;
          text-transform: uppercase;
          color: var(--muted);
        }

        .section-title + .group {
          margin-top: -4px;
        }

        .category-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 4px 0;
          border-bottom: 1px solid var(--border);
        }

        .category-row:last-child {
          border-bottom: 0;
        }

        .category-row label {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
          gap: 10px;
          cursor: pointer;
        }

        .cat-name {
          font-size: 12.5px;
          font-weight: 600;
          white-space: nowrap;
        }

        input.ext {
          flex: none;
          width: 136px;
          padding: 6px 8px;
          border: 1px solid var(--border);
          border-radius: 7px;
          background: var(--bg);
          color: var(--text);
          font: 500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          text-overflow: ellipsis;
        }

        input.ext:hover {
          border-color: var(--border-strong);
        }

        input.ext:focus {
          outline: none;
          border-color: var(--accent);
          box-shadow: 0 0 0 2px var(--accent-soft);
          text-overflow: clip;
        }

        .footnote {
          margin: 0;
          font-size: 10.5px;
          color: var(--muted);
          text-align: center;
        }

        /* ---------- Help ---------- */
        .help-card {
          padding: 12px;
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 12px;
        }

        .help-card h2 {
          margin: 0 0 8px;
          font-size: 13px;
          line-height: 1.35;
          font-weight: 650;
        }

        .help-card p {
          margin: 0 0 8px;
          font-size: 11.5px;
          line-height: 1.5;
          color: #d6d3da;
        }

        .help-card p:last-child {
          margin-bottom: 0;
        }

        .help-card strong {
          color: var(--text);
          font-weight: 600;
        }

        code {
          background: var(--surface-3);
          color: var(--accent);
          padding: 2px 5px;
          border-radius: 4px;
          font-size: 10.5px;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        }

        .callout {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 10px;
          background-color: #4d432c;
          border: 1px solid #7a6a44;
          border-radius: 8px;
        }

        .callout p {
          margin: 0;
          font-size: 11px;
          line-height: 1.45;
          color: #f0e6cf;
        }

        .callout code {
          align-self: flex-start;
          background: rgba(0, 0, 0, 0.22);
          color: #ffe9b8;
        }

        @media (prefers-reduced-motion: reduce) {
          .dot,
          .progress::after {
            animation: none;
          }
        }
      </style>`;
  }
}
