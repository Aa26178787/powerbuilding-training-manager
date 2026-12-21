// 순서제(A→B→C) 메인 싱글 진행. 컨디션마다 목표 RPE가 달라서, 기록은 "@8 싱글로 환산한 중량"으로 바꿔 비교한다.
//  - 환산 중량 = 중량 × RTS%(1회 @8) ÷ RTS%(실제 반복·RPE). 반복을 더 하거나 RPE가 낮았으면 환산 중량이 올라간다
//  - 다음 기준 중량: 환산이 기준 이상이면 올림(하체 5kg / 상체 2.5kg 한도), 기준의 97% 이상이면 유지, 그보다 낮으면 내림(−5% 한도)
//  - 그날 처방 중량 = 기준 중량 × RTS%(1회 @목표 RPE) ÷ RTS%(1회 @8)
import { rtsPercent } from './e1rm';
import { roundLoad } from './rounding';

export const FUN_VERSION = 'fun-1.0.0';
const pct = (reps: number, rpe: number) => rtsPercent(Math.max(1, reps) + 10 - Math.min(10, Math.max(6, rpe)));

/** 컨디션 목표 RPE에 맞춘 오늘 싱글 중량(기준 중량은 @8 싱글 기준) */
export const funTopLoad = (base: number, targetRpe: number, step: number, bodyweight = 0): number => {
  const total = base + bodyweight;
  return Math.max(0, roundLoad(total * (pct(1, targetRpe) / pct(1, 8)) - bodyweight, step, 'floor'));
};

export interface FunBaseInput { weight: number; reps: number; rpe: number; prevBase: number | null; step: number; big: number; bodyweight?: number }
export interface FunBaseResult { action: 'increase' | 'hold' | 'hold_or_reduce'; nextBase: number; eq8: number; reason: string }

export const funNextBase = (i: FunBaseInput): FunBaseResult => {
  const bw = i.bodyweight ?? 0;
  const eq8 = (i.weight + bw) * (pct(1, 8) / pct(Math.max(1, i.reps), i.rpe)) - bw;
  const raw = Math.max(0, roundLoad(eq8, i.step, 'floor'));
  const prev = i.prevBase ?? raw;
  const e = Math.round(eq8 * 10) / 10;
  if (i.reps < 1) {
    const next = Math.max(0, roundLoad(prev * 0.95, i.step, 'floor'));
    return { action: 'hold_or_reduce', nextBase: next, eq8, reason: `싱글을 못 끝냈습니다. 기준 −5% → ${next}kg` };
  }
  if (raw >= prev) {
    const next = Math.min(raw, roundLoad(prev + i.big, i.step, 'floor'));
    if (next > prev) return { action: 'increase', nextBase: next, eq8, reason: `@8 환산 ${e}kg. 기준 ${prev}kg → ${next}kg${raw > next ? `(한 번에 +${i.big}kg까지)` : ''}` };
    return { action: 'hold', nextBase: prev, eq8, reason: `@8 환산 ${e}kg. 기준 ${prev}kg 유지` };
  }
  if (eq8 >= prev * 0.97) return { action: 'hold', nextBase: prev, eq8, reason: `@8 환산 ${e}kg. 기준 ${prev}kg 유지(오차 범위)` };
  const next = Math.max(roundLoad(raw, i.step, 'floor'), roundLoad(prev * 0.95, i.step, 'floor'));
  return { action: 'hold_or_reduce', nextBase: next, eq8, reason: `@8 환산 ${e}kg로 기준보다 낮았습니다. 기준 ${prev}kg → ${next}kg` };
};
