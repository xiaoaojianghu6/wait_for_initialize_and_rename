/**
 * 路由层的统一响应和入参解析。
 *
 * 成功：{ ok: true, data }
 * 失败：{ ok: false, error: { code, message } }，状态码取领域错误的 status。
 * 预期之外的异常一律按内部错误处理，只记日志，不把堆栈吐给前端。
 */

import type { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { noStoreResponse } from "@/core/http";
import { ErrorCode, GameError } from "../domain/errors";

export type ErrorBody = { ok: false; error: { code: string; message: string } };

function errorBody(code: string, message: string): ErrorBody {
  return { ok: false, error: { code, message } };
}

function toGameError(error: unknown): GameError {
  if (error instanceof GameError) return error;
  if (error instanceof ZodError) {
    return new GameError(ErrorCode.VALIDATION_ERROR, error.issues[0]?.message ?? "请求参数不合法");
  }
  return new GameError(ErrorCode.INTERNAL_ERROR, "服务器出了点问题，请稍后再试", 500);
}

/** 用 zod 校验任意入参（请求体、查询参数），不通过就抛 400 */
export function parseWith<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw toGameError(result.error);
  return result.data;
}

/** 读请求体并用 zod 校验；不是合法 JSON 就抛 400 */
export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new GameError(ErrorCode.BAD_JSON, "请求体不是合法的 JSON");
  }
  return parseWith(schema, raw);
}

/** 包一层：把业务结果包成统一响应，把异常翻译成统一错误 */
export async function handleRoute(run: () => unknown | Promise<unknown>): Promise<NextResponse> {
  try {
    return noStoreResponse({ ok: true, data: await run() });
  } catch (error) {
    const gameError = toGameError(error);
    if (gameError.status >= 500) console.error("[game]", error);
    return noStoreResponse(errorBody(gameError.code, gameError.message), { status: gameError.status });
  }
}
