// 다음 세션 진행 판정 — 선형 증량·Double Progression·실패/정체 규칙
// 감량은 후보만 제시하며 자동 적용하지 않는다(사용자 승인 필요).
import type { IssueFlag, ProgressionAction, ProgressionModel, SetEffortMode, SetQuality } from '../domain/types';
import { roundLoad } from './rounding';

export const PROGRESSION_VERSION = 'progression-1.1.0';

/** 근력 실패로 세지 않는 장비·환경 문제 */
const EQUIPMENT_FLAGS: IssueFlag[] = ['equipment_failure', 'grip_slip', 'j_cup_collision'];

export interface DoneSet { weight: number | null; reps?: number; rpe?: number; flags: IssueFlag[]; type: string; quality?: SetQuality }
/** 기술 문제 태그: Limit이어도 이 태그가 있으면 정상 완료로 보지 않는다 */
const TECH_FLAGS: IssueFlag[] = ['technique_breakdown', 'range_of_motion_changed'];
/** 이 RPE 이상이면 품질과 관계없이 점검 표시 */
export const EXTREME_RPE = 9.5;
export interface ProgressionInput {
  model: ProgressionModel;
  /** 완료한 작업 세트(수행 순서) */
  sets: DoneSet[];
  /** 계획된 작업 세트 수(조기 종료·스킵 포함 전체) */
  plannedCount: number;
  targetReps?: number;
  repMin?: number;
  repMax?: number;
  rpeCap: number;
  /** Double Progression 증량 기준: 목표 RPE 상단. 이보다 높으면(상한 이하라도) 증량하지 않고 유지 */
  targetRpeMax?: number;
  increment: number;
  prevFailStreak: number;
  dpCriterion?: 'all_sets' | 'last_set';
  /** 추가 중량 운동의 체중: 감량 후보를 총 부하(체중+추가) 기준으로 계산 */
  bodyweight?: number;
  /** 강도 기록 방식. 품질 모드는 RPE 없이도 판정(반복·품질 중심) */
  effortMode?: SetEffortMode;
}
export interface ProgressionResult {
  action: ProgressionAction;
  nextLoad: number | null;
  failStreak: number;
  reason: string;
  reduceOptions?: { pct: number; load: number }[];
  /** 품질·RPE 참고 메모 */
  notes?: string[];
}

/** Breakdown이거나, Limit인데 기술·ROM 태그가 붙은 세트 */
const isBreakdown = (s: DoneSet) => s.quality === 'breakdown' || (s.quality === 'limit' && s.flags.some((f) => TECH_FLAGS.includes(f)));

/**
 * 보조 운동(품질 모드) Double Progression.
 * 증량: 계획 세트 전부, 모든 세트 반복 상단, 품질 Clean/Limit(미평가 없음), 통증·장비·기술 실패 없음, 입력된 RPE가 상한 이하.
 * RPE가 없어도 판정하고, 있으면 안전 정보로 쓴다. 미평가 세트만으로는 증량하지 않는다.
 */
