import { noStoreResponse } from "@/core/http";
import type { ItemInput, SceneKey, TimeSlot, When } from "@/matching/item";
import { isSceneKey } from "@/matching/item";
import { listScenes } from "@/matching/scenes";
import { createItem } from "@/matching/service";
import { listItems } from "@/matching/store";
import { badRequest, readJson, send, str, viewerOf } from "../_renhe";

/** GET：条目列表（可按场景筛）+ 场景配置（词表、字段名） */
export async function GET(request: Request) {
  const scene = new URL(request.url).searchParams.get("scene");
  return noStoreResponse({
    items: listItems(isSceneKey(scene) ? scene : undefined),
    scenes: listScenes(),
  });
}

function itemInputOf(body: Record<string, unknown>): Partial<ItemInput> {
  const payload = body.payload as { peopleMax?: unknown } | undefined;
  return {
    scene: str(body.scene) as SceneKey | undefined,
    side: body.side === "demand" ? "demand" : "supply",
    when: whenOf(body.when),
    // 区域原样透传：填了不存在的区域要让 validateItem 报出来，而不是悄悄当成没填
    area: (str(body.area) as ItemInput["area"]) ?? null,
    placeId: typeof body.placeId === "number" ? body.placeId : null,
    placeName: str(body.placeName),
    choices: body.choices as Record<string, string> | undefined,
    freeform: body.freeform as Record<string, string> | undefined,
    payload: typeof payload?.peopleMax === "number" ? { peopleMax: payload.peopleMax } : {},
    randomOptIn: body.randomOptIn === true,
  };
}

/** 时间：前端传 { kind: "any" } 或 { kind: "slots", slots: [{start, end}] } */
function whenOf(raw: unknown): When {
  if (!raw || typeof raw !== "object") return { kind: "any" };
  const input = raw as { kind?: unknown; slots?: unknown };
  if (input.kind !== "slots") return { kind: "any" };
  const list = Array.isArray(input.slots) ? input.slots : [];
  const slots: TimeSlot[] = list.map((slot) => {
    const one = (slot ?? {}) as { start?: unknown; end?: unknown };
    return { start: String(one.start ?? ""), end: String(one.end ?? "") };
  });
  return { kind: "slots", slots };
}

/** POST：用我的身份发一条 */
export async function POST(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");
  return send(createItem(viewer, itemInputOf(await readJson(request)), new Date()));
}
