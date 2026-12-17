import test from "node:test";
import assert from "node:assert/strict";

test("background reafirma la carpeta aunque otra extensión aplane el nombre", async () => {
  let onMessage;
  let onDetermining;
  let requested;

  globalThis.chrome = {
    runtime: {
      id: "vbd-test",
      lastError: undefined,
      onMessage: { addListener: (fn) => (onMessage = fn) },
    },
    downloads: {
      download: (options, callback) => {
        requested = options;
        callback?.(1);
      },
      onDeterminingFilename: { addListener: (fn) => (onDetermining = fn) },
    },
  };

  await import("../src/downloads/background.js");

  onMessage({
    action: "download",
    path: "The Office US/S01",
    downloads: [{ name: "Cap 1.mp4", link: "https://visuales.uclv.cu/a/Cap%201.mp4" }],
  });
  assert.equal(requested.filename, "The Office US/S01/Cap 1.mp4");

  // Otra extensión (p. ej. IDM) ya aplanó el nombre antes de que corra nuestro listener.
  let suggested;
  onDetermining(
    {
      id: 1,
      url: "https://visuales.uclv.cu/a/Cap%201.mp4",
      finalUrl: "https://visuales.uclv.cu/a/Cap%201.mp4",
      filename: "Cap 1.mp4",
      byExtensionId: "vbd-test",
    },
    (s) => (suggested = s)
  );
  assert.deepEqual(suggested, { filename: "The Office US/S01/Cap 1.mp4" });

  // Descargas ajenas no se tocan.
  let called = false;
  onDetermining({ url: "https://otro/x.mp4", byExtensionId: "idm" }, () => (called = true));
  assert.equal(called, false);
});
