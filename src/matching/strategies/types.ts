import type { Candidate, Block, Reason } from "../engine";
import type { EffectiveSpec } from "../spec";
import type { FitMode, StrategyKey } from "../strategy-types";
export type PairContext = {
  base: Candidate; cand: Candidate; a: EffectiveSpec; b: EffectiveSpec;
  overlap: number; now: Date;
};
export type Evaluation = {
  block: Block | null; strategy: StrategyKey; fitMode?: FitMode;
  reasons: Reason[]; matchedRoleId?: string; matchedTags: string[];
  optionalMismatches: string[]; textWeight: number;
};
export const reason = (code: string,label: string,delta: number,detail: string): Reason =>
  ({ code,label,delta,detail,source:"rule" });
export const stop = (code: string,label: string,detail: string): Block => ({ code,label,detail });
export function initial(strategy: StrategyKey, fitMode?: FitMode): Evaluation {
  return { block:null,strategy,fitMode,reasons:[],matchedTags:[],optionalMismatches:[],textWeight:0 };
}