const decideQuality = (i: ProgressionInput, work: DoneSet[]): ProgressionResult => {
  const used = work[0].weight as number;
  const top = i.repMax ?? i.targetReps ?? 0;
  const bottom = i.repMin ?? top;
  const reps = work.map((s) => s.reps ?? 0);
  const rpes = work.map((s) => s.rpe).filter((x): x is number => x !== undefined);
  const maxRpe = rpes.length ? Math.max(...rpes) : null;
  const breakdowns = work.filter(isBreakdown).length;
  const unrated = work.filter((s) => (s.quality ?? 'unrated') === 'unrated').length;
  const pain = work.some((s) => s.flags.includes('pain'));
  const allDone = work.length >= i.plannedCount;
  const repsTop = allDone && reps.every((r) => r >= top);
  const notes: string[] = [];
  if (maxRpe !== null && maxRpe >= EXTREME_RPE) notes.push(`RPE ${maxRpe} 기록: 품질과 관계없이 무게·자세를 점검하세요`);
  else if (maxRpe !== null && maxRpe > i.rpeCap) notes.push(`RPE ${maxRpe}로 상한 ${i.rpeCap}보다 높습니다`);
  if (pain) notes.push('통증 표시가 있어 증량하지 않습니다. 근력 실패와 따로 확인하세요');
  const failed = reps.some((r) => r < bottom) || breakdowns >= 2;
  const blocked = breakdowns > 0 || unrated > 0 || pain || (maxRpe !== null && maxRpe > i.rpeCap);
  if (repsTop && !blocked) {
    return { action: 'increase', nextLoad: Math.round((used + i.increment) * 1000) / 1000, failStreak: 0, notes,
      reason: `모든 세트 상단 ${top}회를 정상 품질로 채웠습니다${maxRpe !== null ? `(최고 RPE ${maxRpe})` : '(RPE 미입력)'}. 다음 세션 +${i.increment}kg 제안` };
  }
  if (!failed) {
    const why = !allDone ? '계획 세트 미완료'
      : repsTop && unrated ? `상단 ${top}회는 채웠지만 품질을 평가하지 않은 세트가 ${unrated}개 있어 증량하지 않습니다. 정상 수행이었다면 기록에서 Clean으로 바꿔 주세요`
      : repsTop && breakdowns ? '상단은 채웠지만 Breakdown 세트가 있어 같은 중량으로 다시 합니다'
      : repsTop ? '상단은 채웠지만 RPE·통증 때문에 같은 중량을 유지합니다'
      : `반복 범위 안에서 진행 중입니다. 같은 중량으로 ${top}회까지 채우세요`;
    return { action: 'hold', nextLoad: used, failStreak: i.prevFailStreak, reason: why, notes };
  }
  const why = reps.some((r) => r < bottom) ? `반복 하단 ${bottom}회 미달` : `Breakdown ${breakdowns}세트(기술·ROM 유지 실패)`;
  const streak = i.prevFailStreak + 1;
  if (streak >= 3) return { action: 'review', nextLoad: used, failStreak: streak, notes, reason: `${why}. 3회 연속입니다. 중량, ROM, 세트 수를 점검하세요` };
  if (streak === 2) {
    const bw = i.bodyweight ?? 0;
    const reduceOptions = [2.5, 5].map((pct) => ({ pct, load: Math.max(0, roundLoad((used + bw) * (1 - pct / 100) - bw, i.increment, 'down')) }));
    return { action: 'hold_or_reduce', nextLoad: used, failStreak: streak, notes, reason: `${why}. 2회 연속입니다. 유지할지 2.5~5% 낮출지 고르세요`, reduceOptions };
  }
  return { action: 'hold', nextLoad: used, failStreak: streak, notes, reason: `${why}. 한 번으로는 감량하지 않고 같은 중량으로 다시 합니다` };
};

