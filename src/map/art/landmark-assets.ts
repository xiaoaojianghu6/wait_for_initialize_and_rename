/** V1.1 pixel-art landmarks, generated from the supplied illustrations and jietu references. */
export type LandmarkV11Id = "east9" | "main-library" | "optics-valley-gym";
export type LandmarkPoint = readonly [number, number];

export type LandmarkV11Asset = {
  id: LandmarkV11Id;
  name: string;
  /** This OSM ID is the permanent binding. Place IDs are resolved from live data. */
  buildingId: string;
  imageId: string;
  url: string;
  sourceFile: string;
  width: number;
  height: number;
  bytes: number;
  hasAlpha: true;
  pixelRatio: 4;
  /** Visually selected ground centre in the original, uncropped image. Not an entrance. */
  groundAnchorUV: LandmarkPoint;
  /** Independently checked point inside the actual building polygon. */
  displayAnchor: LandmarkPoint;
  /** Full-canvas width relative to the footprint; compensates transparent padding so visible art is ~74% of the measured width. */
  footprintScale: number;
};

/** Versioned pixel-art derivatives; original illustration mother files remain alongside them. */
export const LANDMARK_V11_ASSETS: readonly LandmarkV11Asset[] = [
  {
    id: "east9", name: "东九教学楼", buildingId: "way/1023544717",
    imageId: "art-landmark-east9", url: "/assets/hustmap/landmarks/east9-pixel.png",
    sourceFile: "assets/buildings/building-dongjiu.png",
    width: 1448, height: 1086, bytes: 850305, hasAlpha: true, pixelRatio: 4,
    groundAnchorUV: [0.527, 0.704],
    displayAnchor: [114.421251208125, 30.5151743875], footprintScale: 0.978557,
  },
  {
    id: "main-library", name: "主校区图书馆", buildingId: "way/1023153414",
    imageId: "art-landmark-main-library", url: "/assets/hustmap/landmarks/main-library-pixel.png",
    sourceFile: "assets/buildings/building-library.png",
    width: 1254, height: 1254, bytes: 1121809, hasAlpha: true, pixelRatio: 4,
    groundAnchorUV: [0.5, 0.771],
    displayAnchor: [114.405932256, 30.514707562], footprintScale: 0.821931,
  },
  {
    id: "optics-valley-gym", name: "光谷体育馆", buildingId: "way/1023153563",
    imageId: "art-landmark-optics-valley-gym", url: "/assets/hustmap/landmarks/optics-valley-gym-pixel.png",
    sourceFile: "assets/buildings/building-gym.png",
    width: 1254, height: 1254, bytes: 704926, hasAlpha: true, pixelRatio: 4,
    groundAnchorUV: [0.521, 0.67],
    displayAnchor: [114.4126962, 30.5103797], footprintScale: 0.835248,
  },
];
