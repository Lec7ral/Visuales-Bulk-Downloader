export default class Settings extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.settings = JSON.parse(JSON.stringify(globalThis.VBD_DEFAULTS));
  }

  async connectedCallback() {
    await this.loadSettings();
    this.render();
    this.attachEventListeners();
  }

  async loadSettings() {
    const data = await chrome.storage.sync.get(["autoDownloadSubs", "groupSeasons", "categories"]);
    if (data.autoDownloadSubs !== undefined) {
      this.settings.autoDownloadSubs = data.autoDownloadSubs;
    }
    if (data.groupSeasons !== undefined) {
      this.settings.groupSeasons = data.groupSeasons;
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
  }

  render() {
    this.shadowRoot.innerHTML = this.template() + this.styles();
  }

  template() {
    const categoryRows = Object.entries(this.settings.categories)
      .map(
        ([key, category]) => /*html*/ `
          <div class="category">
            <label class="row">
              <span>${category.label}</span>
              <input type="checkbox" role="switch" data-category="${key}" ${
                category.enabled ? "checked" : ""
              }>
            </label>
            <input
              type="text"
              id="${key}-extensions"
              value="${category.extensions.replace(/"/g, "&quot;")}"
              placeholder="Extensiones separadas por coma"
            >
          </div>`
      )
      .join("");

    return /*html*/ `
      <div class="container">
        <label class="row">
          <span>Incluir subtítulos (.srt)</span>
          <input type="checkbox" role="switch" data-auto-subs ${
            this.settings.autoDownloadSubs ? "checked" : ""
          }>
        </label>
        <label class="row">
          <span>Agrupar temporadas por serie</span>
          <input type="checkbox" role="switch" data-group-seasons ${
            this.settings.groupSeasons ? "checked" : ""
          }>
        </label>
        <p class="hint">Si la ruta incluye «serie» o «series», guarda como «Serie/Temporada». En películas y otros medios no cambia nada.</p>
        <hr>
        <h3>Categorías de archivos</h3>
        <p class="hint">Elige qué tipos de archivo aparecen en la lista y ajusta sus extensiones si hace falta.</p>
        ${categoryRows}
      </div>
    `;
  }

  attachEventListeners() {
    this.shadowRoot.querySelector("[data-auto-subs]").addEventListener("change", (e) => {
      this.settings.autoDownloadSubs = e.target.checked;
      chrome.storage.sync.set({ autoDownloadSubs: e.target.checked });
    });

    this.shadowRoot.querySelector("[data-group-seasons]").addEventListener("change", (e) => {
      this.settings.groupSeasons = e.target.checked;
      chrome.storage.sync.set({ groupSeasons: e.target.checked });
    });

    this.shadowRoot.querySelectorAll("[data-category]").forEach((input) => {
      input.addEventListener("change", (e) => {
        this.settings.categories[e.target.dataset.category].enabled = e.target.checked;
        chrome.storage.sync.set({ categories: this.settings.categories });
      });
    });

    Object.keys(this.settings.categories).forEach((key) => {
      this.shadowRoot.getElementById(`${key}-extensions`).addEventListener("change", (e) => {
        this.settings.categories[key].extensions = e.target.value;
        chrome.storage.sync.set({ categories: this.settings.categories });
      });
    });
  }

  styles() {
    return /*html*/ `
      <style>
        .container {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }
        h3 {
          margin: 5px 0 0 0;
          font-size: 1em;
          color: #e899fb;
        }
        hr {
          border: none;
          border-top: 1px solid #3e3c40;
          margin: 5px 0;
        }
        .hint {
          margin: 0;
          font-size: 0.85em;
          color: #c9c9c9;
        }
        .category {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 5px;
          cursor: pointer;
        }
        .row span {
          white-space: nowrap;
        }
        input[type="checkbox"][role="switch"] {
          appearance: none;
          width: 50px;
          height: 28px;
          margin: 0;
          border-radius: 40px;
          background-color: #808080;
          position: relative;
          cursor: pointer;
          transition: background-color .2s cubic-bezier(0.19, 1, 0.22, 1);
          flex: none;
        }
        input[type="checkbox"][role="switch"]::before {
          content: "";
          position: absolute;
          top: 5px;
          left: 5px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background-color: #fff;
          transition: transform .2s cubic-bezier(0.19, 1, 0.22, 1);
        }
        input[type="checkbox"][role="switch"]:checked {
          background-color: green;
        }
        input[type="checkbox"][role="switch"]:checked::before {
          transform: translateX(22px);
        }
        input[type="checkbox"][role="switch"]:focus-visible {
          outline: 2px solid #e899fb;
          outline-offset: 2px;
        }
        input[type="text"] {
          background-color: #3e3c40;
          color: #ebebeb;
          border: 1px solid #5B5B5B;
          border-radius: 5px;
          padding: 8px;
          font-family: inherit;
        }
        input[type="text"]:focus {
          outline: 1px solid #e899fb;
        }
      </style>
    `;
  }
}
