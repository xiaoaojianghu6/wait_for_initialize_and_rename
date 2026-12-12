/**
 * 写接口的入参校验（zod）。
 *
 * 这里只管形状和类型：字段是不是字符串、有没有多出来的字段。
 * 字数上下限、图片格式、头像取值这些规则属于领域层，由服务里的领域函数给出带错误码的提示。
 */

import { z } from "zod";
import { PLAYER_ID_PATTERN } from "../domain/avatar";

/** 必填字符串；缺字段和类型不对各给一句中文 */
function requiredString(label: string) {
  return z.string({
    error: (issue) => (issue.input === undefined ? `${label}不能为空` : `${label}必须是字符串`),
  });
}

function optionalString(label: string) {
  return z
    .string({ error: `${label}必须是字符串` })
    .optional();
}

export const SessionSchema = z.object({
  /** 省略就新建一个游客身份 */
  playerId: z
    .string({ error: "playerId 必须是字符串" })
    .trim()
    .regex(PLAYER_ID_PATTERN, "玩家 id 只能由字母、数字、下划线、连字符组成")
    .optional(),
});

export const UpdateMeSchema = z.object({
  name: optionalString("昵称"),
  look: optionalString("头像造型"),
  tone: optionalString("头像肤色"),
  item: optionalString("头像道具"),
  title: optionalString("称号"),
  /** 空串或 null 表示退出小队 */
  squadId: z.union([z.string({ error: "小队 id 必须是字符串" }), z.null()]).optional(),
});

export const VisitSchema = z.object({
  placeId: requiredString("地点").min(1, "请选择有效地点"),
  kind: optionalString("到达方式"),
});

export const PublishStorySchema = z.object({
  placeId: requiredString("地点").min(1, "请选择有效地点"),
  title: requiredString("标题"),
  body: requiredString("正文"),
  image: optionalString("图片"),
});

export const AnswerQuestSchema = z.object({
  /** 猜的地点：可以是地点 id，也可以是选项上显示的地点名 */
  guess: requiredString("猜测").min(1, "请先选一个地点").max(64, "猜测内容太长"),
});

export const RouteQuerySchema = z.object({
  from: requiredString("起点").min(1, "缺少起点"),
  to: requiredString("终点").min(1, "缺少终点"),
});

export const CreateSquadSchema = z.object({
  name: z.string({ error: "小队名必须是文字" }).trim().min(2, { error: "小队名至少 2 个字" }).max(20, { error: "小队名最多 20 个字" }),
});
