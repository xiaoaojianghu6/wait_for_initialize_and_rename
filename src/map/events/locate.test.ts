/**
 * 活动文本落地点：热帖里只有一段中文，没有地点字段。
 * 这里锁住四件事：词表最长匹配、教室号规则、时间三档、匹配不到就不落点。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildGazetteer, findPlaces, locate, normalizeSurface, parseTime } from "./locate";
import type { Place } from "@/map/places/search";

const places: Place[] = [
  { id: 1, name: "东九教学楼", kind: "university", lng: 114.4165, lat: 30.5127 },
  { id: 2, name: "东一楼", kind: "university", lng: 114.4121, lat: 30.5136 },
  { id: 3, name: "韵苑学生食堂", kind: "restaurant", lng: 114.4235, lat: 30.5203 },
  { id: 4, name: "菜鸟驿站（韵苑二栋）", kind: "parcel", lng: 114.4261, lat: 30.5168 },
  { id: 5, name: "光谷体育馆", kind: "sports_centre", lng: 114.4126, lat: 30.5104 },
  { id: 6, name: "沁苑", kind: "residential", lng: 114.4159, lat: 30.5125, aliases: ["沁苑学生公寓"] },
];

const gaz = buildGazetteer(places);

test("归一：全角转半角、去空白与「华科」前缀", () => {
  assert.equal(normalizeSurface(" 华科 东九教学楼 "), "东九教学楼");
  assert.equal(normalizeSurface("东１楼"), "东1楼");
});

test("词表：别名也进词表，长名字优先匹配", () => {
  assert.ok(gaz.bySurface.get("沁苑学生公寓"), "别名应该进词表");
  const hits = findPlaces("明天去东九教学楼听讲座，不是东九舍", gaz);
  assert.equal(hits[0].entry.name, "东九教学楼");
  assert.equal(hits[0].how, "gazetteer");
});

test("教室号规则：东一楼117-118 命中东一楼，并记下教室号", () => {
  const hits = findPlaces("10月1日 9:00—16:00｜东一楼117-118", gaz);
  const room = hits.find((h) => h.how === "classroom");
  assert.ok(room, "应该命中教室号规则");
  assert.equal(room.entry.name, "东一楼");
  assert.equal(room.room, "117-118");
});

test("教室号规则不会和词表重复计：同一段只算一次", () => {
  const hits = findPlaces("东一楼117集合", gaz);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].how, "classroom");
});

test("时间：既写日期又写钟点＝explicit", () => {
  const t = parseTime("10月1日 9:00—16:00｜东一楼117-118", "2026-09-28T12:00:00+08:00");
  assert.equal(t.kind, "explicit");
  assert.equal(t.start, "2026-10-01T09:00:00+08:00");
  assert.equal(t.end, "2026-10-01T16:00:00+08:00");
});

test("时间：11.8 这种写法也算明确日期（没写年份时按发布日推）", () => {
  const t = parseTime("11.8--风蓝动漫社萌歌会 18:30~21:30", "2026-11-01T10:00:00+08:00");
  assert.equal(t.kind, "explicit");
  assert.equal(t.start, "2026-11-08T18:30:00+08:00");
});

test("时间：只写「明天下午3点」＝inferred", () => {
  const t = parseTime("明天下午3点在东一楼开讲", "2026-12-08T10:00:00+08:00");
  assert.equal(t.kind, "inferred");
  assert.equal(t.start, "2026-12-09T15:00:00+08:00");
});

test("时间：什么都没有＝publish_only，不瞎编", () => {
  const t = parseTime("今日小雪，记得添衣", "2026-12-08T10:00:00+08:00");
  assert.equal(t.kind, "publish_only");
  assert.equal(t.start, undefined);
});

test("locate：有地点有时间时置信度最高；没地点不掉点", () => {
  const good = locate("10月1日 9:00—16:00｜东一楼117-118 FOCUS电路培训", "2026-09-28T12:00:00+08:00", gaz, 0.7);
  assert.equal(good.place?.name, "东一楼");
  assert.ok(good.confidence >= 0.85, `实际 ${good.confidence}`);

  const noPlace = locate("11月8日晚18:30~21:30 萌歌会", "2026-11-01T10:00:00+08:00", gaz, 0.7);
  assert.equal(noPlace.place, null);
  assert.equal(noPlace.time.kind, "explicit");
});

test("locate：地点只按词表命中，不做模糊猜", () => {
  const r = locate("篮球赛报名", "2026-12-08T10:00:00+08:00", gaz, 0.7);
  assert.equal(r.place, null);
  assert.equal(r.hits.length, 0);
});
