// 세트별 추천 중량 산출(읽기 전용). 엔진 순수 함수에 입력을 모아 전달한다.
import { deloadLoad } from './deload';
import { plateUnitSetup } from '../domain/slots';
import { LB, lbStepFor, unitOfEx } from '../domain/units';
import type { Db, Exercise, ISODate, PerformedSet, PlannedSet } from '../domain/types';
import { recommendBackoff } from '../engine/backoff';
import { evaluateBackoffFatigue, recommendNextBackoffSet, recommendPolicyBackoff, PolicyBackoff } from '../engine/backoffPolicy';
import { bandBackoff, bandNextBackoff, BAND_VERSION, FEEL_KO } from '../engine/band';
import { funTopLoad } from '../engine/fun';
import { driftHistory, MERGE_SECOND_FIRST_LIMIT, mergedSecondComp, policyFor, withPolicyTarget } from './backoffPolicy';
import { effortModeOf, isQualityMode } from '../domain/effort';
import { BACKOFF_LAST_GUIDE } from '../domain/defaults';
import { validateSetInput, FORMULA_VERSION } from '../engine/e1rm';
import {
  armPercentLoad, calculateConservativeE1RM, calculateTargetLoad, estimateVariationLoad, estimateWeightedBodyweightLoad, recommendNextSetLoad,
  LoadConfidence, LoadMethod,
} from '../engine/initialLoad';
import { minBarbellStep, roundLoad, roundingFor, RoundKind } from '../engine/rounding';

export interface Suggestion {
  load: number | null;
  kind: 'top_start' | 'backoff' | 'next_set' | 'variation_start' | 'related_start' | 'progression' | 'arm_percent' | 'bodyweight_only' | 'none';
  message: string;
  /** 계산 근거(수식·계수·반올림 전/후) */
  detail?: Record<string, unknown>;
  offerStop?: boolean;
  action?: 'keep' | 'decrease' | 'increase';
  /** 최초 중량: 산출 방법, 신뢰도, 화면에 보여 줄 근거 */
  method?: LoadMethod;
  confidence?: LoadConfidence;
  basis?: { baseExercise?: string; e1rm?: number; kBase?: number; kIndividual?: number; targetReps: number; targetRpe: number; raw?: number | null };
  /** 기록도 추정 근거도 없어 워밍업 보정이나 직접 입력이 필요함 */
  needsCalibration?: boolean;
  /** 체중만으로도 목표보다 무거움: 보조(밴드·머신) 필요 */
  assistNeeded?: boolean;
  /** 반올림 표시: 반올림 전 계산값, 방식, 사용 가능 단위 */
  round?: { raw: number; mode: 'nearest' | 'floor' | 'ceil'; step: number };
  /** 개인화 보정계수(k)를 적용했는지 */
  personalized?: boolean;
  /** 지난 세션 판정에 Fast-track이 적용됐는지 */
  fastTrack?: boolean;
  /** Comp SBD 첫 Backoff: RTS + 비율 상한 계산 근거 */
  backoff?: PolicyBackoff & { targetMin: number; targetMax: number; lastGuide?: string; cap?: number };
  /** Backoff 진행 중: 완료율, 같은 중량이면 마지막 세트 예상 RPE, 피로 경고 */
  progress?: { done: number; total: number; predictedFinal: number | null; confidence: 'low' | 'normal'; warnings: string[]; drift?: number | null; lastGuide?: string; cap?: number };
  /** 선택지로 보여 줄 다른 중량(가벼울 때 소폭 증량) */
  altLoad?: number;
  /** Backoff 과부하가 2회 연속일 때 Top: 증량과 유지 중 사용자 선택 */
  choice?: { increase: number; hold: number; reasons: string[] };
}

export const livePerformed = (db: Db, pred: (p: PerformedSet) => boolean): PerformedSet[] =>
  Object.values(db.performed).filter((p) => !p.deleted && pred(p)).sort((a, b) => a.performedAt.localeCompare(b.performedAt));

export const bodyweightFor = (db: Db, date: ISODate): number | null => {
  const s = Object.values(db.sessions).filter((x) => x.date === date && x.bodyweight).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  return s?.bodyweight ?? db.settings.bodyweight ?? null;
};

