import { noStoreResponse } from "@/core/http";
import type { AboutKey, Profile } from "@/matching/profile";
import { publicProfile } from "@/matching/profile";
import { saveProfile } from "@/matching/service";
import { getProfile, listProfiles } from "@/matching/store";
import { readJson, send, str, viewerOf, badRequest } from "../_renhe";

/** 只留字符串值；不是对象的整块丢掉，格式校验交给 service */
function aboutOf(raw: unknown): Partial<Record<AboutKey, string>> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Partial<Record<AboutKey, string>> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") out[key as AboutKey] = value;
  }
  return out;
}

/** GET：我自己的信息卡（带联系方式）+ 所有人脱敏后的信息卡（演示时切换身份用） */
export async function GET(request: Request) {
  const viewer = viewerOf(request);
  return noStoreResponse({
    me: viewer ? getProfile(viewer) : null,
    profiles: listProfiles().map(publicProfile),
  });
}

/** POST：建或改我自己的信息卡。id 一律取请求头里的身份，不接受 body 里的 id */
export async function POST(request: Request) {
  const viewer = viewerOf(request);
  if (!viewer) return badRequest("缺少身份");

  const body = await readJson(request);
  const input: Partial<Profile> = {
    id: viewer,
    name: str(body.name),
    grade: str(body.grade),
    gender: str(body.gender),
    major: str(body.major),
    intro: str(body.intro),
    about: aboutOf(body.about),
    avatar: body.avatar === null ? null : str(body.avatar),
    cover: body.cover === null ? null : str(body.cover),
    contact: str(body.contact),
    tags: Array.isArray(body.tags)
      ? body.tags.filter((tag): tag is string => typeof tag === "string")
      : undefined,
  };
  return send(saveProfile(input, new Date()));
}
