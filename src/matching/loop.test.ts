import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

// 存储目录必须在导入 store 之前指到临时目录，测试才不会碰 data/
const dir = mkdtempSync(join(tmpdir(), "renhe-loop-"));
process.env.RENHE_DATA_DIR = dir;

const service = await import("./service");
const store = await import("./store");
const { LEXICAL } = await import("./semantic");
const { hasContact } = await import("./views");

const NOW = new Date("2026-12-08T12:00:00+08:00");
const LATER = new Date("2026-12-08T13:00:00+08:00");
const iso = (hours: number) => new Date(NOW.getTime() + hours * 3600_000).toISOString();

after(() => rmSync(dir, { recursive: true, force: true }));

function reset() {
  store.replaceAll({ profiles: [], items: [], interests: [] });
}

function card(id: string, name: string, over: Record<string, unknown> = {}) {
  const saved = service.saveProfile(
    { id, name, grade: "大三", major: "计算机", intro: "", tags: [], contact: `微信 ${id}`, ...over },
    NOW,
  );
  assert.ok(saved.ok, `建信息卡失败：${!saved.ok && saved.error}`);
  return saved.value;
}

function post(owner: string, over: Record<string, unknown> = {}) {
  return service.createItem(
    owner,
    {
      scene: "pair",
      side: "supply",
      whenStart: iso(2),
      whenEnd: iso(6),
      area: "east",
      placeName: "东九教学楼",
      choices: { kind: "失物招领" },
      freeform: { description: "在东九楼捡到一把黑色雨伞" },
      ...over,
    },
    NOW,
  );
}

function must<T>(result: { ok: true; value: T } | { ok: false; error: string }): T {
  assert.ok(result.ok, `本该成功：${!result.ok && result.error}`);
  return result.value;
}

function refused<T>(result: { ok: true; value: T } | { ok: false; error: string }): string {
  assert.ok(!result.ok, "本该被拒却通过了");
  return result.error;
}

test("没有信息卡不能发条目", () => {
  reset();
  assert.match(refused(post("p-nobody")), /信息卡/);
});

test("信息卡校验：姓名和联系方式必填，标签须在词表里", () => {
  reset();
  assert.match(refused(service.saveProfile({ id: "p1", name: "", contact: "微信 a" }, NOW)), /姓名/);
  assert.match(refused(service.saveProfile({ id: "p1", name: "甲", contact: "" }, NOW)), /联系方式/);
  assert.match(refused(service.saveProfile({ id: "p1", name: "甲", contact: "微信 a", tags: ["爬树"] }, NOW)), /标签/);
  const p = must(service.saveProfile({ id: "p1", name: "甲", contact: "微信 a", tags: ["电影"] }, NOW));
  assert.equal(p.id, "p1");
  const again = must(service.saveProfile({ id: "p1", major: "机械" }, NOW));
  assert.equal(again.name, "甲", "没传的字段沿用旧值");
  assert.equal(again.major, "机械");
  assert.equal(again.createdAt, p.createdAt);
});

test("发条目：选项须在词表里，类型必填，组队供应侧要填人数上限", () => {
  reset();
  card("p1", "甲");
  assert.match(refused(post("p1", { choices: { kind: "捡到宝" } })), /词表/);
  assert.match(refused(post("p1", { choices: { nope: "失物招领" } })), /选项字段/);
  assert.match(refused(post("p1", { choices: {} })), /先选类型/);
  assert.match(refused(post("p1", { scene: "group", choices: { kind: "看电影" } })), /人数上限/);
  assert.match(refused(post("p1", { freeform: { nope: "x" } })), /文本字段/);
  assert.match(refused(post("p1", { whenEnd: iso(1) })), /结束时间/);
  assert.match(refused(post("p1", { area: "north" })), /区域/);
  const item = must(post("p1"));
  assert.equal(item.state, "open");
  assert.equal(item.owner, "p1");
  assert.equal(item.randomOptIn, false);
  assert.deepEqual(item.payload, {});
});

test("匹配：只能看自己的条目；结果带理由；没撮合成功看不到联系方式", async () => {
  reset();
  card("p1", "甲", { intro: "爱打羽毛球" });
  card("p2", "乙", { intro: "丢了一把伞" });
  const mine = must(post("p1"));
  const theirs = must(post("p2", { side: "demand", freeform: { description: "在东九楼丢了一把黑色雨伞" } }));
  const other = must(post("p2", { side: "demand", choices: { kind: "代取快递" } }));

  assert.match(refused(await service.matchFor("p2", mine.id, NOW, LEXICAL)), /自己/);

  const view = must(await service.matchFor("p1", mine.id, NOW, LEXICAL));
  assert.equal(view.item.id, mine.id);
  assert.equal(view.expired, false);
  assert.equal(view.semanticLabel, LEXICAL.label);
  const matched = view.results.find((r) => r.candidate.id === theirs.id)!;
  assert.equal(matched.verdict, "match");
  assert.ok(matched.score > 0);
  assert.ok(matched.reasons.length >= 3);
  assert.equal("contact" in matched.profile, false, "没撮合成功不给联系方式");
  const blocked = view.results.find((r) => r.candidate.id === other.id)!;
  assert.equal(blocked.blockedBy?.code, "H_KIND");
});

