// 체감 4단계(쉬움·적당·힘듦·한계) 진행. RPE를 정확히 맞추기 어려운 사용자를 위해 단계를 RPE 값으로 고정해 계산한다.
//  - Top: 처방 중량으로 하고 체감으로 다음 주 Top을 정한다
//      쉬움 +큰 단위, 적당 +작은 단위, 힘듦 유지, 한계·반복 실패 −2.5%
//  - 오늘 백오프: Top 중량 × (백오프 반복·목표 RPE의 RTS %) ÷ (Top 반복·체감 RPE의 RTS %), 내림, Top 이하
//  - 백오프 진행: 힘듦 이상 두 번이면 남은 세트를 끝내고, 한계면 5% 낮춘다
import { rtsPercent } from './e1rm';
import { roundLoad } from './rounding';

export const BAND_VERSION = 'band-1.0.0';
export type Feel = 'easy' | 'ok' | 'hard' | 'limit';
export const FEELS: Feel[] = ['easy', 'ok', 'hard', 'limit'];
/** 기록할 때 쓰는 RPE 값 */
export const FEEL_RPE: Record<Feel, number> = { easy: 7.5, ok: 8, hard: 8.5, limit: 9.5 };
export const FEEL_KO: Record<Feel, string> = { easy: '쉬움', ok: '적당', hard: '힘듦', limit: '한계' };
export const FEEL_HINT: Record<Feel, string> = { easy: '3회 이상 남음', ok: '2회 남음', hard: '1~2회 남음', limit: '0~1회 남음' };
export const feelOf = (rpe: number): Feel => (rpe <= 7.5 ? 'easy' : rpe <= 8 ? 'ok' : rpe <= 8.5 ? 'hard' : 'limit');

const pct = (reps: number, rpe: number) => rtsPercent(reps + 10 - rpe);

export interface BandTopInput {
  weight: number;
  reps: number;
  targetReps: number;
  rpe: number;
  /** 쉬움일 때 증량 / 적당일 때 증량 */
  big: number;
  small: number;
  step: number;
  /** 추가 중량 운동의 체중(감량은 총 부하 기준) */
  bodyweight?: number;
}
export interface BandTopResult { action: 'increase' | 'hold' | 'hold_or_reduce'; nextLoad: number; feel: Feel; reason: string }

export const bandNextTop = (i: BandTopInput): BandTopResult => {
  const feel = feelOf(i.rpe);
  const short = i.reps < i.targetReps;
  if (short || feel === 'limit') {
    const bw = i.bodyweight ?? 0;
    const next = Math.max(0, roundLoad((i.weight + bw) * 0.975 - bw, i.step, 'floor'));
    return { action: 'hold_or_reduce', nextLoad: next, feel, reason: `${short ? `목표 ${i.targetReps}회 중 ${i.reps}회` : 'Top 체감 한계'}. 다음 주 Top −2.5% → ${next}kg` };
  }
  if (feel === 'hard') return { action: 'hold', nextLoad: i.weight, feel, reason: `Top 체감 힘듦. 다음 주 같은 중량 ${i.weight}kg` };
  const inc = feel === 'easy' ? i.big : i.small;
  const next = Math.round((i.weight + inc) * 1000) / 1000;
  return { action: 'increase', nextLoad: next, feel, reason: `Top 체감 ${FEEL_KO[feel]}. 다음 주 +${inc}kg → ${next}kg` };
};

export interface BandBackoffInput { topWeight: number; topReps: number; topRpe: number; reps: number; targetRpe: number; step: number; bodyweight?: number }
export interface BandBackoffResult { raw: number; load: number; ratio: number; feel: Feel }

/** 오늘 백오프 중량: Top과 같은 추정 1RM에서 백오프 반복·목표 RPE로(추가 중량 운동은 총 부하 기준) */
export const bandBackoff = (i: BandBackoffInput): BandBackoffResult => {
  const bw = i.bodyweight ?? 0;
  const total = i.topWeight + bw;
  const ratio = Math.min(1, pct(i.reps, i.targetRpe) / pct(i.topReps, Math.min(10, Math.max(6, i.topRpe))));
  const raw = total * ratio - bw;
  const load = Math.min(i.topWeight, Math.max(0, roundLoad(raw, i.step, 'floor')));
  return { raw, load, ratio: Math.round(ratio * 1000) / 1000, feel: feelOf(i.topRpe) };
};

export interface BandNextSetInput { load: number; rpes: number[]; remaining: number; step: number }
export interface BandNextSetResult { load: number; action: 'keep' | 'decrease'; offerStop: boolean; reason: string }

/** 백오프 사이: 힘듦 이상 두 번이면 남은 세트 끝내기, 직전이 한계면 5% 낮추기, 아니면 같은 중량 */
export const bandNextBackoff = (i: BandNextSetInput): BandNextSetResult => {
  const hard = i.rpes.filter((r) => r >= 8.5).length;
  const last = i.rpes[i.rpes.length - 1];
  if (hard >= 2 && i.remaining > 0) return { load: i.load, action: 'keep', offerStop: true, reason: `힘듦 이상이 ${hard}번 나왔습니다. 남은 ${i.remaining}세트는 끝내세요` };
  if (last !== undefined && last >= 9) {
    const load = Math.max(0, roundLoad(i.load * 0.95, i.step, 'floor'));
    const stop = last >= 9.5 && i.remaining > 0;
    return { load, action: 'decrease', offerStop: stop, reason: stop ? `직전 세트가 한계(@${last})였습니다. 남은 ${i.remaining}세트는 끝내도 됩니다. 이어서 하면 5% 낮춰 ${load}kg` : `직전 세트가 한계였습니다. 5% 낮춰 ${load}kg` };
  }
  return { load: i.load, action: 'keep', offerStop: false, reason: last !== undefined && last >= 8.5 ? '직전 세트가 힘듦이었습니다. 같은 중량으로 한 번 더, 또 힘듦이면 끝냅니다' : '같은 중량으로 계속' };
};

/** 증량 단위: 하체(스쿼트·힌지) 5 / 2.5kg, 그 외 2.5 / 1.25kg */
export const bandSteps = (pattern: string): { big: number; small: number } => (pattern === 'squat' || pattern === 'hinge' ? { big: 5, small: 2.5 } : { big: 2.5, small: 1.25 });
