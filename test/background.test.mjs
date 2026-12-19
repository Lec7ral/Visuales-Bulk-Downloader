import test from "node:test";
import assert from "node:assert/strict";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setupChrome({
  maxActive = 3,
  restored = null,
  restoredNames = null,
  inProgress = [],
  storageGate = null,
} = {}) {
  const state = { calls: [], cancelled: [], interrupted: new Set(), nextId: 1, stored: null, ui: null };
  const listeners = {};
  const sessionStore = {
    ...(restored ? { vbdDownloadQueue: restored } : {}),
  };
  const localStore = {
    ...(restoredNames ? { vbdRequestedNames: restoredNames } : {}),
  };
  state.session = sessionStore;
  state.local = localStore;
  globalThis.chrome = {
    runtime: {
      id: "vbd-test",
      lastError: undefined,
      onMessage: { addListener: (fn) => (listeners.message = fn) },
    },
    storage: {
      sync: { get: async () => ({ maxActive }) },
      session: {
        get: async (key) => {
          if (storageGate) await storageGate;
          if (typeof key === "string") return { [key]: sessionStore[key] };
          const result = {};
          for (const k of key || []) if (k in sessionStore) result[k] = sessionStore[k];
          return result;
        },
        set: async (value) => {
          Object.assign(sessionStore, value);
          state.stored = sessionStore.vbdDownloadQueue;
        },
      },
      local: {
        get: async (key) => {
          if (storageGate) await storageGate;
          if (typeof key === "string") return { [key]: localStore[key] };
          const result = {};
          for (const k of key || []) if (k in localStore) result[k] = localStore[k];
          return result;
        },
        set: async (value) => {
          Object.assign(localStore, value);
        },
      },
      onChanged: { addListener: (fn) => (listeners.storageChanged = fn) },
    },
    downloads: {
      download: (options, callback) => {
        state.calls.push(options);
        callback?.(state.nextId++);
        return Promise.resolve(state.nextId);
      },
      search: (query, callback) => {
        let result = [];
        if (query?.id !== undefined) {
          result = [
            {
              id: query.id,
              state: state.interrupted.has(query.id) ? "interrupted" : "in_progress",
            },
          ];
        } else if (query?.state === "in_progress") {
          result = inProgress.map((entry) =>
            typeof entry === "object" ? entry : { id: entry, state: "in_progress" }
          );
        }
        callback?.(result);
        return Promise.resolve(result);
      },
      cancel: (id, callback) => {
        state.cancelled.push(id);
        state.interrupted.add(id);
        callback?.();
      },
      setUiOptions: (options) => {
        state.ui = options;
        return Promise.resolve();
      },
      onDeterminingFilename: { addListener: (fn) => (listeners.determining = fn) },
      onChanged: { addListener: (fn) => (listeners.changed = fn) },
      onErased: { addListener: () => {} },
    },
  };
  return { state, listeners };
}

