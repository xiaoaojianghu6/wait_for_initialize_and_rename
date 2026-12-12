import type { Map } from "maplibre-gl";

export type StyleInstallation = {
  signal: AbortSignal;
  /** Check after every asynchronous boundary, before touching MapLibre. */
  isCurrent: () => boolean;
};

type LifecycleMap = Pick<Map, "on" | "off" | "isStyleLoaded">;

/** Owns one installation per style, including invalidation while a style is loading.
 * React owns live route/filter data; onReady replays that state after installation.
 * No camera, routing, or campus data is changed here.
 */
export function createArtLayerManager(
  map: LifecycleMap,
  options: {
    install: (context: StyleInstallation) => Promise<void>;
    onReady: () => void;
    onError: (error: unknown) => void;
  },
): { dispose: () => void } {
  let disposed = false;
  let generation = 0;
  let pending: AbortController | undefined;

  const invalidate = () => {
    generation++;
    pending?.abort();
    pending = undefined;
  };
  const install = () => {
    invalidate();
    const current = generation;
    const controller = new AbortController();
    pending = controller;
    const isCurrent = () => !disposed && current === generation && !controller.signal.aborted;
    void (async () => {
      try {
        await options.install({ signal: controller.signal, isCurrent });
        if (isCurrent()) options.onReady();
      } catch (error) {
        if (isCurrent()) options.onError(error);
      }
    })();
  };

  map.on("styledataloading", invalidate);
  map.on("style.load", install);
  // Also supports attaching to an already loaded map (e.g. an isolated preview).
  if (map.isStyleLoaded()) install();
  return {
    dispose() {
      disposed = true;
      invalidate();
      map.off("styledataloading", invalidate);
      map.off("style.load", install);
    },
  };
}
