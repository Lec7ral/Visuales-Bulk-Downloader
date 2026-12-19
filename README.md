<img src="assets/icon128.png" width="88" align="right" alt="Icono de Visuales Bulk Downloader">

# Visuales Bulk Downloader

Extensión para **Chrome, Edge y Brave** que descarga en lote los archivos de una
carpeta de [visuales.uclv.cu](https://visuales.uclv.cu). Detecta videos,
subtítulos y otras categorías en la página, te deja elegir los capítulos y los
encola uno tras otro.

Sin compilación, sin dependencias y sin recopilar datos: es una extensión
Manifest V3 que funciona completamente en local.

## Características

- 📋 Detecta los archivos de la carpeta según categorías configurables
  (video, subtítulos, archivos, música, fotos, otros).
- ✅ Selección de capítulos con “Seleccionar todos” y una casilla para incluir
  todos los subtítulos.
- ⬇️ Botón flotante de descarga que encola los archivos en el navegador.
- 🚦 Cola con límite de descargas simultáneas ajustable y lista de activas y
  pendientes para cancelar, quitar archivos o vaciarla desde el popup.
- 🔕 Silencia los avisos de descargas del navegador mientras hay cola.
- 🗂️ Agrupa temporadas dentro de la carpeta de la serie cuando la ruta lo indica.
- ⚙️ Popup para activar categorías, editar extensiones y ajustar el
  comportamiento.
- 🌙 Tema oscuro inyectado en las páginas de visuales, acotado para no romper la
  interfaz del sitio.

## Instalación

### Desde GitHub (recomendado)

1. Descarga el repositorio: **Code → Download ZIP** y descomprímelo (o clona el
   repo si prefieres).
2. Abre la página de extensiones del navegador:
   - **Edge**: `edge://extensions`
   - **Chrome**: `chrome://extensions`
   - **Brave**: `brave://extensions`
3. Activa **Modo de desarrollador**.
4. Pulsa **Cargar descomprimida** / **Load unpacked**.
5. Selecciona la carpeta que contiene `manifest.json`.
6. Fija la extensión en la barra con el icono de piezas (📌).

> Al ser una extensión sin empaquetar, no se actualiza sola. Cuando haya cambios
> en el repositorio, descarga la nueva versión, reemplaza los archivos y pulsa
> **Recargar** en la tarjeta de la extensión.

### Requisitos

- Navegador basado en Chromium con soporte de Manifest V3.
- Node.js solo si quieres ejecutar las pruebas.

## Uso

1. Abre una carpeta en `visuales.uclv.cu` (por ejemplo, una temporada).
2. Se añade la lista de archivos según las categorías activas.
3. Marca los capítulos que quieras y decide si incluir los subtítulos.
4. Pulsa el botón flotante **⬇**. Las descargas se encolan y se guardan con el
   nombre de la carpeta.

> 💡 Desactiva **“Preguntar dónde se guardará cada archivo antes de
> descargarlo”** (`Configuración → Descargas`) para que la descarga sea
> automática y se respete la carpeta de destino.

## Temporadas y carpetas

La agrupación se basa en la ruta, no en el nombre de la temporada: si aparece un
segmento `serie` o `series`, se conservan los dos últimos niveles de la ruta
(serie y temporada) y se descartan los anteriores (idioma, colecciones…).

| Página | Carpeta de descarga |
| --- | --- |
| `/Series/Ingles/Brooklyn Nine-Nine/Brooklyn Nine Nine x 2/` | `Brooklyn Nine-Nine/Brooklyn Nine Nine x 2` |
| `/Series/Ingles/9-1-1/S02/` | `9-1-1/S02` |
| `/Series/Espanol/100 anos de soledad x 2/` | `100 anos de soledad x 2` |
| `/Series/NETFLIX/Serie/Season 1/` | `Serie/Season 1` |
| `/Peliculas/Ingles/Alguna Pelicula/` | `Alguna Pelicula` |

- Funciona con temporadas llamadas `S02`, `x 2`, `Temporada 2` o cualquier otra:
  no depende del nombre.
- En películas y otros medios (rutas sin `serie/series`) solo se usa la carpeta
  actual de la URL.
- Se puede desactivar con **Agrupar temporadas por serie** en el popup.
- Las carpetas las crea el navegador automáticamente al descargar.

## Configuración

En el popup de la extensión:

| Opción | Descripción |
| --- | --- |
| Incluir subtítulos (.srt) | Preselecciona la casilla de subtítulos en la lista. |
| Agrupar temporadas por serie | Agrupa las temporadas bajo la carpeta de la serie (solo rutas con `serie/series`). |
| Categorías | Activa/desactiva qué tipos de archivo aparecen y edita sus extensiones (separadas por coma). |
| Descargas simultáneas | Cuántos archivos se descargan a la vez (1–10); el resto espera en la cola. |
| Cola de descargas | Muestra las descargas activas y pendientes; permite cancelar una activa, quitar una pendiente o vaciar la cola. |
| Silenciar avisos de descargas | Oculta el menú de descargas del navegador mientras la cola tiene archivos y lo restaura al vaciarse, para que puedas ver videos sin que se llene la ventana. |

Los ajustes se guardan con `chrome.storage.sync` y se refrescan en las pestañas
abiertas. La cola pendiente vive en `chrome.storage.session`, así que sobrevive
a reinicios del service worker. Las rutas de descarga se recuerdan en
`chrome.storage.local`: si una descarga falla y la reintentas desde el navegador,
se conserva la carpeta original.

## Permisos

| Permiso | Uso |
| --- | --- |
| `downloads` | Iniciar y cancelar las descargas en lote. |
| `downloads.ui` | Ocultar el menú de avisos de descargas mientras hay cola y restaurarlo al vaciarse. |
| `storage` | Guardar la configuración de la extensión. |
| `https://visuales.uclv.cu/*` | Inyectar la lista de archivos solo en ese sitio. |

No recopila datos ni hace peticiones a otros servidores; todo el procesamiento
ocurre en el navegador.

## Estructura del proyecto

```
.
├── manifest.json            # Manifest V3, permisos, content scripts e iconos
├── popup.html               # Popup de configuración
├── popup.style.css
├── assets/                  # icon16.png, icon48.png, icon128.png
├── src/
│   ├── defaults.js          # Categorías y ajustes por defecto
│   ├── util.js              # Lógica pura: extensiones, rutas, saneado
│   ├── downloads/
│   │   ├── background.js    # Service worker: encola descargas
│   │   ├── download.js      # Content script: lista y selección en la página
│   │   └── styles/global.js # Estilos inyectados en el sitio
│   └── popup/
│       ├── main.js
│       └── components/Settings.js
└── test/
    └── logic.test.mjs       # node --test
```

## Desarrollo

1. Edita los archivos y recarga la extensión en `edge://extensions` → **Recargar**.
2. Refresca la página de visuales con `Ctrl+F5`.

### Pruebas

```bash
node --test test/
```

Cubren la detección de extensiones, la extracción de nombres, el saneado de rutas
y la regla de agrupación de temporadas.

## Limitaciones

- Solo actúa en páginas de listado de archivos de `visuales.uclv.cu`; si el HTML
  del sitio cambia, hay que actualizar los selectores.
- La agrupación de temporadas asume la estructura `/Series/<subgrupo>/<serie>/…`.
  Si una carpeta no sigue ese patrón, se usa su propio nombre.
- Con “Preguntar dónde guardar” activo, el diálogo del navegador puede anular la
  carpeta de destino.
- El tema oscuro es intencional; los estilos de controles propios están acotados
  a los elementos de la extensión.

## Contribuir

Las issues y pull requests son bienvenidas. Para cambios de código, ejecuta
`node --test test/` y comprueba el flujo en una carpeta real del sitio antes de
abrir el PR.
