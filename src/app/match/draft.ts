import type { MatchingSpec } from "@/matching/strategy-types";
import { isSceneKey, type SceneKey } from "@/matching/item";
import { templateFor } from "@/matching/scenes/templates";
import { isArea, type AreaKey } from "@/matching/zones";

export type PublishStep = "kind" | "when" | "where" | "text";
export type PublishDraft = {
  version: 1; viewer: string; sceneKey: SceneKey; savedAt: string;
  step: PublishStep; side: "supply" | "demand"; choices: Record<string,string>;
  freeform: Record<string,string>; preset: string | null; whenStart: string; whenEnd: string;
  area: AreaKey | null; place: {id:number;name:string} | null; placeQuery: string;
  peopleMax: string; randomOptIn: boolean; matching: Partial<MatchingSpec>;
};
export type DraftStorage = Pick<Storage,"getItem"|"setItem"|"removeItem">;
type Pointer = { sceneKey: SceneKey; scenarioId: string };
const PREFIX="renhe-publish-draft:v1";
const token=(value:string)=>encodeURIComponent(value);
const pointerKey=(viewer:string,scene?:string)=>`${PREFIX}:last:${token(viewer)}${scene ? ":"+token(scene) : ""}`;
export const draftKey=(viewer:string,scene:string,scenarioId="unselected")=>
  `${PREFIX}:data:${token(viewer)}:${token(scene)}:${token(scenarioId)}`;
