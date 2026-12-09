import assert from "node:assert/strict";
import {test} from "node:test";
import {clearPublishDraft,draftKey,latestPublishDraft,readPublishDraft,savePublishDraft,type DraftStorage,type PublishDraft} from "./draft";
class MemoryStorage implements DraftStorage {
  data=new Map<string,string>();
  getItem(key:string){return this.data.get(key)??null;}
  setItem(key:string,value:string){this.data.set(key,value);}
  removeItem(key:string){this.data.delete(key);}
}
function draft(viewer="alice",kind="羽毛球",sceneKey:PublishDraft["sceneKey"]="group"):PublishDraft {
  return {version:1,viewer,sceneKey,savedAt:"2026-12-09T09:00:00+08:00",step:"text",side:"supply",
    choices:{kind},freeform:{description:"保留这段尚未发布的说明"},preset:"custom",
    whenStart:"2026-12-12T14:00",whenEnd:"2026-12-12T16:00",area:"east",place:null,placeQuery:"",
    peopleMax:"4",randomOptIn:false,matching:{version:2,willingness:"interested",timeRule:"cover",durationMinutes:60}};
}
test("草稿刷新恢复全部四步状态与尚未完成的结构化资料",()=>{
  const storage=new MemoryStorage(),d=draft();
  d.matching.roles=[{id:"role:designer",count:1,requiredSkills:[],optionalSkills:[]}];
  d.matching.evidence=[{kind:"project",description:""}]; // 草稿可以保留未填完的证据，不冒充正式发布。
  assert.equal(savePublishDraft(storage,d),true);
  assert.deepEqual(latestPublishDraft(storage,"alice"),d);
  assert.equal(latestPublishDraft(storage,"alice")!.matching.timeRule,"cover");
});
test("草稿按发布者隔离，不会把前一个人的说明恢复到新身份",()=>{
  const storage=new MemoryStorage();
  savePublishDraft(storage,draft("alice"));
  assert.equal(latestPublishDraft(storage,"bob"),null);
  savePublishDraft(storage,{...draft("bob"),freeform:{description:"Bob自己的说明"}});
  assert.equal(latestPublishDraft(storage,"alice")!.freeform.description,"保留这段尚未发布的说明");
  assert.equal(latestPublishDraft(storage,"bob")!.freeform.description,"Bob自己的说明");
});
test("同一发布者的顶层场景与具体活动类型各自保留，不串草稿",()=>{
  const storage=new MemoryStorage(),badminton=draft(),movie=draft("alice","看电影"),borrow=draft("alice","借东西","pair");
  for(const d of [badminton,movie,borrow])assert.equal(savePublishDraft(storage,d),true);
  assert.deepEqual(readPublishDraft(storage,"alice","group","badminton"),badminton);
  assert.deepEqual(readPublishDraft(storage,"alice","group","movie"),movie);
  assert.deepEqual(latestPublishDraft(storage,"alice","group"),movie);
  assert.deepEqual(latestPublishDraft(storage,"alice"),borrow);
});
test("发布成功只清除对应草稿，保留其他发布者、场景、类型及正式条目",()=>{
  const storage=new MemoryStorage();
  storage.setItem("formal-items",JSON.stringify([{id:"published"}]));
  for(const d of [draft(),draft("alice","看电影"),draft("bob")])savePublishDraft(storage,d);
  clearPublishDraft(storage,"alice","group","badminton");
  assert.equal(readPublishDraft(storage,"alice","group","badminton"),null);
  assert.ok(readPublishDraft(storage,"alice","group","movie"));
  assert.ok(latestPublishDraft(storage,"bob"));
  assert.equal(storage.getItem("formal-items"),'[{"id":"published"}]');
});
test("当前已发布草稿清除后不再恢复，较新其它场景指针不被删除",()=>{
  const storage=new MemoryStorage();
  savePublishDraft(storage,draft());
  clearPublishDraft(storage,"alice","group","badminton");
  assert.equal(latestPublishDraft(storage,"alice"),null);
  savePublishDraft(storage,draft());savePublishDraft(storage,draft("alice","借东西","pair"));
  clearPublishDraft(storage,"alice","group","badminton");
  assert.equal(latestPublishDraft(storage,"alice")!.sceneKey,"pair");
});
test("版本错误、跨身份和损坏 JSON 不恢复且不改变原始内容",()=>{
  const storage=new MemoryStorage();
  for(const raw of ["{broken",JSON.stringify({...draft(),version:9}),JSON.stringify({...draft(),viewer:"bob"})]){
    storage.setItem(draftKey("alice","group","badminton"),raw);
    assert.equal(readPublishDraft(storage,"alice","group","badminton"),null);
    assert.equal(storage.getItem(draftKey("alice","group","badminton")),raw);
  }
});
test("畸形嵌套资料和无效日期不恢复到表单，避免刷新后渲染崩溃",()=>{
  const storage=new MemoryStorage();
  for(const d of [{...draft(),matching:{roles:"wrong"}},{...draft(),whenStart:"broken"},
    {...draft(),matching:{skills:[{id:"skill:ros2",level:99}]}},
    {...draft(),matching:{scenarioId:"movie",strategy:"shared_intent"}}]){
    storage.setItem(draftKey("alice","group","badminton"),JSON.stringify(d));
    assert.equal(readPublishDraft(storage,"alice","group","badminton"),null);
  }
});
test("localStorage不可用或容量已满时读写安全失败，不抛异常妨碍发布",()=>{
  const blocked:DraftStorage={getItem(){throw new Error("denied");},setItem(){throw new Error("quota");},removeItem(){throw new Error("denied");}};
  assert.equal(latestPublishDraft(blocked,"alice"),null);
  assert.equal(savePublishDraft(blocked,draft()),false);
  assert.doesNotThrow(()=>clearPublishDraft(blocked,"alice","group","badminton"));
  assert.equal(savePublishDraft(null,draft()),false);
});
