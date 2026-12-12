/** Generate reviewable SVG twins of the raw RGBA tiles used by MapLibre.
 * Run: node --import tsx scripts/gen-map-textures.ts
 * Colors come from design/tokens; regenerate tokens first after palette edits. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PIXEL_TILES, pixelTileSvg, type PixelTileName } from "../src/map/art/pixel-textures";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "public/assets/hustmap/textures");
mkdirSync(target, { recursive: true });
for (const name of Object.keys(PIXEL_TILES) as PixelTileName[]) {
  writeFileSync(join(target, `${name}.svg`), pixelTileSvg(name));
}
console.log(`Generated ${Object.keys(PIXEL_TILES).length} transparent 32×32 map tiles in ${target}`);
