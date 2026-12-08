/**
 * 人和层接口的公共部分：身份、请求体、统一的成功/失败响应。
 *
 * 身份是演示级的：浏览器本地生成一个 id 放 localStorage，每次请求带 `x-profile-id`。
 * 没有登录、没有校验，谁都能填别人的 id——只适合黑客松现场演示，不是真实账号体系。
 */

import { noStoreResponse } from "@/core/http";
import type { Result } from "@/matching/service";
import { NextResponse } from "next/server";

export const VIEWER_HEADER = "x-profile-id";

export function viewerOf(request: Request): string | null {
  return request.headers.get(VIEWER_HEADER)?.trim() || null;
}

export function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** 读 JSON 请求体；不是对象就当空对象，字段校验交给 service */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function badRequest(error: string): NextResponse {
  return noStoreResponse({ error }, { status: 400 });
}

/** Result → 响应：成功直接返回数据，失败返回 { error } 和 400 */
export function send<T>(result: Result<T>): NextResponse {
  return result.ok ? noStoreResponse(result.value) : badRequest(result.error);
}