/** 계산에 쓸 수 있는 실제 작업 세트: 중량·반복·RPE가 있고, 이상 태그·보조(밴드·머신)가 없음 */
const usable = (p: PerformedSet) => p.weight !== null && p.reps !== undefined && p.rpe !== undefined && !p.flags.length && !p.assist && p.type !== 'warmup' && p.type !== 'extra';

/**
 * 같은 운동의 보수적 e1RM. Top Set 기록 → (Top이 없는 운동은) 가장 최근 세션의 첫 작업 세트 → 초기 입력 기록 순.
 * 다른 운동 기록은 절대 섞지 않는다(Sumo로 Conventional을 계산하지 않음).
 */
export const latestE1rm = (db: Db, exerciseId: string): number | null => {
  const ex = db.exercises[exerciseId];
  if (!ex) return null;
  const own = livePerformed(db, (p) => p.exerciseId === exerciseId && usable(p));
  const tops = own.filter((p) => p.type === 'top');
  let last = tops[tops.length - 1];
  if (!last && own.length) { const d = own[own.length - 1].sessionDate; last = own.find((p) => p.sessionDate === d) as PerformedSet; }
  const src = last ? { weight: last.weight as number, reps: last.reps as number, rpe: last.rpe as number, bodyweight: last.bodyweight }
    : db.exStates[exerciseId]?.seed;
  if (!src) return null;
  const bw = ex.loadMode === 'bodyweight_plus' ? (src.bodyweight ?? db.settings.bodyweight ?? 0) : 0;
  if (ex.loadMode === 'bodyweight_plus' && !bw) return null;
  if (validateSetInput(src.weight + bw, src.reps, src.rpe).length) return null;
  return calculateConservativeE1RM(src.weight + bw, src.reps, src.rpe);
};

/** 사용 가능한 중량 단위: 운동 설정(loadStep, 없으면 증량 단위). 바벨은 가진 원판으로 만들 수 있는 최소 간격보다 작을 수 없다 */
export const stepOf = (db: Db, ex: Exercise): number => {
  const pu = plateUnitSetup(ex, db.settings);
  if (unitOfEx(ex, db.settings) === 'lb') {
    // lb 모드: lb 단위 격자(예: 5lb)에서 반올림하고 kg로 돌려준다
    const lbStep = Math.max(ex.loadStepLb ?? (ex.loadStep !== undefined ? lbStepFor(ex.loadStep) : ex.incrementLb ?? lbStepFor(ex.increment)), pu ? minBarbellStep(pu.plates, pu.stock) : 0);
    return lbStep * LB;
  }
  return Math.max(ex.loadStep ?? ex.increment, pu ? minBarbellStep(pu.plates, pu.stock) : 0);
};
/** 다음 세션 증량 폭(kg). lb 모드는 lb 단위(2.5kg → 5lb)를 kg로 환산 */
export const incrementOf = (db: Db, ex: Exercise): number => (unitOfEx(ex, db.settings) === 'lb' ? (ex.incrementLb ?? lbStepFor(ex.increment)) * LB : ex.increment);
/** 반올림 방식: 운동별 지정 > 설정의 종류별 정책 > 기본표 */
export const modeOf = (db: Db, ex: Exercise, kind: RoundKind) => roundingFor(kind, db.settings.roundingPolicy, ex.roundingOverride);

const hasOwnHistory = (db: Db, exerciseId: string) => !!db.exStates[exerciseId]?.seed || livePerformed(db, (p) => p.exerciseId === exerciseId && usable(p)).length > 0;