test("申请：不能申请自己、不能跨场景、不能重复申请，申请阶段看不到对方联系方式", () => {
  reset();
  card("p1", "甲");
  card("p2", "乙");
  const mine = must(post("p1"));
  const theirs = must(post("p2", { side: "demand" }));
  const venue = must(post("p2", { scene: "venue", side: "demand", choices: { kind: "羽毛球" } }));

  assert.match(refused(service.createInterest("p1", theirs.id, theirs.id, NOW)), /自己/);
  assert.match(refused(service.createInterest("p1", mine.id, mine.id, NOW)), /自己/);
  assert.match(refused(service.createInterest("p2", mine.id, theirs.id, NOW)), /自己发的条目/);
  assert.match(refused(service.createInterest("p1", mine.id, venue.id, NOW)), /不同场景/);

  const applied = must(service.createInterest("p1", mine.id, theirs.id, NOW));
  assert.equal(applied.state, "pending");
  assert.equal(applied.via, "manual");
  assert.equal("contact" in applied.toProfile, false, "对方联系方式要等同意");
  assert.equal("contact" in applied.fromProfile, true, "自己的联系方式自己看得到");
  assert.match(refused(service.createInterest("p1", mine.id, theirs.id, NOW)), /已经申请过/);
  assert.equal(store.listInterests().length, 1);
});

test("确认：只有被申请方能决定，只有待确认能决定；同意后互相看到联系方式", () => {
  reset();
  card("p1", "甲");
  card("p2", "乙");
  const mine = must(post("p1"));
  const theirs = must(post("p2", { side: "demand" }));
  const applied = must(service.createInterest("p1", mine.id, theirs.id, NOW));

  assert.match(refused(service.decideInterest("p1", applied.id, "accepted", NOW)), /被申请的一方/);
  const accepted = must(service.decideInterest("p2", applied.id, "accepted", LATER));
  assert.equal(accepted.state, "accepted");
  assert.equal(accepted.decidedAt, LATER.toISOString());
  assert.equal("contact" in accepted.toProfile, true);
  assert.equal("contact" in accepted.fromProfile, true);
  assert.ok(hasContact(accepted.fromProfile), "撮合成功后类型上带联系方式");
  assert.equal(accepted.fromProfile.contact, "微信 p1");
  assert.match(refused(service.decideInterest("p2", applied.id, "declined", LATER)), /已经处理过/);

  // 双方条目都变成已撮合
  assert.equal(store.getItem(mine.id)!.state, "matched");
  assert.equal(store.getItem(theirs.id)!.state, "matched");
  // 撮合成功后，别人也还是看不到联系方式
  card("p3", "丙");
  assert.equal("contact" in service.profileFor("p3", store.getProfile("p1")!), false);
  assert.equal("contact" in service.profileFor("p2", store.getProfile("p1")!), true);
});

test("婉拒：状态记为已婉拒，之后可以重新申请", () => {
  reset();
  card("p1", "甲");
  card("p2", "乙");
  const mine = must(post("p1"));
  const theirs = must(post("p2", { side: "demand" }));
  const applied = must(service.createInterest("p1", mine.id, theirs.id, NOW));
  const declined = must(service.decideInterest("p2", applied.id, "declined", LATER));
  assert.equal(declined.state, "declined");
  assert.equal(store.getItem(mine.id)!.state, "open", "被婉拒不改变条目状态");
  const again = must(service.createInterest("p1", mine.id, theirs.id, LATER));
  assert.equal(again.state, "pending");
});

