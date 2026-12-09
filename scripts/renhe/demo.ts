/**
 * `pnpm renhe:demo`：不联网、不需要任何 key，在临时目录里把人和层的闭环走一遍。
 *
 * 发条目 → 匹配逐条讲理由 → 申请对接 → 对方确认 → 才看到联系方式；
 * 再演示随机组队、人数上限、过期条目。走的是和接口同一套 service，所以演示即真实规则。
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildSeed } from "../../seed/seed";
import { STATE_LABEL, type Item } from "../../src/matching/item";
import { loadPlaces } from "../../src/map/places/search";
import type { Profile, PublicProfile } from "../../src/matching/profile";
import { LEXICAL } from "../../src/matching/semantic";
import type { Result } from "../../src/matching/service";
import { hasContact, type InterestView, type MatchRow } from "../../src/matching/views";

const dir = mkdtempSync(join(tmpdir(), "renhe-demo-"));
process.env.RENHE_DATA_DIR = dir;
// store 在模块初始化时读取目录，必须先设置环境变量再动态导入。
const store = await import("../../src/matching/store");
const { createInterest, decideInterest, inboxFor, matchFor, randomPair } =
  await import("../../src/matching/service");

const now = new Date();
let placeIdOf: (name: string) => number | null = () => null;
try {
  const byName = new Map(loadPlaces().map((p) => [p.name, p.id]));
  placeIdOf = (name) => byName.get(name) ?? null;
} catch {
  // 没有 campus/places.json 也能跑，只是步行时间展示不出来
}
store.replaceAll(buildSeed(now, { placeIdOf }));

const say = (text = "") => console.log(text);
const title = (text: string) => say(`\n== ${text} ==`);
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const clock = new Intl.DateTimeFormat("zh-CN", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const window = (item: Item) =>
  `${clock.format(new Date(item.whenStart))} 到 ${clock.format(new Date(item.whenEnd))}`;

function must<T>(result: Result<T>, what: string): T {
  if (!result.ok) {
    say(`失败：${what} —— ${result.error}`);
    process.exitCode = 1;
    throw new Error(`${what}: ${result.error}`);
  }
  return result.value;
}

/** 申请必须被拒：返回拒绝原因，被接受就说明规则漏了 */
function mustReject<T>(result: Result<T>, what: string): string {
  if (result.ok) {
    say(`失败：${what} 本该被拒却通过了`);
    process.exitCode = 1;
    throw new Error(`${what} 本该被拒`);
  }
  return result.error;
}

const contactOf = (p: Profile | PublicProfile) => (hasContact(p) && p.contact ? p.contact : "（看不到）");

function showInterest(label: string, view: InterestView) {
  const from = store.getProfile(view.fromProfile.id)!;
  const to = store.getProfile(view.toProfile.id)!;
  say(
    `${label}：${from.name}「${view.fromItem.choices.kind}」→ ${to.name}「${view.toItem.choices.kind}」` +
      `，${view.state}${view.via === "random" ? "（快捷推荐）" : ""}`,
  );
  say(`    ${from.name} 的联系方式：${contactOf(view.fromProfile)}；${to.name} 的联系方式：${contactOf(view.toProfile)}`);
}

function showRow(row: MatchRow) {
  const who = `${row.candidate.choices.kind}（${row.profile.name}，${window(row.candidate)}）`;
  if (row.verdict === "blocked") {
    say(`- ${who}：被拦，${row.blockedBy!.label}——${row.blockedBy!.detail}`);
    return;
  }
  say(`- ${who}：${row.score} 分`);
  for (const reason of row.reasons) {
    say(`    ${signed(reason.delta).padStart(3)} ${reason.label}：${reason.detail}`);
  }
  say(`    对方写的：${Object.values(row.candidate.freeform).join(" ")}`);
  say(`    对方联系方式：${contactOf(row.profile)}`);
}

