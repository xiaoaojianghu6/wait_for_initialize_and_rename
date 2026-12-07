import { NextResponse } from "next/server";
import { loadGraph } from "@/map/graph/load";

/**
 * 把路网图转成 GeoJSON 线要素，供地图叠加自己的步行图层。
 *
 * 通用底图不突出校园内部道路，所以自己画一遍：这是「校园地图」和
 * 「通用地图」在视觉上最直接的区别。
 */
export async function GET() {
  const { graph } = loadGraph();
  // 只画两端都在校园内的边。跨边界的路留在图里供路由用，
  // 但画出来会把校外的路网也染成校园色，镜头也会被带偏。
  const features = graph.edges
    .filter(([, , , , campus]) => campus === 1)
    .map(([a, b, , flags]) => ({
      type: "Feature" as const,
      properties: { steps: flags === 1 },
      geometry: {
        type: "LineString" as const,
        coordinates: [graph.nodes[a], graph.nodes[b]],
      },
    }));
  return NextResponse.json({ type: "FeatureCollection", features });
}