export function draftScenario(draft:Pick<PublishDraft,"sceneKey"|"choices">):string {
  return templateFor(draft.sceneKey,draft.choices.kind ?? "")?.id ?? "unselected";
}
const record=(raw:unknown):raw is Record<string,unknown>=>Boolean(raw)&&typeof raw==="object"&&!Array.isArray(raw);
const texts=(raw:unknown,max=1000)=>record(raw)&&Object.values(raw).every(v=>typeof v==="string"&&v.length<=max);
const strings=(raw:unknown,max=20)=>raw==null||(Array.isArray(raw)&&raw.length<=max&&raw.every(v=>typeof v==="string"&&v.length<=500));
const finite=(v:unknown)=>typeof v==="number"&&Number.isFinite(v);
const level=(v:unknown)=>v===1||v===2||v===3;
function validMatching(raw:unknown):raw is Partial<MatchingSpec> {
  if(!record(raw))return false;
  for(const key of ["domainIds","directionIds","interestIds","willingRoleIds","preferences","requiredPreferences"])
    if(!strings(raw[key]))return false;
  for(const key of ["topic","goal","stage","organizationName","dailyActivities","department","resourceId"])
    if(raw[key]!=null&&(typeof raw[key]!=="string"||(raw[key] as string).length>1000))return false;
  for(const key of ["hoursPerWeek","minHoursPerWeek","quantity","resourceCapacity","participants","durationMinutes"])
    if(raw[key]!=null&&!finite(raw[key]))return false;
  for(const key of ["level","requiredLevel"])if(raw[key]!=null&&!level(raw[key]))return false;
  if(raw.version!=null&&raw.version!==2)return false;
  if(raw.strategy!=null&&!["supply_demand","shared_intent","organization_role_fit"].includes(raw.strategy as string))return false;
  if(raw.willingness!=null&&!["interested","maybe","not_interested"].includes(raw.willingness as string))return false;
  if(raw.timeRule!=null&&!["cover","overlap"].includes(raw.timeRule as string))return false;
  if(raw.levelRule!=null&&!["any","at_least","similar"].includes(raw.levelRule as string))return false;
  const fits=["interest_fit","role_fit","capability_complementarity"];
  if(raw.fitMode!=null&&!fits.includes(raw.fitMode as string))return false;
  if(raw.additionalFitModes!=null&&(!Array.isArray(raw.additionalFitModes)||raw.additionalFitModes.length>3||
    raw.additionalFitModes.some(v=>typeof v!=="string"||!fits.includes(v))))return false;
  if(raw.sameAreaOnly!=null&&typeof raw.sameAreaOnly!=="boolean")return false;
  if(raw.acceptableAreas!=null&&(!Array.isArray(raw.acceptableAreas)||raw.acceptableAreas.some(v=>!isArea(v))))return false;
  if(raw.skills!=null&&(!Array.isArray(raw.skills)||raw.skills.length>20||raw.skills.some(v=>!record(v)||typeof v.id!=="string"||!level(v.level))))return false;
  if(raw.roles!=null&&(!Array.isArray(raw.roles)||raw.roles.length>6||raw.roles.some(v=>!record(v)||
    typeof v.id!=="string"||!finite(v.count)||(v.duties!=null&&typeof v.duties!=="string")||
    !Array.isArray(v.requiredSkills)||v.requiredSkills.length>20||v.requiredSkills.some(s=>!record(s)||typeof s.id!=="string"||!level(s.minLevel))||
    !strings(v.optionalSkills))))return false;
  if(raw.evidence!=null&&(!Array.isArray(raw.evidence)||raw.evidence.length>6||raw.evidence.some(v=>!record(v)||
    !["self","learning","course","project","portfolio","task"].includes(v.kind as string)||
    typeof v.description!=="string"||v.description.length>1000||(v.url!=null&&typeof v.url!=="string"))))return false;
  return true;
}
function parseDraft(raw:string|null,viewer:string,scene:string,scenarioId:string):PublishDraft|null {
  if(!raw||raw.length>100000)return null;
  try {
    const d:unknown=JSON.parse(raw);
    if(!record(d)||d.version!==1||d.viewer!==viewer||d.sceneKey!==scene||!isSceneKey(d.sceneKey)||
      typeof d.savedAt!=="string"||!Number.isFinite(new Date(d.savedAt).getTime())||
      !["kind","when","where","text"].includes(d.step as string)||!["supply","demand"].includes(d.side as string)||
      !texts(d.choices,100)||!texts(d.freeform)||!(d.preset===null||typeof d.preset==="string")||
      typeof d.whenStart!=="string"||typeof d.whenEnd!=="string"||
      [d.whenStart,d.whenEnd].some(v=>v!==""&&!Number.isFinite(new Date(v as string).getTime()))||
      !(d.area===null||isArea(d.area))||typeof d.peopleMax!=="string"||d.peopleMax.length>10||
      typeof d.placeQuery!=="string"||d.placeQuery.length>200||typeof d.randomOptIn!=="boolean"||
      !validMatching(d.matching))return null;
    if(d.place!==null&&(!record(d.place)||!finite(d.place.id)||typeof d.place.name!=="string"||d.place.name.length>200))return null;
    const draft=d as unknown as PublishDraft;
    const template=templateFor(draft.sceneKey,draft.choices.kind ?? "");
    if((draft.choices.kind&&!template)||draftScenario(draft)!==scenarioId)return null;
    if(template&&((draft.matching.scenarioId!=null&&draft.matching.scenarioId!==template.id)||
      (draft.matching.strategy!=null&&draft.matching.strategy!==template.strategy)))return null;
    return draft;
  }catch{return null;}
}
export function readPublishDraft(storage:DraftStorage|null,viewer:string,scene:SceneKey,scenarioId="unselected"):PublishDraft|null {
  try{return storage?parseDraft(storage.getItem(draftKey(viewer,scene,scenarioId)),viewer,scene,scenarioId):null;}
  catch{return null;}
}
export function latestPublishDraft(storage:DraftStorage|null,viewer:string,scene?:SceneKey):PublishDraft|null {
  try {
    const raw=storage?.getItem(pointerKey(viewer,scene));
    if(!raw)return null;
    const pointer:unknown=JSON.parse(raw);
    if(!record(pointer)||!isSceneKey(pointer.sceneKey)||typeof pointer.scenarioId!=="string"||
      (scene&&pointer.sceneKey!==scene))return null;
    return readPublishDraft(storage,viewer,pointer.sceneKey,pointer.scenarioId);
  }catch{return null;}
}
export function savePublishDraft(storage:DraftStorage|null,draft:PublishDraft):boolean {
  if(!storage)return false;
  try {
    const scenarioId=draftScenario(draft);
    const value=JSON.stringify(draft);
    if(!parseDraft(value,draft.viewer,draft.sceneKey,scenarioId))return false;
    storage.setItem(draftKey(draft.viewer,draft.sceneKey,scenarioId),value);
    const pointer:Pointer={sceneKey:draft.sceneKey,scenarioId};
    storage.setItem(pointerKey(draft.viewer,draft.sceneKey),JSON.stringify(pointer));
    storage.setItem(pointerKey(draft.viewer),JSON.stringify(pointer));
    return true;
  }catch{return false;}
}
export function clearPublishDraft(storage:DraftStorage|null,viewer:string,scene:SceneKey,scenarioId="unselected"):void {
  if(!storage)return;
  try {
    storage.removeItem(draftKey(viewer,scene,scenarioId));
    for(const key of [pointerKey(viewer),pointerKey(viewer,scene)]){
      const raw=storage.getItem(key);
      if(!raw)continue;
      try {const pointer=JSON.parse(raw) as Pointer;if(pointer.sceneKey===scene&&pointer.scenarioId===scenarioId)storage.removeItem(key);}
      catch { /* 不清理不属于本次发布的其它记录。 */ }
    }
  }catch { /* 存储禁用不影响已成功的正式发布。 */ }
}
