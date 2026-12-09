import assert from "node:assert/strict";
import { test } from "node:test";
import { buildSeed } from "../../seed/seed";
import { match, type Candidate } from "./engine";
import { isExpired, type Item } from "./item";
import { LEXICAL } from "./semantic";

// 固定时间 + 固定数据 + 固定通道（词面相似）。改打分权重、改切词、改种子文案，这里都会红——这是回归闸门。
const NOW = new Date("2026-12-08T18:00:00+08:00");
const seed = buildSeed(NOW);
const byProfile = new Map(seed.profiles.map((p) => [p.id, p]));
const acceptedCount = (id: string) =>
  seed.interests.filter((i) => i.state === "accepted" && (i.toItemId === id || i.fromItemId === id)).length;

function candidate(item: Item): Candidate {
  const profile = byProfile.get(item.owner);
  assert.ok(profile, `种子里的条目 ${item.id} 没有对应信息卡`);
  return { item, profile, acceptedCount: acceptedCount(item.id) };
}

const CTX = { now: NOW, similarity: LEXICAL.similarity, semanticLabel: LEXICAL.label };

async function rowsFor(baseId: string) {
  const base = seed.items.find((i) => i.id === baseId);
  assert.ok(base, `种子里没有 ${baseId}`);
  const cands = seed.items.filter((i) => i.scene === base.scene && i.id !== base.id).map(candidate);
  const results = await match(base.scene, candidate(base), cands, CTX);
  return results.map((r) => ({
    id: r.candidateId,
    v: r.verdict === "match" ? "match" : r.blockedBy!.code,
    s: r.score,
    why: r.reasons.map((x) => `${x.code}:${x.delta}`),
  }));
}

test("种子覆盖三个场景，两边都有条目", () => {
  assert.deepEqual([...new Set(seed.items.map((i) => i.scene))].sort(), ["group", "pair", "venue"]);
  for (const scene of ["pair", "group", "venue"] as const) {
    const sides = new Set(seed.items.filter((i) => i.scene === scene).map((i) => i.side));
    assert.ok(sides.has("supply") && sides.has("demand"), `${scene} 场景缺一边`);
  }
});

test("种子时间跟着 now 走：除了故意过期的那条，都还没过期", () => {
  for (const item of seed.items) {
    const expired = isExpired(item, NOW);
    if (item.id === "it-milk-tea-expired") assert.equal(expired, true, "这条是故意放进去演示过期的");
    else assert.equal(expired, false, `${item.id} 不该过期`);
  }
});

test("种子是确定的：同一个时间生成两次完全一样", () => {
  assert.deepEqual(buildSeed(NOW), buildSeed(NOW));
  assert.notDeepEqual(buildSeed(NOW), buildSeed(new Date(NOW.getTime() + 3600_000)));
});

test("快照：丢雨伞的匹配结果", async () => {
  assert.deepEqual(await rowsFor("it-umbrella-lost"), [
    { id: "it-umbrella-found", v: "match", s: 98, why: ["R_RESOURCE:30", "R_QUANTITY:25", "R_OVERLAP:20", "R_AREA:20", "R_SEMANTIC:3"] },
    { id: "it-express-pick", v: "H_KIND", s: 0, why: [] },
    { id: "it-express-want", v: "H_SIDE", s: 0, why: [] },
    { id: "it-milk-tea-expired", v: "H_EXPIRED", s: 0, why: [] },
    { id: "it-racket-lend", v: "H_KIND", s: 0, why: [] },
    { id: "it-racket-want", v: "H_SIDE", s: 0, why: [] },
  ]);
});

test("快照：旧电影条目按共同意愿策略排序，文本只作辅助", async () => {
  assert.deepEqual(await rowsFor("it-movie-host"), [
    {
      id: "it-movie-join",
      v: "match",
      s: 76,
      why: ["R_INTENT:30", "R_INTEREST:20", "R_PREFERENCE:0", "R_LEVEL:0", "R_OVERLAP:15", "R_AREA:10", "R_SEMANTIC:1"],
    },
    {
      id: "it-movie-join-kai",
      v: "match",
      s: 66,
      why: ["R_INTENT:30", "R_INTEREST:20", "R_PREFERENCE:0", "R_LEVEL:0", "R_OVERLAP:15", "R_AREA:0", "R_SEMANTIC:1"],
    },
    { id: "it-badminton-host", v: "H_SIDE", s: 0, why: [] },
    { id: "it-badminton-join", v: "H_FULL", s: 0, why: [] },
    { id: "it-badminton-join-tang", v: "H_KIND", s: 0, why: [] },
    { id: "it-badminton-join-yan", v: "H_KIND", s: 0, why: [] },
    { id: "it-club-recruit", v: "H_STRATEGY", s: 0, why: [] },
    { id: "it-contest-host", v: "H_STRATEGY", s: 0, why: [] },
    { id: "it-contest-join", v: "H_STRATEGY", s: 0, why: [] },
  ]);
});

test("快照：找羽毛球场的匹配结果", async () => {
  assert.deepEqual(await rowsFor("it-court-want"), [
    { id: "it-court-release", v: "match", s: 96, why: ["R_RESOURCE:30", "R_QUANTITY:25", "R_OVERLAP:20", "R_AREA:20", "R_SEMANTIC:1"] },
    { id: "it-classroom-release", v: "H_KIND", s: 0, why: [] },
    { id: "it-court-want-yan", v: "H_SIDE", s: 0, why: [] },
  ]);
});

test("同样的输入重复算，结果完全一致", async () => {
  for (const baseId of ["it-umbrella-lost", "it-movie-host", "it-court-want"]) {
    assert.equal(JSON.stringify(await rowsFor(baseId)), JSON.stringify(await rowsFor(baseId)), baseId);
  }
});
