import { NextResponse } from "next/server";

/**
 * 数据接口的统一响应头。
 *
 * campus/*.json 是构建期产物，重新构建后内容会变。Next.js 的 Route Handler
 * 默认不带 Cache-Control，浏览器会按启发式规则缓存——用户改了数据后
 * 刷新页面还是旧的（喻家湖裁掉之后湖还在，就是这个原因）。
 *
 * 开发环境完全不缓存；生产环境缓存一小时，数据重新构建后走版本号失效。
 */
export function jsonResponse(data: unknown): NextResponse {
  return NextResponse.json(data, {
    headers: {
      "Cache-Control":
        process.env.NODE_ENV === "development"
          ? "no-store, must-revalidate"
          : "public, max-age=3600, stale-while-revalidate=86400",
    },
  });
}

/**
 * 可变状态的响应头。标注这类用户随时会改的数据，生产也不能缓存，
 * 否则确认/删除之后别人看到的还是旧列表。
 */
export function noStoreResponse(data: unknown, init?: { status?: number }): NextResponse {
  return NextResponse.json(data, {
    status: init?.status,
    headers: { "Cache-Control": "no-store, must-revalidate" },
  });
}
