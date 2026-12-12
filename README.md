# Visuales Bulk Downloader

Extensión (Manifest V3) para descargar en lote videos, subtítulos y otros
archivos de cualquier carpeta de `visuales.uclv.cu` (series, películas, etc.).
Eliges qué categorías aparecen, marcas los capítulos y se descargan seguidos.

## Instalación desde el navegador (Edge / Chrome)

No hace falta compilar ni instalar dependencias: es una extensión sin empaquetar.

1. Descarga o copia esta carpeta completa (`manifest.json` + `src/` + `assets/`).
2. Abre la página de extensiones del navegador:
   - **Edge**: `edge://extensions`
   - **Chrome**: `chrome://extensions`
   - **Brave**: `brave://extensions`
3. Activa **Modo de desarrollador** (interruptor en la esquina).
4. Pulsa **Cargar descomprimida** / **Load unpacked**.
5. Selecciona la carpeta que contiene `manifest.json` (la raíz del proyecto).
6. La extensión aparece en la lista. Para verla en la barra, pulsa el icono de
   piezas y fíjala (📌).

Si editas archivos después de instalarla, pulsa **Recargar** en su tarjeta de
`edge://extensions` y luego refresca (`Ctrl+F5`) la página de visuales; si no,
el navegador sigue usando el código anterior.

## Uso

1. Abre una carpeta en `visuales.uclv.cu` (por ejemplo una temporada).
2. Se inyecta la lista de archivos según las categorías activas.
3. Marca los capítulos, y con la casilla **Incluir subtítulos** decides si bajar todos los `.srt`.
4. Pulsa el botón flotante ⬇. Las descargas se encolan en Chrome/Edge.

En el popup puedes activar/desactivar categorías y editar sus extensiones.

## Temporadas y carpetas

- La regla se basa en la ruta: si algún segmento es **`serie`** o **`series`**,
  se toma como carpeta de serie el nivel siguiente al subgrupo (idioma,
  colección…) y se conserva el resto de la ruta:
  - `/Series/Ingles/9-1-1/S02/` → `9-1-1/S02`
  - `/Series/Espanol/100 anos de soledad x 2/` → `100 anos de soledad x 2`
    (episodios directos en la serie, sin temporada)
  - `/Series/Ingles/Brooklyn Nine-Nine/Brooklyn Nine Nine x 2/` →
    `Brooklyn Nine-Nine/Brooklyn Nine Nine x 2`
- Funciona con formatos distintos de temporada (`S02`, `x 2`, `Temporada 2`,
  carpetas propias…) porque no depende del nombre de la temporada.
- En **películas y cualquier otro medio** (rutas sin `serie/series`) solo se usa
  la carpeta actual de la URL.
- Se puede desactivar con **Agrupar temporadas por serie** en el popup.
- Las carpetas las crea el navegador automáticamente al descargar. Si tienes
  activado "preguntar dónde guardar cada archivo", cada diálogo puede anular
  esa ruta; desactívalo para que la agrupación funcione sola.

## Notas

- El tema oscuro que se aplica a la página es intencional; los estilos propios
  del sitio que podrían romper su interfaz (botones) están acotados a los
  elementos de la extensión.
- La carpeta de destino sale de la URL (y en `/Series/` incluye la carpeta de la
  serie si la agrupación está activa); cada segmento se sanea para Windows
  (caracteres inválidos, nombres reservados).
- Si la opción de "preguntar dónde guardar" está activa en el navegador, cada
  archivo pedirá confirmación. Desactívala para descargas en serie.

## Pruebas

```bash
node --test test/
```

Cubren la detección de extensiones, extracción de nombres, saneado de rutas y la
regla de agrupación de temporadas.