/** 같은 운동의 e1RM(기록·초기 입력)에서 목표 반복·RPE 시작 중량 */
const ownStart = (db: Db, ex: Exercise, reps: number, rpe: number, bw: number | null, kind: RoundKind): Suggestion | null => {
  const e1rm = latestE1rm(db, ex.id);
  if (e1rm === null) return null;
  const k = db.exStates[ex.id]?.k ?? 1;
  const basis = { baseExercise: ex.name, e1rm, kBase: 1, kIndividual: k, targetReps: reps, targetRpe: rpe };
  if (ex.loadMode === 'bodyweight_plus') {
    const r = estimateWeightedBodyweightLoad({ systemE1rm: e1rm * k, bodyweight: bw ?? 0, reps, rpe, increment: stepOf(db, ex), rounding: modeOf(db, ex, kind) });
    if (r.assistNeeded) return { load: null, kind: 'top_start', method: 'own_record', confidence: 'record', assistNeeded: true, basis: { ...basis, raw: r.raw }, message: `체중만으로도 ${reps}회 @${rpe}보다 무겁습니다(약 ${r.assistKg.toFixed(1)}kg 보조 필요). 밴드나 어시스트 머신을 쓰고 '보조'로 표시하세요`, detail: { formulaVersion: FORMULA_VERSION, ...r } };
    return { load: r.added, kind: 'top_start', method: 'own_record', confidence: 'record', basis: { ...basis, raw: r.raw }, round: { raw: r.raw, mode: modeOf(db, ex, kind), step: stepOf(db, ex) }, personalized: k !== 1, message: `같은 운동 기록의 e1RM ${e1rm.toFixed(1)}kg(체중 포함)에서 ${reps}회 @${rpe} 계산`, detail: { formulaVersion: FORMULA_VERSION, e1rm, raw: r.raw, rounded: r.added, bodyweight: bw } };
  }
  const t = calculateTargetLoad(e1rm * k, reps, rpe, stepOf(db, ex), modeOf(db, ex, kind));
  return { load: t.rounded, kind: 'top_start', method: 'own_record', confidence: 'record', basis: { ...basis, raw: t.raw }, round: { raw: t.raw, mode: modeOf(db, ex, kind), step: stepOf(db, ex) }, personalized: k !== 1, message: `같은 운동 기록의 e1RM ${e1rm.toFixed(1)}kg에서 ${reps}회 @${rpe} 계산`, detail: { formulaVersion: FORMULA_VERSION, e1rm, reps, rpe, raw: t.raw, rounded: t.rounded, increment: ex.increment } };
};

const calibrate = (reps: number, rpe: number, ex: Exercise): Suggestion => ({
  load: null, kind: 'none', method: 'warmup', confidence: 'none', needsCalibration: true, basis: { targetReps: reps, targetRpe: rpe },
  message: ex.loadMode === 'bodyweight_plus' ? '기록이 없습니다. 맨몸이나 가벼운 추가 중량으로 한 세트 해 보고 시작 중량을 정하세요' : '기록이 없습니다. 가벼운 세트 하나로 시작 중량을 정하거나 직접 입력하세요',
});

/** 예정 세트 하나에 대한 추천 중량. 추천은 제안일 뿐 실제 기록을 덮어쓰지 않는다. 디로드 처방이면 평소 추천의 90% */
export const suggestForSet = (db: Db, set: PlannedSet, sessionDate: ISODate): Suggestion => {
  const base = suggestBase(db, set, sessionDate);
  const inst = db.instances[set.instanceId];
  const ex = db.exercises[set.exerciseId];
  // 단위를 바꾼 뒤의 다음 세션 중량은 지금 단위의 격자에 맞춘다(예: kg 기록 → 5lb 단위)
  const s = ex && base.kind === 'progression' && base.load ? { ...base, load: roundLoad(base.load, stepOf(db, ex), 'nearest') } : base;
  const starts = ['progression', 'top_start', 'variation_start', 'related_start'];
  if (!inst?.deload || !ex || s.load === null || s.load === 0 || !starts.includes(s.kind)) return s;
  const bw = ex.loadMode === 'bodyweight_plus' ? bodyweightFor(db, sessionDate) : null;
  const load = deloadLoad(s.load, stepOf(db, ex), bw);
  return { ...s, load, round: undefined, fastTrack: false, message: `디로드 주: 평소 추천 ${s.load}kg의 90%(${load}kg), RPE ${set.targetRpe}~${set.targetRpeMax ?? set.targetRpe}까지만` };
};

