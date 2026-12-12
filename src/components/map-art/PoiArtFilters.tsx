"use client";

import { ART_POI_CATEGORIES, POI_ASSETS, type ArtPoiCategory } from "@/map/art/asset-registry";

const LABELS: Record<ArtPoiCategory, string> = {
  food: "餐饮", tea: "茶咖", print: "打印", study: "学习",
  sport: "运动", service: "服务", bike: "自行车", charging: "充电",
};

/** Filters real mapped places; these are also the legend for the eight object illustrations. */
export function PoiArtFilters({ value, onChange }: {
  value: ArtPoiCategory | null;
  onChange: (category: ArtPoiCategory | null) => void;
}) {
  return (
    <fieldset className="border-t border-text/10 px-xs py-sm">
      <legend className="px-xs text-xs text-text/70">地点类型</legend>
      <button type="button" className="mb-xs min-h-8 w-full rounded-md px-xs text-xs ring-1 ring-text/15"
        aria-pressed={value === null} onClick={() => onChange(null)}>全部地点</button>
      <div className="grid grid-cols-2 gap-xs">
        {ART_POI_CATEGORIES.map((category) => (
          <button type="button" key={category} aria-label={`地点类型：${LABELS[category]}`}
            aria-pressed={value === category}
            className={`flex min-h-11 items-center gap-xs rounded-md px-xs text-xs ring-1 ${value === category ? "bg-primary/10 ring-primary" : "ring-text/15"}`}
            onClick={() => onChange(value === category ? null : category)}>
            <img src={POI_ASSETS.find((asset) => asset.category === category)!.url!}
              width={24} height={24} alt="" className="h-6 w-6 shrink-0 object-contain" />
            <span className="whitespace-nowrap text-[11px]">{LABELS[category]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
