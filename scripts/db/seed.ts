/**
 * 只灌种子：pnpm db:seed
 *
 * 地点从 public/game/data/places.json 动态读取，演示内容按地点名称对上号；
 * 找不到名称的故事和信件直接跳过。
 */

import { runSeed } from "./lib/run";

runSeed();