test("background encola, respeta el límite, gestiona la cola y sobrevive a IDM", async () => {
  const { state, listeners } = setupChrome({ maxActive: 2 });
  await import("../src/downloads/background.js");
  await flush();
  assert.deepEqual(state.ui, { enabled: true });

  const downloads = [1, 2, 3, 4, 5].map((n) => ({
    name: `Cap ${n}.mp4`,
    link: `https://visuales.uclv.cu/a/Cap${n}.mp4`,
  }));
  let enqueued;
  listeners.message(
    { action: "download", path: "The Office US/S01", downloads },
    {},
    (value) => (enqueued = value)
  );
  await flush();
  assert.equal(enqueued.pending.length, 3);
  // Mientras hay cola se silencia la UI de descargas del navegador.
  assert.deepEqual(state.ui, { enabled: false });
  // El ajuste guardado manda: solo arrancan 2 a la vez; el resto queda en cola persistida.
  assert.equal(state.calls.length, 2);
  assert.equal(state.calls[0].filename, "The Office US/S01/Cap 1.mp4");
  assert.equal(state.stored.pending.length, 3);
  assert.equal(state.stored.active.length, 2);
  // El nombre solicitado se guarda para que un reintento tras dormir el SW no caiga en la carpeta por defecto.
  assert.equal(
    state.local.vbdRequestedNames["https://visuales.uclv.cu/a/Cap1.mp4"],
    "The Office US/S01/Cap 1.mp4"
  );

  // Otra extensión (p. ej. IDM) ya aplanó el nombre antes de que corra nuestro listener.
  let suggested;
  listeners.determining(
    {
      id: 1,
      url: "https://visuales.uclv.cu/a/Cap1.mp4",
      finalUrl: "https://visuales.uclv.cu/a/Cap1.mp4",
      filename: "Cap1.mp4",
      byExtensionId: "vbd-test",
    },
    (s) => (suggested = s)
  );
  await flush();
  assert.deepEqual(suggested, { filename: "The Office US/S01/Cap 1.mp4" });

  // Descargas ajenas no se tocan.
  let called = false;
  listeners.determining(
    { url: "https://otro/x.mp4", byExtensionId: "idm" },
    () => (called = true)
  );
  assert.equal(called, false);

  // Quitar un elemento de la cola desde el popup.
  let response;
  const keepChannel = listeners.message(
    { action: "queue:remove", id: 3 },
    {},
    (value) => (response = value)
  );
  assert.equal(keepChannel, true);
  await flush();
  assert.equal(response.pending.length, 2);

  // Al terminar una activa entra la siguiente. Si termina antes de registrarse
  // (IDM la cancela al vuelo) no debe ocupar el hueco: arranca la que sigue.
  state.interrupted.add(3); // el tercer downloadId termina antes de registrarse
  listeners.changed({ id: 1, state: { current: "complete" } });
  await flush();
  assert.equal(state.calls.length, 4);
  assert.equal(state.calls[2].filename, "The Office US/S01/Cap 4.mp4");
  assert.equal(state.calls[3].filename, "The Office US/S01/Cap 5.mp4");

  // Vaciar la cola.
  listeners.message({ action: "queue:clear" }, {}, () => {});
  await flush();
  assert.equal(state.stored.pending.length, 0);

  // Cancelar las activas restantes restaura la UI de descargas al quedar vacía.
  listeners.message({ action: "queue:cancel", id: 2 }, {}, () => {});
  listeners.message({ action: "queue:cancel", id: 4 }, {}, () => {});
  await flush();
  assert.deepEqual(state.cancelled, [2, 4]);
  assert.deepEqual(state.ui, { enabled: true });
});

test("background restaura la cola tras reiniciar el service worker", async () => {
  const { state, listeners } = setupChrome({
    maxActive: 1,
    inProgress: [7],
    restoredNames: {
      "https://visuales.uclv.cu/a/Cap10.mp4": "Serie/S01/Cap 10.mp4",
    },
    restored: {
      pending: [
        {
          id: 10,
          url: "https://visuales.uclv.cu/a/Cap10.mp4",
          filename: "Serie/S01/Cap 10.mp4",
        },
      ],
      active: [
        {
          id: 7,
          url: "https://visuales.uclv.cu/a/Cap7.mp4",
          filename: "Serie/S01/Cap 7.mp4",
        },
      ],
    },
  });
  await import("../src/downloads/background.js?restart");
  await flush();

  // La descarga activa restaurada ocupa el único hueco.
  assert.equal(state.calls.length, 0);

  // El mapa de nombres se restaura y un reintento vuelve a sugerir la carpeta original.
  let suggested;
  listeners.determining(
    {
      url: "https://visuales.uclv.cu/a/Cap10.mp4",
      finalUrl: "https://visuales.uclv.cu/a/Cap10.mp4",
    },
    (value) => (suggested = value)
  );
  await flush();
  assert.deepEqual(suggested, { filename: "Serie/S01/Cap 10.mp4" });

  listeners.changed({ id: 7, state: { current: "complete" } });
  await flush();
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0].url, "https://visuales.uclv.cu/a/Cap10.mp4");
  assert.equal(state.calls[0].filename, "Serie/S01/Cap 10.mp4");
});

