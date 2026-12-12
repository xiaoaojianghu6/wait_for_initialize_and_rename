/** V1.1 uses the supplied miniature illustrations as requested; strict pixel-art validation is not a release gate. */
export const ART_LAYER_IDS = {
  poi: "art-poi-icons",
  landmarkShadow: "art-landmark-shadow",
  landmarkBase: "art-landmark-base",
  landmarkSource: "art-landmarks",
} as const;

/** Starting points within the existing 13 / 15 / 17 / 19 zoom system. */
export const ART_ZOOM = { poiMin: 14.5, landmarkMin: 17.5 } as const;

export const ART_POI_CATEGORIES = ["food", "tea", "print", "study", "sport", "service", "bike", "charging"] as const;
export type ArtPoiCategory = (typeof ART_POI_CATEGORIES)[number];
export type ApprovalStatus = "missing" | "draft" | "approved";

/** Review of actual dimensions, transparency and the intended illustration style. */
export type PngReview = {
  width: number;
  height: number;
  pixelRatio: number;
  hasAlpha: boolean;
  pixelArtReviewed?: boolean;
  illustrationReviewed?: boolean;
};

export type PoiAsset = {
  category: ArtPoiCategory;
  imageId: string;
  approvalStatus: ApprovalStatus;
  url: string | null;
  png: PngReview | null;
  reason: string;
};

export const POI_ASSETS: readonly PoiAsset[] = ART_POI_CATEGORIES.map((category) => ({
  category,
  imageId: `art-poi-${category}`,
  approvalStatus: "approved",
  url: `/assets/hustmap/icons/${category}.png`,
  png: { width: 48, height: 48, pixelRatio: 2, hasAlpha: true, illustrationReviewed: true },
  reason: "V1.1 用户指定接入的微缩物件插画，原样使用48px透明PNG，显示为24 CSS px。",
}));

export function isLocalPngUrl(value: unknown): value is string {
  return typeof value === "string" && /^\/assets\/hustmap\/[a-zA-Z0-9/_-]+\.png$/.test(value);
}

export function isReviewedPng(png: PngReview | null, logicalWidth: number, logicalHeight: number): png is PngReview {
  return Boolean(png && png.hasAlpha && (png.illustrationReviewed || png.pixelArtReviewed)
    && Number.isInteger(png.pixelRatio) && png.pixelRatio >= 1 && png.pixelRatio <= 4
    && png.width === logicalWidth * png.pixelRatio && png.height === logicalHeight * png.pixelRatio);
}

export function isApprovedPoiAsset(asset: PoiAsset): asset is PoiAsset & { url: string; png: PngReview } {
  return ART_POI_CATEGORIES.includes(asset.category) && asset.imageId === `art-poi-${asset.category}`
    && asset.approvalStatus === "approved" && isLocalPngUrl(asset.url) && isReviewedPng(asset.png, 24, 24);
}

export const LANDMARK_BUILDINGS = {
  east9: "way/1023544717",
  "main-library": "way/1023153414",
  "optics-valley-gymnasium": "way/1023153563",
} as const;
export type LandmarkId = keyof typeof LANDMARK_BUILDINGS;
export type MapPoint = readonly [number, number];

export type LandmarkMetadata = {
  logicalWidth: number;
  logicalHeight: number;
  anchorUV: [number, number];
  referenceSources: string[];
  approvalStatus: "draft" | "approved";
  cameraDirection: "artistic-isometric";
  unknownParts: string[];
};

function stringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim().length > 0);
}

/** No inferred dimensions, source identity, approval or bottom-centre anchor. */
export function parseLandmarkMetadata(raw: unknown): LandmarkMetadata | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (!Number.isInteger(value.logicalWidth) || !Number.isInteger(value.logicalHeight)
    || Number(value.logicalWidth) <= 0 || Number(value.logicalHeight) <= 0
    || !Array.isArray(value.anchorUV) || value.anchorUV.length !== 2
    || !value.anchorUV.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1)
    || !stringList(value.referenceSources) || value.referenceSources.length === 0
    || (value.approvalStatus !== "draft" && value.approvalStatus !== "approved")
    || value.cameraDirection !== "artistic-isometric" || !stringList(value.unknownParts)) return null;
  return {
    logicalWidth: Number(value.logicalWidth),
    logicalHeight: Number(value.logicalHeight),
    anchorUV: [value.anchorUV[0], value.anchorUV[1]],
    referenceSources: [...value.referenceSources],
    approvalStatus: value.approvalStatus,
    cameraDirection: value.cameraDirection,
    unknownParts: [...value.unknownParts],
  };
}

export type LandmarkAsset = {
  id: LandmarkId;
  name: string;
  buildingId: string;
  approvalStatus: ApprovalStatus;
  baseUrl: string | null;
  shadowUrl: string | null;
  metadata: unknown;
  basePng: PngReview | null;
  shadowPng: PngReview | null;
  /** Illustration placement and routing destination are independently reviewed. */
  displayAnchor: MapPoint | null;
  navigationPoint: MapPoint | null;
  manualReview: {
    anchorReviewed: boolean;
    referenceRightsConfirmed: boolean;
    displayAnchorReviewed: boolean;
    navigationPointReviewed: boolean;
  } | null;
  reason: string;
};

const LANDMARK_NAMES: Record<LandmarkId, string> = {
  east9: "东九教学楼",
  "main-library": "主图书馆",
  "optics-valley-gymnasium": "光谷体育馆",
};

export const LANDMARK_ASSETS: readonly LandmarkAsset[] = (Object.keys(LANDMARK_BUILDINGS) as LandmarkId[]).map((id) => ({
  id,
  name: LANDMARK_NAMES[id],
  buildingId: LANDMARK_BUILDINGS[id],
  approvalStatus: "draft",
  baseUrl: null,
  shadowUrl: null,
  metadata: null,
  basePng: null,
  shadowPng: null,
  displayAnchor: null,
  navigationPoint: null,
  manualReview: null,
  reason: "仅发现高分辨率生成草稿；缺逻辑像素本体、独立阴影、metadata、人工锚点与来源审核。",
}));