export const decideProgression = (i: ProgressionInput): ProgressionResult => {
  const work = i.sets.filter((s) => s.weight !== null);
  const decisive = i.model === 'top_backoff' ? work.filter((s) => s.type === 'top') : work;
  if (!decisive.length) return { action: 'not_counted', nextLoad: null, failStreak: i.prevFailStreak, reason: '판정할 작업 세트 기록이 없습니다' };
  const used = decisive[0].weight as number;
  if (decisive.some((s) => s.flags.some((f) => EQUIPMENT_FLAGS.includes(f)))) {
    return { action: 'not_counted', nextLoad: used, failStreak: i.prevFailStreak, reason: '장비 문제로 표시한 세트는 실패로 세지 않습니다. 중량 유지' };
  }
  if (i.model === 'double_progression' && i.effortMode && i.effortMode !== 'rpe') return decideQuality(i, decisive);
  if (decisive.some((s) => s.rpe === undefined)) {
    return { action: 'not_counted', nextLoad: used, failStreak: i.prevFailStreak, reason: 'RPE가 없어 판정을 미룹니다. 중량 유지' };
  }
  const maxRpe = Math.max(...decisive.map((s) => s.rpe as number));
  const reps = decisive.map((s) => s.reps ?? 0);
  let success = false;
  let failed = false;
  let why = '';
  if (i.model === 'double_progression') {
    const top = i.repMax ?? i.targetReps ?? 0;
    const bottom = i.repMin ?? top;
    const judged = i.dpCriterion === 'last_set' ? [reps[reps.length - 1]] : reps;
    const allDone = i.dpCriterion === 'last_set' ? decisive.length >= 1 && work.length >= i.plannedCount : work.length >= i.plannedCount;
    // 증량은 목표 RPE 상단 이하일 때만. 목표보다 높고 상한 이하면 유지(중량이 상한 쪽으로 밀려 올라가지 않게)
    const goal = Math.min(i.targetRpeMax ?? i.rpeCap, i.rpeCap);
    const repsTop = allDone && judged.every((r) => r >= top);
    // RPE 모드라도 수행 품질이 기록됐으면 함께 본다: Breakdown 1세트는 증량 보류, 2세트 이상은 실패
    const breakdowns = decisive.filter(isBreakdown).length;
    success = repsTop && maxRpe <= goal && breakdowns === 0;
    failed = reps.some((r) => r < bottom) || maxRpe > i.rpeCap || breakdowns >= 2;
    why = success ? `상단 ${top}회를 RPE ${maxRpe}로 채웠습니다(목표 상단 ${goal}). 올린 중량은 ${bottom}회부터 다시 시작`
      : maxRpe > i.rpeCap ? `RPE ${maxRpe}로 상한 ${i.rpeCap} 초과`
      : reps.some((r) => r < bottom) ? `반복 하단 ${bottom}회 미달`
      : breakdowns >= 2 ? `Breakdown ${breakdowns}세트(기술·ROM 유지 실패)`
      : repsTop && maxRpe <= goal && breakdowns ? '상단은 채웠지만 Breakdown 세트가 있어 같은 중량으로 다시 합니다'
      : repsTop ? `상단 ${top}회는 채웠지만 RPE ${maxRpe}로 목표 상단 ${goal}보다 높습니다. 같은 중량으로 목표 RPE 안에서 채울 때 올립니다`
      : `반복 범위 안에서 진행 중입니다. 같은 중량으로 ${top}회까지 채우세요`;
  } else {
    const target = i.targetReps ?? 0;
    const allDone = i.model === 'top_backoff' ? true : work.length >= i.plannedCount;
    const repsOk = reps.every((r) => r >= target);
    // Straight Set 선형 증량은 목표 RPE 상단 이하일 때 증량, 상단~상한은 유지(Top Set은 기존대로 상한 기준)
    const goal = i.model === 'straight_linear' ? Math.min(i.targetRpeMax ?? i.rpeCap, i.rpeCap) : i.rpeCap;
    success = allDone && repsOk && maxRpe <= goal;
    // 목표 상단은 넘었지만 상한 안이면 실패가 아니라 유지
    const holdOnly = !success && allDone && repsOk && maxRpe <= i.rpeCap;
    failed = !success && !holdOnly;
    why = success ? `목표 ${target}회 완료, RPE ${maxRpe} ≤ ${goal}`
      : holdOnly ? `목표 ${target}회는 채웠지만 RPE ${maxRpe}로 목표 상단 ${goal}보다 높습니다. 같은 중량으로 목표 RPE 안에서 채울 때 올립니다`
      : !repsOk ? `목표 ${target}회 미달` : maxRpe > i.rpeCap ? `RPE ${maxRpe}로 상한 ${i.rpeCap} 초과` : '계획 세트 미완료';
  }
  if (success) {
    return { action: 'increase', nextLoad: Math.round((used + i.increment) * 1000) / 1000, failStreak: 0, reason: `${why}. 다음 세션 +${i.increment}kg 제안` };
  }
  if (!failed) return { action: 'hold', nextLoad: used, failStreak: i.prevFailStreak, reason: why };
  const streak = i.prevFailStreak + 1;
  if (streak >= 3) {
    return { action: 'review', nextLoad: used, failStreak: streak, reason: `${why}. 같은 중량에서 3회 연속 미달입니다. 반복수, 세트 수, 피로, 기술을 점검하세요` };
  }
  if (streak === 2) {
    const bw = i.bodyweight ?? 0;
    const reduceOptions = [2.5, 5].map((pct) => ({
      pct, load: Math.max(0, roundLoad((used + bw) * (1 - pct / 100) - bw, i.increment, 'down')),
    }));
    return { action: 'hold_or_reduce', nextLoad: used, failStreak: streak, reason: `${why}. 2회 연속 미달입니다. 유지할지 2.5~5% 낮출지 고르세요`, reduceOptions };
  }
  return { action: 'hold', nextLoad: used, failStreak: streak, reason: `${why}. 다음 세션도 같은 중량` };
};
