import test from "node:test";
import assert from "node:assert/strict";
import type { Map } from "maplibre-gl";
import { createArtLayerManager, type StyleInstallation } from "./art-layer-manager";

function harness(loaded = false) {
  const listeners = new globalThis.Map<string, Set<() => void>>();
  const map = {
    on(event: string, handler: () => void) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(handler);
    },
    off(event: string, handler: () => void) { listeners.get(event)?.delete(handler); },
    isStyleLoaded: () => loaded,
  } as unknown as Pick<Map, "on" | "off" | "isStyleLoaded">;
  return { map, emit: (event: string) => listeners.get(event)?.forEach((fn) => fn()), listeners };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test("onReady is called after each installation, allowing the owner to replay current state", async () => {
  const h = harness();
  let state = { route: [1, 2], category: "teaching", poiVisible: false };
  let rendered: typeof state | undefined;
  let installations = 0;
  const manager = createArtLayerManager(h.map, {
    install: async () => { installations++; rendered = undefined; },
    onReady: () => { rendered = structuredClone(state); },
    onError: (error) => { throw error; },
  });
  h.emit("style.load"); await flush();
  assert.deepEqual(rendered, state);
  state = { route: [3, 4, 5], category: "sports", poiVisible: true };
  h.emit("styledataloading"); h.emit("style.load"); await flush();
  assert.deepEqual(rendered, state, "must use live state instead of initial closure values");
  assert.equal(installations, 2);
  manager.dispose();
});

test("a new style invalidates pending fetches before its style.load arrives", async () => {
  const h = harness();
  const pending: { context: StyleInstallation; resolve: () => void }[] = [];
  let ready = 0;
  const manager = createArtLayerManager(h.map, {
    install: (context) => new Promise<void>((resolve) => pending.push({ context, resolve })),
    onReady: () => { ready++; }, onError: (error) => { throw error; },
  });
  h.emit("style.load");
  h.emit("styledataloading");
  assert.equal(pending[0].context.signal.aborted, true);
  assert.equal(pending[0].context.isCurrent(), false);
  pending[0].resolve(); await flush();
  assert.equal(ready, 0, "a stale install cannot replay state into the next style");
  h.emit("style.load"); pending[1].resolve(); await flush();
  assert.equal(ready, 1);
  manager.dispose();
});

test("dispose aborts image/data loads and removes both lifecycle listeners", async () => {
  const h = harness(true);
  let context: StyleInstallation | undefined;
  let finish: () => void = () => {};
  let ready = false;
  const manager = createArtLayerManager(h.map, {
    install: (c) => { context = c; return new Promise<void>((resolve) => { finish = resolve; }); },
    onReady: () => { ready = true; }, onError: (error) => { throw error; },
  });
  assert.ok(context, "already-loaded maps install immediately");
  manager.dispose(); finish(); await flush();
  assert.equal(context.signal.aborted, true);
  assert.equal(ready, false);
  assert.equal(h.listeners.get("style.load")?.size, 0);
  assert.equal(h.listeners.get("styledataloading")?.size, 0);
});

test("installation errors are reported, while aborted obsolete errors are ignored", async () => {
  const h = harness();
  const errors: unknown[] = [];
  const rejectors: ((e: Error) => void)[] = [];
  const manager = createArtLayerManager(h.map, {
    install: () => new Promise<void>((_resolve, reject) => rejectors.push(reject)),
    onReady: assert.fail, onError: (e) => errors.push(e),
  });
  h.emit("style.load"); h.emit("styledataloading");
  rejectors[0](new Error("obsolete")); await flush();
  assert.equal(errors.length, 0);
  h.emit("style.load"); rejectors[1](new Error("current")); await flush();
  assert.equal((errors[0] as Error).message, "current");
  manager.dispose();
});
