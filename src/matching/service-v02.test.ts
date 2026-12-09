import assert from "node:assert/strict";
import type { Result } from "./service";
import { after, test } from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
const dir = mkdtempSync(join(tmpdir(),"renhe-v02-service-"));
process.env.RENHE_DATA_DIR = dir;
const service = await import("./service");
const store = await import("./store");
const { LEXICAL } = await import("./semantic");
after(() => rmSync(dir,{ recursive: true,force: true }));
const NOW = new Date("2026-12-08T12:00:00+08:00");
const LATER = new Date("2026-12-08T13:00:00+08:00");
const iso = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString();
function must<T>(r: Result<T>): T { assert.ok(r.ok,!r.ok ? r.error : ""); return r.value; }
function reset() { store.replaceAll({ items: [],profiles: [],interests: [] }); }
function card(id: string) { return must(service.saveProfile({ id,name: id,contact: `wx-${id}` },NOW)); }
function post(owner: string,over: Record<string,unknown> = {}) {
  return must(service.createItem(owner,{
    scene: "group",side: "demand",whenStart: iso(2),whenEnd: iso(5),area: "east",
    choices: { kind: "看电影",commitment: "一次" },freeform: {},...over,
  },NOW));
}
function host(cap = 1) { card("host"); return post("host",{ side: "supply",payload: { peopleMax: cap } }); }
test("V0.2：反向邀请也不能突破组织者人数上限",() => {
  reset(); const h = host(); card("a"); card("b"); const a = post("a"),b = post("b");
  const ia = must(service.createInterest("host",h.id,a.id,NOW));
  const ib = must(service.createInterest("host",h.id,b.id,NOW));
  must(service.decideInterest("a",ia.id,"accepted",LATER));
  assert.equal(service.decideInterest("b",ib.id,"accepted",LATER).ok,false);
  assert.equal(store.acceptedCount(h.id),1);
});
test("V0.2：一个需求不能被两个供应方依次接受",() => {
  reset(); const h = host(); card("other"); card("a");
  const h2 = post("other",{ side: "supply",payload: { peopleMax: 2 } }),a = post("a");
  const x = must(service.createInterest("a",a.id,h.id,NOW)),y = must(service.createInterest("a",a.id,h2.id,NOW));
  must(service.decideInterest("host",x.id,"accepted",LATER));
  assert.equal(service.decideInterest("other",y.id,"accepted",LATER).ok,false);
  assert.equal(store.acceptedCount(a.id),1);
});
test("V0.2：确认时复查发起方过期和已交接状态",() => {
  for (const state of ["expired","handed_off"] as const) {
    reset(); const h = host(); card("a");
    const a = post("a",state === "expired" ? { whenStart: iso(-1),whenEnd: iso(.5) } : {});
    // 过期案例需要与组织者窗口有交集。
    if (state === "expired") {
      store.setItemState(h.id,"open");
      store.transaction(d => { const x = d.items.find(i => i.id === h.id)!; x.whenStart = iso(-1); });
    }
    const i = must(service.createInterest("a",a.id,h.id,NOW));
    if (state === "handed_off") must(service.changeItemState("a",a.id,"handed_off",LATER));
    assert.equal(service.decideInterest("host",i.id,"accepted",LATER).ok,false);
    assert.equal(store.acceptedCount(h.id),0);
  }
});
test("V0.2：同一人换条目不能重复报名同一机会，取消后可以重新申请",() => {
  reset(); const h = host(2); card("a");
  const a = post("a"),a2 = post("a");
  const first = must(service.createInterest("a",a.id,h.id,NOW));
  assert.equal(service.createInterest("a",a2.id,h.id,NOW).ok,false);
  const cancelled = must(service.withdrawInterest("a",first.id,LATER));
  assert.equal(cancelled.state,"cancelled"); assert.equal(store.acceptedCount(h.id),0);
  const second = must(service.createInterest("a",a2.id,h.id,LATER));
  must(service.decideInterest("host",second.id,"accepted",LATER));
  assert.equal(service.createInterest("a",a.id,h.id,LATER).ok,false);
});
test("V0.2：退出释放名额和个人条目，撤销联系方式，重复退出不再次释放",() => {
  reset(); const h = host(); card("a"); card("stranger"); const a = post("a");
  const pending = must(service.createInterest("a",a.id,h.id,NOW));
  assert.equal(service.withdrawInterest("host",pending.id,NOW).ok,false,"接收方应拒绝，不能代替对方取消");
  assert.equal(service.withdrawInterest("stranger",pending.id,NOW).ok,false);
  const accepted = must(service.decideInterest("host",pending.id,"accepted",LATER));
  assert.equal(accepted.relationship,"participation");
  assert.equal("contact" in accepted.fromProfile,true);
  assert.equal(store.getItem(h.id)!.state,"matched");
  const left = must(service.withdrawInterest("a",accepted.id,LATER));
  assert.equal(left.state,"left"); assert.equal("contact" in left.toProfile,false);
  assert.equal(store.getItem(h.id)!.state,"open"); assert.equal(store.getItem(a.id)!.state,"open");
  assert.equal(store.acceptedCount(h.id),0);
  assert.equal(service.withdrawInterest("a",accepted.id,LATER).ok,false);
  must(service.createInterest("a",a.id,h.id,LATER));
});
test("V0.2：取消活动原子结束关联申请/成员，对方释放，取消不可重开",() => {
  reset(); const h = host(2); card("a"); card("b"); const a = post("a"),b = post("b");
  const ia = must(service.createInterest("a",a.id,h.id,NOW)),ib = must(service.createInterest("b",b.id,h.id,NOW));
  must(service.decideInterest("host",ia.id,"accepted",LATER));
  must(service.changeItemState("host",h.id,"cancelled",LATER));
  assert.equal(store.getInterest(ia.id)!.state,"cancelled"); assert.equal(store.getInterest(ib.id)!.state,"cancelled");
  assert.equal(store.getItem(a.id)!.state,"open"); assert.equal(store.acceptedCount(h.id),0);
  assert.equal(service.changeItemState("host",h.id,"open",LATER).ok,false);
  assert.equal(service.decideInterest("host",ib.id,"accepted",LATER).ok,false);
});
test("V0.2：满员不得靠重新开放绕过，退出后自然重新开放",() => {
  reset(); const h = host(); card("a"); const a = post("a");
  const i = must(service.createInterest("a",a.id,h.id,NOW));
  must(service.decideInterest("host",i.id,"accepted",LATER));
  assert.equal(service.changeItemState("host",h.id,"open",LATER).ok,false);
  must(service.withdrawInterest("a",i.id,LATER)); assert.equal(store.getItem(h.id)!.state,"open");
});
test("V0.2：资源按数量占用和释放，而不是按申请条数",() => {
  reset(); for (const id of ["owner","a","b"]) card(id);
  const base = { scene: "pair" as const,whenStart: iso(2),whenEnd: iso(5),area: "east" as const,
    choices: { kind: "借东西" },freeform: {},matching: { version: 2 as const,scenarioId: "borrow",strategy: "supply_demand" as const,
      willingness: "interested" as const,resourceId: "羽毛球拍" } };
  const supply = must(service.createItem("owner",{ ...base,side: "supply",matching: { ...base.matching,quantity: 3 } },NOW));
  const a = must(service.createItem("a",{ ...base,side: "demand",matching: { ...base.matching,quantity: 2 } },NOW));
  const b = must(service.createItem("b",{ ...base,side: "demand",matching: { ...base.matching,quantity: 2 } },NOW));
  const i = must(service.createInterest("a",a.id,supply.id,NOW));
  const accepted = must(service.decideInterest("owner",i.id,"accepted",LATER));
  assert.equal(accepted.relationship,"exchange"); assert.equal(accepted.quantity,2);
  assert.equal(store.getItem(supply.id)!.state,"open");
  assert.equal(service.createInterest("b",b.id,supply.id,LATER).ok,false);
  must(service.withdrawInterest("a",i.id,LATER));
  must(service.createInterest("b",b.id,supply.id,LATER));
});
test("V0.2：快捷推荐不自配，且只创建pending不占位或解锁联系方式",async () => {
  reset(); const h = host(1); card("a");
  store.transaction(d => { d.items.find(i => i.id === h.id)!.randomOptIn = true; });
  const own = post("host",{ randomOptIn: true });
  const self = await service.randomPair("host",h.id,NOW,LEXICAL);
  assert.equal(self.ok,false);
  const a = post("a",{ randomOptIn: true });
  const results = await Promise.all([service.randomPair("a",a.id,NOW,LEXICAL),service.randomPair("a",a.id,NOW,LEXICAL)]);
  assert.equal(results.filter(r => r.ok).length,1);
  const pending = must(results.find(r => r.ok)!);
  assert.equal(pending.state,"pending"); assert.equal(pending.toItem.id,h.id);
  assert.equal("contact" in pending.toProfile,false); assert.equal(store.acceptedCount(h.id),0);
  assert.equal(store.getItem(own.id)!.state,"open");
  must(service.decideInterest("host",pending.id,"accepted",LATER));
  assert.equal(store.acceptedCount(h.id),1);
});
test("V0.2：真正多进程竞争最后一个名额，只能接受一个",async () => {
  reset(); const h = host(); const ids: string[] = [];
  for (const who of ["a","b","c","d"]) {
    card(who); const a = post(who); ids.push(must(service.createInterest(who,a.id,h.id,NOW)).id);
  }
  const moduleUrl = pathToFileURL(join(process.cwd(),"src/matching/service.ts")).href;
  const run = (id: string) => new Promise<boolean>((resolve,reject) => {
    const code = `const s = await import(${JSON.stringify(moduleUrl)}); const r = s.decideInterest("host",${JSON.stringify(id)},"accepted",new Date(${JSON.stringify(LATER.toISOString())})); process.stdout.write(JSON.stringify({ok:r.ok}));`;
    const child = spawn(process.execPath,["--import","tsx","--input-type=module","-e",code],
      { cwd: process.cwd(),env: { ...process.env,RENHE_DATA_DIR: dir },windowsHide: true });
    let out = "",err = "";
    child.stdout.on("data",v => out += v); child.stderr.on("data",v => err += v);
    child.on("error",reject); child.on("close",exit => {
      if (exit !== 0) reject(new Error(err || `child exit ${exit}`));
      else { try { resolve(JSON.parse(out).ok); } catch { reject(new Error(out + err)); } }
    });
  });
  const results = await Promise.all(ids.map(run));
  assert.equal(results.filter(Boolean).length,1);
  assert.equal(store.acceptedCount(h.id),1);
  assert.equal(store.listInterests().filter(i => i.state === "accepted").length,1);
  assert.equal(store.getItem(h.id)!.state,"matched");
});
test("V0.2：旧三JSON可读，首次修改原子迁移且保留旧文件",() => {
  reset(); card("legacy");
  const data = store.readSnapshot();
  unlinkSync(join(dir,"renhe.json"));
  for (const key of ["items","profiles","interests"] as const) writeFileSync(join(dir,`${key}.json`),JSON.stringify(data[key]));
  assert.equal(store.getProfile("legacy")!.name,"legacy");
  must(service.saveProfile({ id: "legacy",name: "updated" },NOW));
  assert.ok(existsSync(join(dir,"renhe.json")));
  assert.equal(store.getProfile("legacy")!.name,"updated");
  assert.equal(JSON.parse(readFileSync(join(dir,"profiles.json"),"utf8"))[0].name,"legacy");
});
test("V0.2：损坏快照不得回退为空并覆盖，失败事务不产生部分写入",() => {
  reset(); card("safe");
  const file = join(dir,"renhe.json"),original = readFileSync(file,"utf8");
  assert.throws(() => store.transaction(d => { d.profiles = []; throw new Error("abort"); }),/abort/);
  assert.equal(readFileSync(file,"utf8"),original);
  writeFileSync(file,"{broken");
  assert.equal(service.saveProfile({ id: "new",name: "new",contact: "wx" },NOW).ok,false);
  assert.equal(readFileSync(file,"utf8"),"{broken");
  writeFileSync(file,original);
});
test("V0.2：服务严格拒绝非法方向与继承场景键",() => {
  reset(); card("x");
  const common = { whenStart: iso(2),whenEnd: iso(3),choices: { kind: "失物招领" } };
  assert.equal(service.createItem("x",{ ...common,scene: "pair",side: "bogus" as never },NOW).ok,false);
  assert.equal(service.createItem("x",{ ...common,scene: "toString" as never,side: "supply" },NOW).ok,false);
});
test("V0.2：坏候选被隔离，不影响正常候选；坏关联记录计数而不删除",async () => {
  reset(); const h = host(3); card("a"); card("bad");
  const a = post("a"),bad = post("bad");
  const normal = must(service.createInterest("a",a.id,h.id,NOW));
  const broken = must(service.createInterest("bad",bad.id,h.id,NOW));
  store.transaction(d => {
    d.items.find(i => i.id === bad.id)!.matching = { version: 99 } as never;
    delete d.interests.find(i => i.id === broken.id)!.relationship;
  });
  const view = must(await service.matchFor("host",h.id,NOW,LEXICAL));
  assert.ok(view.results.some(r => r.candidate.id === a.id));
  const rejected = view.results.find(r => r.candidate.id === bad.id)!;
  assert.equal(rejected.verdict,"blocked"); assert.equal(rejected.quantityLeft,null);
  store.transaction(d => { d.items.find(i => i.id === h.id)!.matching = { version: 99 } as never; });
  const inbox = service.inboxFor("bad");
  assert.equal(inbox.unavailableCount,1); assert.equal(inbox.outgoing.length,0);
  assert.equal(store.listInterests().length,2);
  assert.equal(store.getInterest(normal.id)!.state,"pending");
});