const suggestBase = (db: Db, set: PlannedSet, sessionDate: ISODate): Suggestion => {
  const ex = db.exercises[set.exerciseId];
  const inst = db.instances[set.instanceId];
  if (!ex || !inst) return { load: null, kind: 'none', message: '' };
  if (inst.model === 'arm_manual') {
    const a = inst.arm;
    const load = a ? armPercentLoad({ percent1rm: a.percent1rm, oneRm: db.settings.armOneRm?.[ex.id], increment: stepOf(db, ex), sourceMissing: a.sourceMissing, verified: !a.userFilled }) : null;
    if (load !== null && a) return { load, kind: 'arm_percent', method: 'arm_percent', confidence: 'estimate', basis: { targetReps: set.reps ?? 0, targetRpe: set.targetRpe ?? 0 }, message: `PDF ${a.percent1rm}% × 기준 1RM ${db.settings.armOneRm?.[ex.id]}kg` };
    if (a?.routine) return { load: null, kind: 'none', message: '팔씨름 루틴은 팔별 추정 1RM으로 카드에서 계산합니다' };
    return { load: null, kind: 'none', message: 'ARM은 PDF 처방과 같은 조건의 지난 기록을 보고 정합니다. %1RM 처방은 기준 1RM을 등록하면 계산합니다' };
  }
  const st = db.exStates[ex.id];
  const bw = ex.loadMode === 'bodyweight_plus' ? bodyweightFor(db, sessionDate) : null;
  if (ex.loadMode === 'bodyweight_plus' && !bw) return { load: null, kind: 'none', message: '체중을 입력하면 추천 중량을 계산합니다' };
  const done = livePerformed(db, (p) => p.instanceId === inst.id && p.type !== 'warmup' && p.type !== 'extra');
  const last = done[done.length - 1];
  const drift = db.settings.rpeDriftPerSet;
  const bwArg = bw ?? undefined;
  // 첫 작업 세트 기준: Top Set은 목표 반복 @7.5, 그 외는 반복 하한 @7(High-bar 등 목표가 더 낮으면 그 값)
  const isTop = set.type === 'top';
  const startReps = isTop ? (set.reps ?? 1) : (set.repMin ?? set.reps ?? 1);
  // 첫 중량은 목표 범위 아래쪽(최대 @7)으로: 세트가 쌓이며 RPE가 오를 여유를 둔다(하이바 @6.5~7 → @6.5)
  const spec = inst.groups.find((g) => g.type === set.type);
  // 보조(품질 모드)는 목표 하단 그대로(고립 @8~9 → @8), 그 외는 최대 @7
  const startRpe = isTop ? (set.targetRpe ?? 7.5) : isQualityMode(effortModeOf(ex)) ? Math.min(8, spec?.targetRpeMin ?? set.targetRpe ?? 7) : Math.min(7, spec?.targetRpeMin ?? set.targetRpe ?? 7);
  const targetReps = set.reps ?? set.repMax ?? 1;
  const targetRpe = set.targetRpe ?? 7.5;

  if (ex.bodyweightOnly) {
    if (last && last.reps !== undefined) return { load: 0, kind: 'next_set', method: 'bodyweight_only', confidence: 'record', message: `직전 세트 ${last.reps}회. 외부 중량 없이 반복수로 진행합니다` };
    return { load: 0, kind: 'bodyweight_only', method: 'bodyweight_only', confidence: hasOwnHistory(db, ex.id) ? 'record' : 'none', basis: { targetReps, targetRpe }, message: '외부 중량 0kg으로 시작해 반복수로 진행합니다' };
  }

  // 기술 연습: 본 운동의 다음 중량을 쓰지 않고 e1RM에서 목표 반복·RPE로(없으면 보정)
  if (inst.practice) {
    if (last && last.weight !== null) return { load: last.weight, kind: 'next_set', message: '기술 연습: 같은 중량으로 자세에 집중하세요', action: 'keep' };
    return ownStart(db, ex, set.repMin ?? set.reps ?? 2, set.targetRpe ?? 5.5, bw, 'start') ?? calibrate(set.repMin ?? 2, set.targetRpe ?? 5.5, ex);
  }
  if (set.type === 'top') {
    const ov = inst.scheme === 'band' ? undefined : st?.lastDecision?.backoffOverload;
    if (st?.nextLoad != null && ov && !ov.chosen && ov.streak >= 2 && ov.holdLoad != null && ov.holdLoad < st.nextLoad) {
      return { load: st.nextLoad, kind: 'progression', method: 'progression', confidence: 'record', choice: { increase: st.nextLoad, hold: ov.holdLoad, reasons: ov.reasons },
        message: `Top은 성공했지만 Backoff 과부하가 ${ov.streak}회 연속입니다(${ov.reasons.join(', ')}). 증량 ${st.nextLoad}kg과 유지 ${ov.holdLoad}kg 중 고르세요` };
    }
    // 순서제 메인 싱글: 기준 중량(@8 싱글)을 그날 컨디션의 목표 RPE로 환산
    if (inst.fun?.role === 'main' && st?.nextLoad != null) {
      const tr = set.targetRpe ?? 8;
      const load = funTopLoad(st.nextLoad, tr, stepOf(db, ex), bw ?? 0);
      return { load, kind: 'progression', method: 'progression', confidence: 'record', message: tr === 8 ? `기준 싱글 ${st.nextLoad}kg(@8)` : `기준 싱글 ${st.nextLoad}kg(@8)을 오늘 목표 @${tr}로 환산해 ${load}kg` };
    }
    if (st?.nextLoad != null) return { load: st.nextLoad, kind: 'progression', method: 'progression', confidence: 'record', fastTrack: !!st.lastDecision?.fastTrack?.applied, ...(st.lastDecision?.fastTrack?.applied ? { round: { raw: st.lastDecision.fastTrack.raw, mode: st.lastDecision.fastTrack.rounding as 'nearest', step: st.lastDecision.fastTrack.step } } : {}), message: st.lastDecision?.reason ?? '지난 세션 기준 추천' };
    return ownStart(db, ex, startReps, startRpe, bw, 'top') ?? calibrate(startReps, startRpe, ex);
  }
  if (set.type === 'backoff') {
    const top = done.find((p) => p.type === 'top');
    // 체감 4단계 디로드 주: Top 없이 백오프만. 다음 Top 중량(@8 적당)에서 백오프를 계산하고 90%로(감싸는 함수가 적용)
    if (inst.scheme === 'band' && inst.deload && !top) {
      const topSpec = inst.groups.find((g) => g.type === 'top');
      const topReps = topSpec?.reps ?? 3;
      const topLoad = st?.nextLoad ?? ownStart(db, ex, topReps, 8, bw, 'top')?.load ?? null;
      if (topLoad === null || topLoad === undefined) return { load: null, kind: 'none', message: '디로드 주: 기록이 없어 가볍게 시작하세요' };
      const b = bandBackoff({ topWeight: topLoad, topReps, topRpe: 8, reps: targetReps, targetRpe, step: stepOf(db, ex), bodyweight: bwArg });
      return { load: b.load, kind: 'progression', message: `디로드 기준 백오프(다음 Top ${topLoad}kg 적당 기준)` };
    }
    if (!top || top.weight === null || top.reps === undefined || top.rpe === undefined) return { load: null, kind: 'none', message: inst.scheme === 'band' ? 'Top 세트의 중량·반복·체감을 기록하면 계산합니다' : 'Top Set의 중량·반복·RPE를 기록하면 계산합니다' };
    const backoffs = done.filter((p) => p.type === 'backoff');
    const lastBo = backoffs[backoffs.length - 1];
    // 체감 4단계: 첫 백오프는 Top 기록에서, 그 뒤는 힘듦·한계 횟수로
    if (inst.scheme === 'band') {
      const step = stepOf(db, ex);
      const remaining = Object.values(db.plannedSets).filter((s) => s.instanceId === inst.id && s.type === 'backoff' && s.status === 'planned').length;
      const total = Object.values(db.plannedSets).filter((s) => s.instanceId === inst.id && s.type === 'backoff' && s.status !== 'removed' && s.status !== 'excused').length;
      if (!lastBo || lastBo.weight === null) {
        const b = bandBackoff({ topWeight: top.weight, topReps: top.reps, topRpe: top.rpe, reps: targetReps, targetRpe, step, bodyweight: bwArg });
        const light = inst.fun?.role === 'main' && top.rpe <= 7.5 && (top.reps ?? 0) >= 1 && total <= 3 ? ' 싱글이 가벼웠으니 백오프를 1세트 더 해도 좋습니다.' : '';
        return { load: b.load, kind: 'backoff', round: { raw: b.raw, mode: 'floor', step }, basis: { targetReps, targetRpe, raw: b.raw },
          message: `Top ${top.weight}kg×${top.reps} 체감 ${FEEL_KO[b.feel]} → Top의 ${Math.round(b.ratio * 1000) / 10}%로 ${targetReps}회 @${targetRpe}.${light}`, detail: { formulaVersion: BAND_VERSION, ...b } };
      }
      const a = bandNextBackoff({ load: lastBo.weight, rpes: backoffs.map((p) => p.rpe).filter((x): x is number => x !== undefined), remaining, step });
      return { load: a.load, kind: 'next_set', message: a.reason, offerStop: a.offerStop, action: a.action, progress: { done: backoffs.length, total, predictedFinal: null, confidence: 'normal', warnings: [] }, detail: { formulaVersion: BAND_VERSION, ...a } };
    }
    const pol = ex.loadMode === 'external' ? policyFor(db, inst.id) : null;
    if (pol && !backoffs.length) {
      // 1~6단계: RTS(개인계수) → 비율 상한 → 마지막에 내림
      try {
        const step = stepOf(db, ex);
        const r = recommendPolicyBackoff({ topWeight: top.weight, topReps: top.reps, topRpe: top.rpe, targetReps, targetRpe: pol.targetRpe, personalCoefficient: st?.k ?? 1, capRatio: pol.capRatio, step, joeyRatio: pol.joeyRatio });
        const policy = { version: pol.version, targetRpe: pol.targetRpe, min: pol.min, max: pol.max, capRatio: pol.capRatio, joeyRatio: pol.joeyRatio };
        return {
          load: r.rounded, kind: 'backoff', round: { raw: r.raw, mode: 'floor', step }, personalized: r.k !== 1,
          basis: { e1rm: r.e1rmConservative, kIndividual: r.k, targetReps, targetRpe: pol.targetRpe, raw: r.raw },
          backoff: { ...r, targetMin: pol.min, targetMax: pol.max, lastGuide: BACKOFF_LAST_GUIDE[ex.id], cap: withPolicyTarget(db, set).rpeCap },
          message: `Top ${top.weight}kg×${top.reps} @${top.rpe} 기준 ${targetReps}회 @${pol.min}~${pol.max}. RTS 계산값과 Top의 ${Math.round(pol.capRatio * 1000) / 10}% 중 낮은 쪽을 내림`,
          detail: { formulaVersion: r.formulaVersion, policy, modelA: { rtsRaw: r.rtsRaw, personalRaw: r.personalRaw, k: r.k, capRatio: r.capRatio, capLoad: r.capLoad, capApplied: r.capApplied, raw: r.raw, rounded: r.rounded, step }, modelB: r.modelB, e1rmConservative: r.e1rmConservative },
        };
      } catch (e) {
        return { load: null, kind: 'none', message: (e as Error).message };
      }
    }
    if (pol && lastBo && lastBo.weight !== null && lastBo.rpe !== undefined) {
      const total = Object.values(db.plannedSets).filter((s) => s.instanceId === inst.id && s.type === 'backoff' && s.status !== 'removed' && s.status !== 'excused').length;
      const remaining = Object.values(db.plannedSets).filter((s) => s.instanceId === inst.id && s.type === 'backoff' && s.status === 'planned').length;
      const a = recommendNextBackoffSet({ load: lastBo.weight, reps: targetReps, done: backoffs, remaining, rpeCap: withPolicyTarget(db, set).rpeCap, defaultDrift: drift, history: driftHistory(db, ex.id, sessionDate), step: stepOf(db, ex) });
      // 합친 날 두 번째 주종목: 첫 백오프가 @7을 넘으면 1세트 더 줄이기 안내
      if (mergedSecondComp(db, inst.id) && backoffs.length === 1 && (backoffs[0].rpe as number) > MERGE_SECOND_FIRST_LIMIT && remaining > 0) {
        a.reason = `합친 날 두 번째 주종목이라 첫 백오프 @${backoffs[0].rpe}가 기준 @${MERGE_SECOND_FIRST_LIMIT}을 넘었습니다. ${remaining === 1 ? '남은 1세트는 끝내도 됩니다' : '남은 세트에서 1세트를 줄이세요'}. ${a.reason}`;
        if (remaining === 1) a.offerStop = true;
      }
      const f = evaluateBackoffFatigue(backoffs, pol.fatigue);
      return {
        load: a.load, kind: 'next_set', message: a.reason, offerStop: a.offerStop, action: a.action, altLoad: a.altLoad,
        progress: { done: backoffs.length, total, predictedFinal: a.predictedFinal, confidence: a.confidence, warnings: f.messages, drift: f.drift.drift, lastGuide: BACKOFF_LAST_GUIDE[ex.id], cap: withPolicyTarget(db, set).rpeCap },
        detail: { ...a, fatigue: f, policy: { version: pol.version } },
      };
    }
    if (!lastBo || lastBo.weight === null || lastBo.rpe === undefined) {
      try {
        const r = recommendBackoff({ topWeight: top.weight, topReps: top.reps, topRpe: top.rpe, backoffReps: targetReps, backoffTargetRpe: targetRpe, k: st?.k ?? 1, increment: stepOf(db, ex), rounding: modeOf(db, ex, 'backoff'), bodyweight: bwArg });
        return { load: r.rounded, kind: 'backoff', round: { raw: r.raw, mode: modeOf(db, ex, 'backoff'), step: stepOf(db, ex) }, personalized: (st?.k ?? 1) !== 1, message: `Top ${top.weight}kg×${top.reps} @${top.rpe} 기준, 보수적 e1RM ${r.e1rmConservative.toFixed(1)}kg로 ${targetReps}회 @${targetRpe} 계산`, detail: { ...r, inputs: { ...r.inputs } } };
      } catch (e) {
        return { load: null, kind: 'none', message: (e as Error).message };
      }
    }
    const a = recommendNextSetLoad({ load: lastBo.weight, reps: targetReps, lastRpe: lastBo.rpe, targetRpe, rpeCap: set.rpeCap, drift, increment: stepOf(db, ex), reduceRounding: modeOf(db, ex, 'reduce'), increaseRounding: modeOf(db, ex, 'next_set'), isFirstSet: backoffs.length === 1, bodyweight: bwArg });
    return { load: a.load, kind: 'next_set', message: a.reason, offerStop: a.offerStop, action: a.action, detail: { ...a } };
  }
  // Myo-reps: 활성 세트 뒤 미니 세트는 같은 중량, 20초 휴식
  if (inst.myo && last && last.weight !== null) {
    return { load: last.weight, kind: 'next_set', action: 'keep', message: `Myo-reps 미니 세트: 20초 쉬고 같은 중량으로 ${set.reps ?? 5}회` };
  }
  // straight / volume: 세션 안에서는 직전 세트 RPE로 보정. 첫 작업 세트 뒤에는 가벼우면 올리는 것도 제안
  if (last && last.weight !== null) {
    if (last.quality === 'breakdown') {
      const load = Math.max(0, roundLoad(last.weight - stepOf(db, ex), stepOf(db, ex), 'floor'));
      return { load, kind: 'next_set', action: 'decrease', offerStop: true, message: '직전 세트가 Breakdown(ROM·기술 유지 실패)이었습니다. 한 단위 낮추거나 남은 세트를 끝내세요' };
    }
    if (last.rpe === undefined) return { load: last.weight, kind: 'next_set', message: '직전 세트와 같은 중량', action: 'keep' };
    const a = recommendNextSetLoad({ load: last.weight, reps: last.reps ?? targetReps, lastRpe: last.rpe, targetRpe, rpeCap: set.rpeCap, drift: set.type === 'straight' ? drift : 0, increment: stepOf(db, ex), reduceRounding: modeOf(db, ex, 'reduce'), increaseRounding: modeOf(db, ex, 'next_set'), isFirstSet: done.length === 1, bodyweight: bwArg });
    return { load: a.load, kind: 'next_set', message: a.reason, offerStop: a.offerStop, action: a.action, detail: { ...a } };
  }
  if (st?.nextLoad != null) return { load: st.nextLoad, kind: 'progression', method: 'progression', confidence: 'record', fastTrack: !!st.lastDecision?.fastTrack?.applied, message: st.lastDecision?.reason ?? '지난 세션 기준 추천' };
  // 1) 같은 운동 기록(초기 입력 포함)
  if (hasOwnHistory(db, ex.id)) {
    const own = ownStart(db, ex, startReps, startRpe, bw, 'start');
    if (own) return own;
    const prev = livePerformed(db, (p) => p.exerciseId === ex.id && p.weight !== null && !p.assist && p.type !== 'warmup');
    const lp = prev[prev.length - 1];
    if (lp) return { load: lp.weight, kind: 'progression', method: 'own_record', confidence: 'record', message: `지난 기록 ${lp.weight}kg×${lp.reps ?? '-'}` };
  }
  // 2) 본종목 e1RM × k_base × k_individual (Variation)
  if (ex.variationOf) {
    const base = db.exercises[ex.variationOf.compExerciseId];
    const comp = latestE1rm(db, ex.variationOf.compExerciseId);
    if (comp !== null) {
      const k = st?.k ?? 1;
      const r = estimateVariationLoad({ compE1rm: comp, kBase: ex.variationOf.kBase, kIndividual: k, reps: startReps, rpe: startRpe, increment: stepOf(db, ex), rounding: modeOf(db, ex, 'start') });
      return { load: r.rounded, kind: 'variation_start', method: 'comp_e1rm', confidence: 'estimate', round: { raw: r.raw, mode: modeOf(db, ex, 'start'), step: stepOf(db, ex) }, personalized: k !== 1, basis: { baseExercise: base?.name, e1rm: comp, kBase: ex.variationOf.kBase, kIndividual: k, targetReps: startReps, targetRpe: startRpe, raw: r.raw },
        message: `첫 수행 시작값(추정). ${base?.name ?? '본종목'} e1RM ${comp.toFixed(1)}kg × ${ex.variationOf.kBase} × ${k.toFixed(3)}로 ${startReps}회 @${startRpe} 계산`, detail: { ...r, compE1rm: comp, kBase: ex.variationOf.kBase, kIndividual: k } };
    }
  }
  // 3) 같은 동작의 다른 처방(Strength → Volume): 시스템 중량 기준 임시 추정
  if (ex.relatedOf && bw) {
    const base = db.exercises[ex.relatedOf.exerciseId];
    const rel = latestE1rm(db, ex.relatedOf.exerciseId);
    if (rel !== null) {
      const r = estimateWeightedBodyweightLoad({ systemE1rm: rel * ex.relatedOf.kBase, bodyweight: bw, reps: startReps, rpe: startRpe, increment: stepOf(db, ex), rounding: modeOf(db, ex, 'start') });
      const basis = { baseExercise: base?.name, e1rm: rel, kBase: ex.relatedOf.kBase, kIndividual: 1, targetReps: startReps, targetRpe: startRpe, raw: r.raw };
      if (r.assistNeeded) return { load: null, kind: 'related_start', method: 'related_e1rm', confidence: 'estimate', assistNeeded: true, basis, message: `${base?.name ?? '관련 운동'} 기준으로는 체중만으로도 ${startReps}회 @${startRpe}보다 무겁습니다. 보조를 쓰고 '보조'로 표시하세요` };
      return { load: r.added, kind: 'related_start', method: 'related_e1rm', confidence: 'estimate', basis, round: { raw: r.raw, mode: modeOf(db, ex, 'start'), step: stepOf(db, ex) }, message: `임시 추정. ${base?.name ?? '관련 운동'} e1RM ${rel.toFixed(1)}kg(체중 포함)에서 ${startReps}회 @${startRpe} 계산`, detail: { formulaVersion: FORMULA_VERSION, ...r } };
    }
  }
  // 4) 근거가 없으면 워밍업 보정 또는 직접 입력(일반 보조 운동에 본종목 환산계수를 만들지 않는다)
  return calibrate(startReps, startRpe, ex);
};

/** 같은 운동의 직전 세션 기록(카드의 '지난 기록' 표시용) */
export const lastSessionSets = (db: Db, exerciseId: string, beforeDate: ISODate, armKey?: string): PerformedSet[] => {
  const all = livePerformed(db, (p) => p.exerciseId === exerciseId && p.sessionDate < beforeDate && p.type !== 'warmup'
    && (!armKey || (p.instanceId ? armVariantKey(db, p.instanceId) === armKey : false)));
  if (!all.length) return [];
  const lastDate = all[all.length - 1].sessionDate;
  return all.filter((p) => p.sessionDate === lastDate);
};

/** ARM 기록 비교 키: 같은 운동이라도 ROM·수행 방식이 다르면 구분 */
export const armVariantKey = (db: Db, instanceId: string): string => {
  const a = db.instances[instanceId]?.arm;
  return a ? `${a.rom ?? ''}|${[...a.execution].sort().join(',')}|${a.loadNote ?? ''}` : '';
};
