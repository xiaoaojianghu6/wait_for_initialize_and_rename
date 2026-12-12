/**
 * 小队定向越野：每天给同一个小队一条固定路线。
 *
 * 纯函数：同样的（小队、日期、地点表）一定得到同一条路线，
 * 服务端不需要存路线，重算即可；同队的人看到的是同一条。
 */

export type CheckpointCandidate = {
  id: string;
  name: string;
  tier: number;
  x: number;
  y: number;
};

/** FNV-1a，够用且稳定 */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 每天三点，点与点之间至少隔 minGap 像素，避免路线挤成一团 */
export function pickCheckpoints<T extends CheckpointCandidate>(
  places: readonly T[],
  seed: string,
  count = 3,
  minGap = 140,
): T[] {
  const pool = places
    .filter((place) => place.tier <= 2 && Number.isFinite(place.x) && Number.isFinite(place.y))
    .map((place) => ({ place, order: hash(`${seed}:${place.id}`) }))
    .sort((a, b) => a.order - b.order)
    .map((item) => item.place);

  const picked: T[] = [];
  for (const place of pool) {
    if (picked.length >= count) break;
    const near = picked.some((chosen) => Math.hypot(chosen.x - place.x, chosen.y - place.y) < minGap);
    if (!near) picked.push(place);
  }
  // 地点太密凑不够时放宽间距再补
  for (const place of pool) {
    if (picked.length >= count) break;
    if (!picked.includes(place)) picked.push(place);
  }
  return picked;
}