try {
  title("1. 小满看自己「丢雨伞」的匹配结果");
  const lost = must(await matchFor("p-xiaoman", "it-umbrella-lost", now, LEXICAL), "匹配");
  say(`语义通道：${lost.semanticLabel}`);
  for (const row of lost.results) showRow(row);

  title("2. 小满向捡到伞的默默申请对接");
  const applied = must(
    createInterest("p-xiaoman", "it-umbrella-lost", "it-umbrella-found", now),
    "申请",
  );
  showInterest("申请后", applied);
  // 申请人是小满本人，看得到自己的联系方式；对方默默的要等同意后才看得到
  if (hasContact(applied.toProfile)) {
    throw new Error("申请阶段不该看到对方的联系方式");
  }

  title("3. 默默在信箱里看到申请并同意");
  const inbox = inboxFor("p-momo");
  say(`待确认 ${inbox.incoming.filter((i) => i.state === "pending").length} 条`);
  const accepted = must(decideInterest("p-momo", applied.id, "accepted", now), "同意");
  showInterest("同意后", accepted);
  if (!hasContact(accepted.fromProfile) || !hasContact(accepted.toProfile)) {
    throw new Error("撮合成功后应该互相看到联系方式");
  }
  say(
    `两个地点之间步行：${accepted.walkMinutes == null ? "（没算出来）" : `${accepted.walkMinutes} 分钟`}`,
  );

  title("4. 快捷推荐：小满发起「看电影」，推荐后仍由对方确认");
  const movie = must(await matchFor("p-xiaoman", "it-movie-host", now, LEXICAL), "匹配");
  say(`「看电影」还剩 ${movie.slotsLeft} 个名额`);
  const acceptedBeforeRecommendation = store.acceptedCount("it-movie-host");
  const paired = must(await randomPair("p-xiaoman", "it-movie-host", now, LEXICAL), "快捷推荐");
  showInterest("推荐申请", paired);
  // 小满与默默可能已经通过雨伞对接获准看联系方式；此处验证没有自动接受或占位。
  if (paired.state !== "pending" || store.acceptedCount("it-movie-host") !== acceptedBeforeRecommendation) {
    throw new Error("快捷推荐必须等待对方确认，不得自动接受或占用名额");
  }
  const movieAccepted = must(decideInterest(paired.toProfile.id, paired.id, "accepted", now), "电影参与者确认");
  showInterest("对方确认后", movieAccepted);
  const host = store.getItem("it-movie-host")!;
  say(`「看电影」状态：${STATE_LABEL[host.state]}，已用 ${store.acceptedCount(host.id)} 个名额`);

  title("5. 人数上限：阿火的「羽毛球」2 人上限，老周已占 1 个");
  const ahuo = must(await matchFor("p-ahuo", "it-badminton-host", now, LEXICAL), "匹配");
  say(`还剩 ${ahuo.slotsLeft} 个名额`);
  say(
    `小妍拿场地转让的条目来申请：${mustReject(
      createInterest("p-yan", "it-court-want-yan", "it-badminton-host", now),
      "跨场景申请",
    )}`,
  );
  const yanApply = must(
    createInterest("p-yan", "it-badminton-join-yan", "it-badminton-host", now),
    "小妍申请",
  );
  say("小妍申请成功，等阿火确认；阿火确认前看不到联系方式");
  must(decideInterest("p-ahuo", yanApply.id, "accepted", now), "阿火同意");
  say(`阿火同意后「羽毛球」状态：${STATE_LABEL[store.getItem("it-badminton-host")!.state]}`);
  const tang = must(await matchFor("p-tang", "it-badminton-join-tang", now, LEXICAL), "匹配");
  const full = tang.results.find((r) => r.candidate.id === "it-badminton-host")!;
  say(`糖糖再看阿火那条：${full.verdict === "blocked" ? `被拦，${full.blockedBy!.detail}` : "还能配"}`);
  say(
    `糖糖申请：${mustReject(
      createInterest("p-tang", "it-badminton-join-tang", "it-badminton-host", now),
      "满员后申请",
    )}`,
  );

  title("6. 过期条目不再参与匹配");
  const expired = must(await matchFor("p-tang", "it-milk-tea-expired", now, LEXICAL), "匹配");
  say(`糖糖那条过期条目的匹配结果：全部被拦，共 ${expired.results.length} 条`);
  if (!expired.expired || expired.results.some((r) => r.verdict !== "blocked")) {
    throw new Error("过期条目不该有能配上的候选");
  }

  title("走通了");
  say("发条目 → 匹配讲理由 → 申请 → 对方确认 → 看到联系方式，全程无网络、无 API key。");
} catch (error) {
  say(`演示中断：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
