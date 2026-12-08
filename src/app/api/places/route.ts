import { jsonResponse } from "@/core/http";
import { searchPlaces } from "@/map/places/search";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const lng = Number(searchParams.get("lng"));
  const lat = Number(searchParams.get("lat"));
  const from = Number.isFinite(lng) && Number.isFinite(lat) ? { lng, lat } : undefined;
  return jsonResponse({ items: searchPlaces(q, 20, from) });
}