test("人数上限：两个名额收满后条目已撮合，第三个人被拒并说明名额已满", async () => {
  reset();
  card("host", "发起人");
  card("a", "甲");
  card("b", "乙");
  card("c", "丙");
  const host = must(
    post("host", {
      scene: "group",
      choices: { kind: "运动", commitment: "每周一次" },
      payload: { peopleMax: 2 },
    }),
  );
  const join = (who: string) =>
    must(
      post(who, {
        scene: "group",
        side: "demand",
        choices: { kind: "运动", commitment: "每周一次" },
        freeform: { description: "想找羽毛球搭子" },
      }),
    );
  const ja = join("a");
  const jb = join("b");
  const jc = join("c");

  const first = must(service.createInterest("a", ja.id, host.id, NOW));
  must(service.decideInterest("host", first.id, "accepted", LATER));
  assert.equal(store.getItem(host.id)!.state, "open", "还没满员，仍在进行中");
  assert.equal(store.acceptedCount(host.id), 1);
  assert.equal(store.getItem(ja.id)!.state, "matched", "需求侧撮合成功即结束");

  const second = must(service.createInterest("b", jb.id, host.id, LATER));
  must(service.decideInterest("host", second.id, "accepted", LATER));
  assert.equal(store.getItem(host.id)!.state, "matched");
  assert.equal(store.acceptedCount(host.id), 2);

  const view = must(await service.matchFor("c", jc.id, LATER, LEXICAL));
  const row = view.results.find((r) => r.candidate.id === host.id)!;
  assert.equal(row.verdict, "blocked");
  assert.equal(row.blockedBy?.code, "H_FULL");
  assert.equal(row.slotsLeft, 0);
  assert.match(refused(service.createInterest("c", jc.id, host.id, LATER)), /名额已满/);
});

test("快捷推荐：双方都勾了才推荐，pending等待人工确认后占名额", async () => {
  reset();
  card("p1", "甲", { intro: "喜欢看电影" });
  card("p2", "乙", { intro: "喜欢看电影" });
  const mine = must(
    post("p1", {
      scene: "group",
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "明晚想看《寻梦环游记》，找几个人一起" },
      payload: { peopleMax: 4 },
      randomOptIn: true,
    }),
  );
  const theirs = must(
    post("p2", {
      scene: "group",
      side: "demand",
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "想找人一起看《寻梦环游记》" },
      randomOptIn: true,
    }),
  );
  const notOpted = must(
    post("p2", {
      scene: "group",
      side: "demand",
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "想找人一起看《寻梦环游记》" },
      randomOptIn: false,
    }),
  );
  const plain = must(post("p1", { scene: "group", choices: { kind: "约饭" }, payload: { peopleMax: 2 } }));
  // 同样勾了随机组队，但文本写得笼统，分数比 theirs 低
  card("p3", "丙", { intro: "" });
  const weak = must(
    post("p3", {
      scene: "group",
      side: "demand",
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "想看个电影" },
      randomOptIn: true,
    }),
  );

  assert.match(refused(await service.randomPair("p1", plain.id, NOW, LEXICAL)), /没勾随机组队/);

  // 需求侧也能发起配对；同一对不会重复配
  const paired = must(await service.randomPair("p2", theirs.id, NOW, LEXICAL));
  assert.equal(paired.state, "pending");
  assert.equal(paired.via, "random");
  assert.equal(paired.toItem.id, mine.id, "取分数最高的那个，不是分数低的");
  assert.equal("contact" in paired.toProfile, false, "快捷推荐不能提前公开联系方式");
  assert.equal(store.acceptedCount(mine.id), 0, "待确认不占名额");
  must(service.decideInterest("p1", paired.id, "accepted", LATER));
  assert.equal(store.acceptedCount(mine.id), 1, "发起方也算一个名额");
  assert.equal(store.getItem(mine.id)!.state, "open", "4 人上限用了 1 个，还在进行中");
  assert.equal(store.getItem(theirs.id)!.state, "matched");
  assert.equal(store.getItem(notOpted.id)!.state, "open");

  const next = must(await service.randomPair("p1", mine.id, NOW, LEXICAL));
  assert.equal(next.toItem.id, weak.id, "配过的不再配，轮到下一个");
  assert.equal(next.state, "pending");
  must(service.decideInterest("p3", next.id, "accepted", LATER));
  assert.equal(store.acceptedCount(mine.id), 2);
  assert.equal(store.getItem(mine.id)!.state, "open", "4 人上限用了 2 个，还在进行中");
});

test("随机组队：没有合适的对象就说清原因，不硬凑", async () => {
  reset();
  card("p1", "甲", { intro: "喜欢看电影" });
  card("p2", "乙", { intro: "喜欢自习" });
  const mine = must(
    post("p1", {
      scene: "group",
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "明晚想看《寻梦环游记》" },
      payload: { peopleMax: 4 },
      randomOptIn: true,
    }),
  );
  // 对方没勾随机组队
  must(
    post("p2", {
      scene: "group",
      side: "demand",
      choices: { kind: "看电影", commitment: "一次" },
      freeform: { description: "想找人一起看《寻梦环游记》" },
      randomOptIn: false,
    }),
  );
  assert.match(refused(await service.randomPair("p1", mine.id, NOW, LEXICAL)), /没有合适的随机队友/);

  // 勾了但违反明确的同区限制，不能因文本或兴趣相似而绕过。
  reset();
  card("p1", "甲", { intro: "" });
  card("p2", "乙", { intro: "" });
  const m2 = must(
    post("p1", {
      scene: "group",
      area: "east",
      choices: { kind: "自习", commitment: "长期" },
      matching: { version: 2, scenarioId: "study", strategy: "shared_intent", willingness: "interested", sameAreaOnly: true },
      freeform: { description: "每天早上七点图书馆占座" },
      payload: { peopleMax: 4 },
      randomOptIn: true,
    }),
  );
  must(
    post("p2", {
      scene: "group",
      side: "demand",
      area: "west",
      choices: { kind: "自习", commitment: "一次" },
      freeform: { description: "周末去东九楼刷题" },
      randomOptIn: true,
    }),
  );
  assert.match(refused(await service.randomPair("p1", m2.id, NOW, LEXICAL)), /没有合适的随机队友/);
});

