import test from "node:test";
import assert from "node:assert/strict";
import "../src/defaults.js";
import "../src/util.js";

const U = globalThis.VBD_UTIL;

test("parseExtensions limpia separadores y símbolos", () => {
  assert.deepEqual(U.parseExtensions("mp4, MKV ,, .avi"), ["mp4", "MKV", "avi"]);
  assert.deepEqual(U.parseExtensions("m(p4|exe"), ["mp4exe"]);
  assert.deepEqual(U.parseExtensions(""), []);
  assert.deepEqual(U.parseExtensions(undefined), []);
});

test("extensionsToRegex matchea solo el final y tolera entradas rotas", () => {
  assert.equal(U.extensionsToRegex(""), null);
  assert.equal(U.extensionsToRegex(" , "), null);
  const re = U.extensionsToRegex("m(p4|exe");
  assert.ok(re.test("a.mp4exe"));
  assert.ok(!re.test("a.mp4"));
  assert.ok(!re.test("a.mp4exe.bak"));
  assert.ok(U.extensionsToRegex("MP4").test("cap.Mp4"));
});

test("fileNameFromHref decodifica y no depende del texto truncado", () => {
  const base = "https://visuales.uclv.cu/Series/x/y/";
  assert.equal(
    U.fileNameFromHref("Brooklyn.Nine-Nine.S02E10%20HDTV%20x264-KILLERS.mp4", base),
    "Brooklyn.Nine-Nine.S02E10 HDTV x264-KILLERS.mp4"
  );
  assert.equal(U.fileNameFromHref("../", base), "");
});

test("sanitizeSegment limpia caracteres inválidos y nombres reservados", () => {
  assert.equal(U.sanitizeSegment("Brooklyn: Nine*Nine?.", "descargas"), "Brooklyn_ Nine_Nine_");
  assert.equal(U.sanitizeSegment("a/b", "x"), "a_b");
  assert.equal(U.sanitizeSegment("CON", "x"), "_CON");
  assert.equal(U.sanitizeSegment("nul.txt", "x"), "_nul.txt");
  assert.equal(U.sanitizeSegment("   ", "descargas"), "descargas");
  assert.equal(U.sanitizeSegment(undefined, "descargas"), "descargas");
});

test("sanitizeFileName descarta rutas", () => {
  assert.equal(U.sanitizeFileName("../../evil.mp4", "archivo"), "evil.mp4");
  assert.equal(U.sanitizeFileName("", "archivo"), "archivo");
});

test("downloadFolder agrupa temporadas usando el marcador serie/series", () => {
  const season = "/Series/Ingles/Brooklyn%20Nine-Nine/Brooklyn%20Nine%20Nine%20x%202/";
  assert.equal(U.downloadFolder(season, true), "Brooklyn Nine-Nine/Brooklyn Nine Nine x 2");
  assert.equal(U.downloadFolder(season, false), "Brooklyn Nine Nine x 2");

  // formatos variados: temporadas S01, "x 2", episodios sueltos, subgrupos distintos
  assert.equal(U.downloadFolder("/Series/Ingles/9-1-1/S02/", true), "9-1-1/S02");
  assert.equal(
    U.downloadFolder("/Series/Espanol/100%20anos%20de%20soledad%20x%202/", true),
    "100 anos de soledad x 2"
  );
  assert.equal(U.downloadFolder("/Series/NETFLIX/Serie/Season%201/", true), "Serie/Season 1");
  assert.equal(U.downloadFolder("/Series/Cubanos/Serie/Temporada%202/", true), "Serie/Temporada 2");

  // serie con archivos directos en su carpeta (sin temporada)
  assert.equal(U.downloadFolder("/Series/Ingles/Brooklyn%20Nine-Nine/", true), "Brooklyn Nine-Nine");

  // marcador no raíz
  assert.equal(U.downloadFolder("/Recientes/Series/Ingles/Serie/S01/", true), "Serie/S01");

  // carpetas extra entre el subgrupo y la serie (p. ej. otra serie que contiene la real)
  assert.equal(
    U.downloadFolder(
      "//Series/Ingles/The%20OC/The%20Office%20US/The%20Office%20US%20S01%20(360p%20re-webrip)/",
      true
    ),
    "The Office US/The Office US S01 (360p re-webrip)"
  );

  // películas y otros medios: nunca se agrupa
  assert.equal(U.downloadFolder("/Peliculas/Ingles/Alguna%20Pelicula/", true), "Alguna Pelicula");
  assert.equal(U.downloadFolder("/Musica/Album/", true), "Album");
  assert.equal(U.downloadFolder("/Series/Ingles/Serie/T1/", false), "T1");

  // raíz
  assert.equal(U.downloadFolder("/", true), "");
});

test("los defaults son coherentes", () => {
  const { categories } = globalThis.VBD_DEFAULTS;
  assert.ok(categories.video.enabled);
  assert.ok(categories.video.extensions.includes("mpg"));
  assert.ok(categories.subtitles.extensions.includes("srt"));
  for (const [key, cat] of Object.entries(categories)) {
    assert.equal(typeof cat.label, "string", key);
    assert.equal(typeof cat.extensions, "string", key);
    assert.equal(typeof cat.enabled, "boolean", key);
  }
});
