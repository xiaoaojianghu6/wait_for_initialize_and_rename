/**
 * 领域错误：规则被违反时抛出，带稳定的错误码和 HTTP 状态。
 *
 * 路由层只认这个类型，把它翻译成统一响应；其余异常一律按内部错误处理，
 * 不把堆栈和内部细节吐给前端。
 */

export const ErrorCode = {
  /** 请求体或查询参数没通过校验 */
  VALIDATION_ERROR: "VALIDATION_ERROR",
  /** 请求体不是合法 JSON */
  BAD_JSON: "BAD_JSON",
  /** 服务端出了预期之外的问题 */
  INTERNAL_ERROR: "INTERNAL_ERROR",
  /** 数据库还没准备好（缺地点数据等） */
  DB_NOT_READY: "DB_NOT_READY",
  PLAYER_NOT_FOUND: "PLAYER_NOT_FOUND",
  PLACE_NOT_FOUND: "PLACE_NOT_FOUND",
  /** 还没到这个地点，不能发故事 */
  NOT_AT_PLACE: "NOT_AT_PLACE",
  STORY_NOT_FOUND: "STORY_NOT_FOUND",
  STORY_TITLE_INVALID: "STORY_TITLE_INVALID",
  STORY_BODY_INVALID: "STORY_BODY_INVALID",
  STORY_IMAGE_INVALID: "STORY_IMAGE_INVALID",
  LIKE_LIMIT: "LIKE_LIMIT",
  VISIT_KIND_INVALID: "VISIT_KIND_INVALID",
  QUEST_NOT_FOUND: "QUEST_NOT_FOUND",
  QUEST_ALREADY_ACCEPTED: "QUEST_ALREADY_ACCEPTED",
  QUEST_NOT_READY: "QUEST_NOT_READY",
  QUEST_ALREADY_CLAIMED: "QUEST_ALREADY_CLAIMED",
  /** 当前步骤不是猜地点 */
  QUEST_STEP_MISMATCH: "QUEST_STEP_MISMATCH",
  /** 成就还没解锁，称号不能佩戴 */
  TITLE_LOCKED: "TITLE_LOCKED",
  NAME_INVALID: "NAME_INVALID",
  AVATAR_INVALID: "AVATAR_INVALID",
  SQUAD_NOT_FOUND: "SQUAD_NOT_FOUND",
  SQUAD_EXISTS: "SQUAD_EXISTS",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export class GameError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string, status = 400) {
    super(message);
    this.name = "GameError";
    this.code = code;
    this.status = status;
  }
}