test("状态流转：发布人可以标记已交接、重新开放；过期不能重开", () => {
  reset();
  card("p1", "甲");
  card("p2", "乙");
  const mine = must(post("p1"));
  const theirs = must(post("p2", { side: "demand" }));
  const applied = must(service.createInterest("p1", mine.id, theirs.id, NOW));
  must(service.decideInterest("p2", applied.id, "accepted", LATER));

  assert.match(refused(service.changeItemState("p2", mine.id, "handed_off", LATER)), /自己/);
  const handed = must(service.changeItemState("p1", mine.id, "handed_off", LATER));
  assert.equal(handed.state, "handed_off");
  assert.match(refused(service.changeItemState("p1", mine.id, "handed_off", LATER)), /已经是已交接/);
  assert.match(refused(service.changeItemState("p1", mine.id, "open", LATER)), /占满名额/);
  must(service.withdrawInterest("p1", applied.id, LATER));
  const reopened = must(service.changeItemState("p1", mine.id, "open", LATER));
  assert.equal(reopened.state, "open");
  assert.match(refused(service.changeItemState("p1", mine.id, "open", LATER)), /已经是进行中/);

  // 退出后对方条目恢复开放；先结束，再验证过期不可重开。
  must(service.changeItemState("p2", theirs.id, "handed_off", LATER));
  const late = new Date(NOW.getTime() + 7 * 3600_000);
  assert.match(refused(service.changeItemState("p2", theirs.id, "open", late)), /时间已过/);
});

test("过期：过期条目匹配全部被拦，也不能再拿去申请", async () => {
  reset();
  card("p1", "甲");
  card("p2", "乙");
  const stale = must(post("p1", { whenStart: iso(-6), whenEnd: iso(-1) }));
  const theirs = must(post("p2", { side: "demand" }));

  const view = must(await service.matchFor("p1", stale.id, NOW, LEXICAL));
  assert.equal(view.expired, true);
  assert.ok(view.results.length > 0);
  for (const row of view.results) assert.equal(row.blockedBy?.code, "H_EXPIRED_OWN");
  assert.match(refused(service.createInterest("p1", stale.id, theirs.id, NOW)), /已结束或过期/);
});

test("信箱：收到的和发出的分开，待确认排前面", () => {
  reset();
  card("p1", "甲");
  card("p2", "乙");
  card("p3", "丙");
  const mine = must(post("p1", { scene: "group", choices: { kind: "看电影" }, payload: { peopleMax: 4 } }));
  const theirs = must(post("p2", { scene: "group", side: "demand", choices: { kind: "看电影" } }));
  const third = must(post("p3", { scene: "group", side: "demand", choices: { kind: "看电影" } }));
  const fourth = must(
    post("p3", { scene: "group", side: "supply", choices: { kind: "看电影" }, payload: { peopleMax: 3 } }),
  );

  const outgoing = must(service.createInterest("p1", mine.id, theirs.id, NOW));
  const incoming = must(service.createInterest("p3", third.id, mine.id, LATER));
  const settled = must(service.createInterest("p3", fourth.id, theirs.id, LATER));

  const inbox1 = service.inboxFor("p1");
  assert.deepEqual(inbox1.outgoing.map((i) => i.id), [outgoing.id]);
  assert.deepEqual(inbox1.incoming.map((i) => i.id), [incoming.id]);
  assert.equal("contact" in inbox1.incoming[0].fromProfile, false, "待确认的申请不给联系方式");

  must(service.decideInterest("p2", outgoing.id, "accepted", LATER));
  const inbox2 = service.inboxFor("p1");
  assert.deepEqual(inbox2.outgoing.map((i) => i.id), [outgoing.id]);
  assert.equal("contact" in inbox2.outgoing[0].toProfile, true, "撮合成功后看得到");
  assert.deepEqual(
    service.inboxFor("p3").outgoing.map((i) => i.id),
    [settled.id, incoming.id],
    "同为待确认时，新的排前面",
  );
});
