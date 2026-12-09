import { addArea,addTime } from "./common";
import { initial,reason,stop,type PairContext } from "./types";

function bucket(value?:string):[number,number] | null {
  if (!value) return null;
  const range = value.match(/^(\d+)-(\d+)人$/);
  if (range) return [Number(range[1]),Number(range[2])];
  if (value === "10人以上") return [11,Infinity];
  return null;
}
export function supplyDemand(c:PairContext) {
  const e = initial("supply_demand");
  e.textWeight = 5;
  const offer = c.base.item.side === "supply" ? c.base : c.cand;
  const need = c.base.item.side === "demand" ? c.base : c.cand;
  const os = c.base.item.side === "supply" ? c.a : c.b;
  const ns = c.base.item.side === "demand" ? c.a : c.b;
  if (os.resourceId && ns.resourceId && os.resourceId !== ns.resourceId) {
    e.block = stop("H_RESOURCE","资源不同","提供与需要的具体资源类别不同"); return e;
  }
  if (ns.resourceId && !os.resourceId) {
    e.block = stop("H_RESOURCE_UNKNOWN","供给资源不明确","需求已指定资源，供给方须补充具体资源类别"); return e;
  }
  if (!os.resourceId || !ns.resourceId) e.optionalMismatches.push("资源具体规格尚需双方核对");
  const remaining = (os.quantity ?? 1) - (offer.reservedQuantity ?? offer.acceptedCount);
  const quantity = ns.quantity ?? 1;
  if (quantity > remaining) {
    e.block = stop("H_QUANTITY","数量不足",`需求 ${quantity}，当前仅可提供 ${Math.max(0,remaining)}`); return e;
  }
  if (offer.item.scene === "venue") {
    const capacity = os.resourceCapacity != null ? [os.resourceCapacity,os.resourceCapacity] : bucket(offer.item.choices.capacity);
    const people = ns.participants != null ? [ns.participants,ns.participants] : bucket(need.item.choices.capacity);
    if (people && !capacity) {
      e.block = stop("H_CAPACITY_UNKNOWN","容量未知","需求已声明人数，供给方需补充容量"); return e;
    }
    if (capacity && people) {
      if (capacity[1] < people[0]) { e.block = stop("H_CAPACITY","容量不足","场地容量无法满足需要容纳的人数"); return e; }
      if (capacity[0] < people[1]) e.optionalMismatches.push("旧容量档位不够精确，请确认实际可容纳人数");
      else e.reasons.push(reason("R_CAPACITY","容量足够",0,`已声明的场地容量可满足需求人数`));
    } else e.optionalMismatches.push("场地容量或需求人数尚未填写");
  }
  e.reasons.push(reason("R_RESOURCE","供需类别一致",30,`双方均选择“${offer.item.choices.kind}”${os.resourceId && ns.resourceId ? `，资源类别为 ${os.resourceId}` : "；具体规格待确认"}`));
  e.reasons.push(reason("R_QUANTITY","可用数量",remaining === quantity ? 25 : 20,`需要 ${quantity}，剩余可供 ${remaining}`));
  addTime(e,c,20); addArea(e,c,20,-10);
  return e;
}