test("background sugiere la ruta de un reintento aunque el service worker siga arrancando", async () => {
  let openGate;
  const storageGate = new Promise((resolve) => (openGate = resolve));
  const { listeners } = setupChrome({
    storageGate,
    restoredNames: {
      "https://visuales.uclv.cu/a/Cap11.mp4": "Serie/S01/Cap 11.mp4",
    },
  });
  await import("../src/downloads/background.js?determining-before-ready");
  await flush();

  let suggested;
  const keepChannel = listeners.determining(
    {
      url: "https://visuales.uclv.cu/a/Cap11.mp4",
      finalUrl: "https://visuales.uclv.cu/a/Cap11.mp4",
    },
    (value) => (suggested = value)
  );
  assert.equal(keepChannel, true);
  assert.equal(suggested, undefined);

  let unmatchedCalled = false;
  let unmatchedValue = "unset";
  const keepUnmatched = listeners.determining(
    { url: "https://otro/x", finalUrl: "https://otro/x" },
    (value) => {
      unmatchedCalled = true;
      unmatchedValue = value;
    }
  );
  assert.equal(keepUnmatched, true);

  openGate();
  await flush();
  await flush();
  assert.deepEqual(suggested, { filename: "Serie/S01/Cap 11.mp4" });
  assert.equal(unmatchedCalled, true);
  assert.equal(unmatchedValue, undefined);
});

test("un cambio de ajustes mientras arranca el service worker no borra la cola guardada", async () => {
  let openGate;
  const storageGate = new Promise((resolve) => (openGate = resolve));
  const { state, listeners } = setupChrome({
    maxActive: 1,
    storageGate,
    inProgress: [7],
    restored: {
      pending: [
        { id: 10, url: "https://visuales.uclv.cu/a/Cap10.mp4", filename: "Serie/S01/Cap 10.mp4" },
      ],
      active: [
        { id: 7, url: "https://visuales.uclv.cu/a/Cap7.mp4", filename: "Serie/S01/Cap 7.mp4" },
      ],
    },
  });
  await import("../src/downloads/background.js?change-before-ready");
  await flush();

  // Llega storage.onChanged antes de restaurar: no debe guardar una cola vacía.
  listeners.storageChanged({ maxActive: { newValue: 2 } }, "sync");
  await flush();
  assert.equal(state.stored, null);

  openGate();
  await flush();
  await flush();
  assert.equal(state.calls.length, 0);
  assert.equal(state.stored.pending.length, 1);
  assert.equal(state.stored.active[0].id, 7);
});

test("background adopta una descarga que se estaba iniciando al reiniciar el service worker", async () => {
  const { state, listeners } = setupChrome({
    maxActive: 1,
    inProgress: [
      {
        id: 9,
        url: "https://visuales.uclv.cu/a/Cap9.mp4",
        finalUrl: "https://visuales.uclv.cu/a/Cap9.mp4",
        state: "in_progress",
      },
    ],
    restored: {
      pending: [
        { id: 10, url: "https://visuales.uclv.cu/a/Cap10.mp4", filename: "Serie/S01/Cap 10.mp4" },
      ],
      active: [
        { id: null, url: "https://visuales.uclv.cu/a/Cap9.mp4", filename: "Serie/S01/Cap 9.mp4" },
      ],
    },
  });
  await import("../src/downloads/background.js?starting-restart");
  await flush();

  // La descarga adoptada ocupa el único hueco: no se lanza otra a la vez.
  assert.equal(state.calls.length, 0);
  assert.equal(state.stored.active.length, 1);
  assert.equal(state.stored.active[0].url, "https://visuales.uclv.cu/a/Cap9.mp4");

  listeners.changed({ id: 9, state: { current: "complete" } });
  await flush();
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0].url, "https://visuales.uclv.cu/a/Cap10.mp4");
});
