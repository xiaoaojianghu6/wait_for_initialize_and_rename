import assert from "node:assert/strict";
import { test } from "node:test";
import { PEOPLE_MIN_SCORE, handledPeople, suggestPeople } from "./people";
import type { Item } from "./item";
import type { Profile } from "./profile";
import type { Relation } from "./relation";

function profile(over: Partial<Profile> & { id: string }): Profile {
  return {
    name: over.id,
    grade: "大三",
    gender: "不填",
    major: "计算机",
    story: "",
    tags: [],
    avatar: null,
    cover: null,
    contact: `wx-${over.id}`,
    createdAt: "2026-12-08T00:00:00+08:00",
    ...over,
  };
}

function item(over: Partial<Item> & { id: string; owner: string }): Item {
  return {
    scene: "pair",
    side: "supply",
    when: { kind: "any" },
    area: "east",
    placeId: null,
    placeName: "",
    choices: { kind: "失物招领" },
    freeform: {},
    payload: {},
    randomOptIn: false,
    state: "open",
    createdAt: "2026-12-08T00:00:00+08:00",
    ...over,
  };
}

const me = profile({
  id: "p1",
  grade: "大三",
  major: "计算机",
  story: "爱打羽毛球，也常去看午夜场电影。",
  tags: ["羽毛球", "电影"],
});

const zero = () => 0;

test("共同兴趣按个加分，最多算两个", async () => {
  const other = profile({ id: "p2", tags: ["羽毛球", "电影", "摄影"] });
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, other],
    items: [],
    relations: [],
    similarity: zero,
  });
  assert.equal(out.length, 1);
  const tag = out[0].reasons.find((reason) => reason.code === "P_TAG")!;
  assert.equal(tag.delta, 20);
  assert.equal(tag.detail, "羽毛球、电影");
});

test("低于阈值的普通人不推荐：宁缺勿滥", async () => {
  const other = profile({ id: "p3", major: "物理" });
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, other],
    items: [],
    relations: [],
    similarity: zero,
  });
  // 只有一个「不同专业」，2 分，够不上阈值
  assert.equal(out.length, 0);
  assert.ok(PEOPLE_MIN_SCORE > 2);
});

test("自我介绍明显像的人就算没有共同标签也会推荐", async () => {
  const other = profile({ id: "p4", story: "周末基本在球场和影院" });
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, other],
    items: [],
    relations: [],
    similarity: () => 0.9,
  });
  assert.equal(out.length, 1);
  const text = out[0].reasons.find((reason) => reason.code === "P_TEXT")!;
  assert.equal(text.delta, 36);
});

test("已标记的人不再推荐：认识的和不想认识的都排除", async () => {
  const known = profile({ id: "p5", tags: ["羽毛球"] });
  const dismissed = profile({ id: "p6", tags: ["羽毛球"] });
  const relations: Relation[] = [
    { id: "p1:p5", viewerId: "p1", targetId: "p5", state: "known", createdAt: "2026-12-08T00:00:00+08:00" },
    { id: "p1:p6", viewerId: "p1", targetId: "p6", state: "dismissed", createdAt: "2026-12-08T00:00:00+08:00" },
  ];
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, known, dismissed],
    items: [],
    relations,
    similarity: zero,
  });
  assert.equal(out.length, 0);
});

test("别人的标记不影响我：关系是单向的", async () => {
  const otherMarkedMe: Relation = {
    id: "p2:p1",
    viewerId: "p2",
    targetId: "p1",
    state: "dismissed",
    createdAt: "2026-12-08T00:00:00+08:00",
  };
  const other = profile({ id: "p2", tags: ["电影"] });
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, other],
    items: [],
    relations: [otherMarkedMe],
    similarity: zero,
  });
  assert.equal(out.length, 1);
});

test("同区域有开放条目算一个信号", async () => {
  const other = profile({ id: "p7", major: "外语", tags: ["电影"] });
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, other],
    items: [
      item({ id: "a", owner: "p1", area: "east" }),
      item({ id: "b", owner: "p7", area: "east" }),
    ],
    relations: [],
    similarity: zero,
  });
  assert.ok(out.length > 0);
  assert.equal(out[0].reasons.some((reason) => reason.code === "P_AREA"), true);
});

test("排序稳定：分数降序，同分按 id 升序", async () => {
  const a = profile({ id: "p-b", tags: ["电影"] });
  const b = profile({ id: "p-a", tags: ["电影"] });
  const c = profile({ id: "p-c", tags: ["电影", "羽毛球"] });
  const out = await suggestPeople({
    viewer: me,
    profiles: [me, a, b, c],
    items: [],
    relations: [],
    similarity: zero,
  });
  assert.deepEqual(out.map((entry) => entry.profile.id), ["p-c", "p-a", "p-b"]);
});

test("已处理列表按标记时间倒序", () => {
  const relations: Relation[] = [
    { id: "p1:p2", viewerId: "p1", targetId: "p2", state: "known", createdAt: "2026-12-08T00:00:00+08:00" },
    { id: "p1:p3", viewerId: "p1", targetId: "p3", state: "dismissed", createdAt: "2026-12-08T01:00:00+08:00" },
  ];
  const out = handledPeople(relations, [profile({ id: "p2" }), profile({ id: "p3" })], "p1");
  assert.deepEqual(out.map((entry) => entry.profile.id), ["p3", "p2"]);
  assert.equal(out[0].state, "dismissed");
});
