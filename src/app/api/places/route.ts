import { NextResponse } from "next/server";
import { searchPlaces } from "@/map/places/search";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  return NextResponse.json({ items: searchPlaces(q) });
}
