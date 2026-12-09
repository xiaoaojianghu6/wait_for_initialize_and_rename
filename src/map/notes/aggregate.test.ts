import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateHeat, HOT_VOICES, sanitizeNote, type Note } from "./aggregate";

function note(partial: Partial<Note>): Note {
  return {
    id: "n1",
    placeId: 101,
    placeName: "韵苑学生食堂",
    lng: 114.42,
    lat: 30.51,
    text: "一楼的拌面不错",
    author: "甲",
    createdAt: "2026-12-09T10:00:00+08:00",
    ...partial,
  };
}

test("同一个人说十次只算一个声音，但条数照实", () => {
  const heat = aggregateHeat(Array.from({ length: 10 }, (_, i) => note({ id: `n${i}` })));
  assert.equal(heat[0].count, 10);
  assert.equal(heat[0].voices, 1);
  assert.equal(heat[0].hot, false);
});

test("三个人说过才算热门", () => {
  const two = aggregateHeat([note({ author: "甲" }), note({ id: "n2", author: "乙" })]);
  assert.equal(two[0].hot, false);
  const three = aggregateHeat([
    note({ author: "甲" }),
    note({ id: "n2", author: "乙" }),
    note({ id: "n3", author: "丙" }),
  ]);
  assert.equal(three[0].voices, HOT_VOICES);
  assert.equal(three[0].hot, true);
});

test("按地点分开聚合，热门排前面", () => {
  const heat = aggregateHeat([
    note({ placeId: 1, placeName: "东一楼", author: "甲" }),
    note({ id: "n2", placeId: 2, placeName: "西十二楼", author: "甲" }),
    note({ id: "n3", placeId: 2, placeName: "西十二楼", author: "乙" }),
    note({ id: "n4", placeId: 2, placeName: "西十二楼", author: "丙" }),
  ]);
  assert.equal(heat[0].placeName, "西十二楼");
  assert.equal(heat[0].hot, true);
  assert.equal(heat[1].placeName, "东一楼");
});

test("标签按出现次数排，最多三个", () => {
  const heat = aggregateHeat([
    note({ tag: "好吃", id: "a", author: "甲" }),
    note({ tag: "好吃", id: "b", author: "乙" }),
    note({ tag: "人少", id: "c", author: "丙" }),
    note({ tag: "便宜", id: "d", author: "丁" }),
    note({ tag: "靠窗", id: "e", author: "戊" }),
  ]);
  assert.deepEqual(heat[0].tags, ["好吃", "便宜", "靠窗"]);
});

test("空留言不收，太长截断，标签限八个字", () => {
  assert.equal(sanitizeNote({ text: "   " }), null);
  const long = sanitizeNote({ text: "好".repeat(200), tag: "这是一个特别长的标签名" });
  assert.equal(long?.text.length, 80);
  assert.equal(long?.tag?.length, 8);
});

test("最新一句用来做卡片摘要", () => {
  const heat = aggregateHeat([
    note({ id: "a", text: "旧的", createdAt: "2026-12-01T10:00:00+08:00" }),
    note({ id: "b", text: "新的", createdAt: "2026-12-09T10:00:00+08:00" }),
  ]);
  assert.equal(heat[0].latest, "新的");
});
