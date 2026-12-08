// Comp SBD Backoff 강도 정책(V1.9 개편): RTS 개인화 계산 + Top Set 대비 비율 상한, Joey식 비율 비교 모델,
// 세트별 RPE Drift·피로 판정, 다음 세트 추천, 두 모델의 예측 오차 비교. 모두 순수 함수이며 기록을 바꾸지 않는다.
import { conservativeE1RM, impliedE1RM, loadForTarget, rtsEffectiveReps, rtsPercent, FORMULA_VERSION } from './e1rm';
import { roundLoad } from './rounding';

export const BACKOFF_POLICY_VERSION = 'bo-cap-1.0.0';
export const FATIGUE_VERSION = 'bo-drift-1.1.0';
export const COMPARE_VERSION = 'bo-compare-1.0.0';

const EPS = 1e-9;

export interface RtsBackoffInput { topWeight: number; topReps: number; topRpe: number; targetReps: number; targetRpe: number; personalCoefficient: number }
export interface RtsBackoffResult {
  formulaVersion: string;
  e1rmConservative: number;
  /** 개인계수 없이(k=1) 계산한 원시 중량 */
  rtsRaw: number;
  /** 개인계수를 곱한 e1RM으로 계산한 원시 중량(이 값에 비율 상한을 적용) */
  personalRaw: number;
  k: number;
}

/** 1~4단계: Top Set 보수적 e1RM → 개인계수 → 목표 반복·RPE 중량. 반올림하지 않는다 */
export const calculateRTSBackoffLoad = (i: RtsBackoffInput): RtsBackoffResult => {
  if (!(i.personalCoefficient > 0)) throw new RangeError('보정계수가 유효하지 않습니다');
  const e = conservativeE1RM(i.topWeight, i.topReps, i.topRpe);
  return {
    formulaVersion: FORMULA_VERSION, e1rmConservative: e, k: i.personalCoefficient,
    rtsRaw: loadForTarget(e, i.targetReps, i.targetRpe),
    personalRaw: loadForTarget(e * i.personalCoefficient, i.targetReps, i.targetRpe),
  };
};

/** 5단계: Top Set 대비 비율 상한. 계산값이 더 낮으면 그대로 둔다 */
export const applyBackoffRatioCap = (load: number, topWeight: number, ratio: number) => {
  if (!(ratio > 0 && ratio <= 1)) throw new RangeError('비율 상한이 유효하지 않습니다');
  const capLoad = topWeight * ratio;
  return { capLoad, ratio, load: Math.min(load, capLoad), capApplied: capLoad < load - EPS };
};

/** Model B(Joey식): Top Set × 지정 비율. 비율이 없으면 계산하지 않는다 */
export const calculateJoeyStyleBackoff = (topWeight: number, ratio: number | null | undefined, step: number) => {
  if (!ratio) return null;
  const raw = topWeight * ratio;
  return { ratio, raw, rounded: roundLoad(raw, step, 'floor') };
};

export interface PolicyBackoff {
  policyVersion: string;
  formulaVersion: string;
  targetRpe: number;
  e1rmConservative: number;
  rtsRaw: number;
  personalRaw: number;
  k: number;
  capRatio: number;
  capLoad: number;
  capApplied: boolean;
  /** 반올림 전 최종값 = min(personalRaw, capLoad) */
  raw: number;
  /** 6단계: 사용 가능한 중량 단위로 내림 */
  rounded: number;
  step: number;
  modelB: { ratio: number; raw: number; rounded: number } | null;
}

/** 첫 Backoff 추천(1~6단계 전체). 반올림은 마지막에 한 번만 */
export const recommendPolicyBackoff = (i: RtsBackoffInput & { capRatio: number; step: number; joeyRatio?: number | null }): PolicyBackoff => {
  const r = calculateRTSBackoffLoad(i);
  const c = applyBackoffRatioCap(r.personalRaw, i.topWeight, i.capRatio);
  return {
    policyVersion: BACKOFF_POLICY_VERSION, formulaVersion: r.formulaVersion, targetRpe: i.targetRpe,
    e1rmConservative: r.e1rmConservative, rtsRaw: r.rtsRaw, personalRaw: r.personalRaw, k: r.k,
    capRatio: i.capRatio, capLoad: c.capLoad, capApplied: c.capApplied, raw: c.load,
    rounded: roundLoad(c.load, i.step, 'floor'), step: i.step,
    modelB: calculateJoeyStyleBackoff(i.topWeight, i.joeyRatio, i.step),
  };
};

/** 기준 e1RM과 계수 k로, 실제 든 중량·반복이 몇 RPE였을지 예측(4~10으로 자름) */
export const predictRPEAtLoad = (e1rm: number, k: number, load: number, reps: number): number => {
  if (!(e1rm > 0) || !(k > 0) || !(load > 0)) throw new RangeError('예측 입력이 유효하지 않습니다');
  return Math.min(10, Math.max(4, reps + 10 - rtsEffectiveReps(load / (e1rm * k))));
};

/** Model B의 RPE 예측: "Top × 비율 중량이 목표 RPE"라는 가정을 RTS로 다른 중량에 옮긴다(같은 RTS 변환이라 독립성에 한계) */
export const predictRPEJoey = (topWeight: number, ratio: number, targetReps: number, targetRpe: number, load: number, reps: number): number => {
  const e = (topWeight * ratio) / rtsPercent(targetReps + 10 - targetRpe);
  return predictRPEAtLoad(e, 1, load, reps);
};

export interface BoSet { weight: number | null; reps?: number; rpe?: number; flags?: string[]; restSeconds?: number | null }
export interface DriftResult {
  version: string;
  /** 같은 중량·반복으로 2세트 이상일 때만 true */
  comparable: boolean;
  /** 마지막 − 첫 RPE(comparable일 때만) */
  drift: number | null;
  /** 세트당 평균 상승폭 */
  perSet: number | null;
  /** 중량·반복이 바뀐 경우: 첫 세트 대비 마지막 세트의 역산 e1RM 변화율(%). 음수면 수행 능력 감소 */
  e1rmChangePct: number | null;
  reason?: string;
  sets: number;
  /** 기록된 휴식시간(초, 없는 세트는 null) */
  rests: (number | null)[];
  /** 휴식시간이 일정하지 않아(최대/최소 1.5배 초과 또는 60초 넘게 차이) 같은 조건 비교가 아님 */
  restUneven: boolean;
  /** 앞 세트보다 휴식이 크게(30% 넘게) 짧아진 세트가 있음 */
  restShortened: boolean;
}

/** RPE Drift = 마지막 Backoff RPE − 첫 Backoff RPE (같은 중량·반복일 때만 피로 지표로 본다) */
export const calculateBackoffRPEDrift = (sets: BoSet[]): DriftResult => {
  const s = sets.filter((x) => x.weight !== null && x.reps !== undefined && x.rpe !== undefined);
  const rests = s.map((x) => (x.restSeconds == null ? null : x.restSeconds));
  const known = rests.filter((x): x is number => x !== null && x > 0);
  const restUneven = known.length >= 2 && (Math.max(...known) / Math.min(...known) > 1.5 || Math.max(...known) - Math.min(...known) > 60);
  const restShortened = rests.some((r, i) => i > 0 && r !== null && rests.slice(0, i).some((p) => p !== null && r < p * 0.7));
  const base = { version: FATIGUE_VERSION, sets: s.length, rests, restUneven, restShortened };
  if (s.length < 2) return { ...base, comparable: false, drift: null, perSet: null, e1rmChangePct: null, reason: 'RPE가 있는 세트가 2개 미만' };
  const first = s[0]; const last = s[s.length - 1];
  const same = s.every((x) => Math.abs((x.weight as number) - (first.weight as number)) < 1e-6 && x.reps === first.reps);
  if (same) {
    const d = (last.rpe as number) - (first.rpe as number);
    // 휴식이 들쭉날쭉하면 Drift 값은 보여 주되 같은 조건의 피로 비교로 보지 않는다
    if (restUneven) return { ...base, comparable: false, drift: d, perSet: d / (s.length - 1), e1rmChangePct: null, reason: '휴식시간이 일정하지 않아 같은 조건 비교가 아님' };
    return { ...base, comparable: true, drift: d, perSet: d / (s.length - 1), e1rmChangePct: null };
  }
  let pct: number | null = null;
  try {
    const a = impliedE1RM(first.weight as number, first.reps as number, first.rpe as number);
    const b = impliedE1RM(last.weight as number, last.reps as number, last.rpe as number);
    pct = ((b - a) / a) * 100;
  } catch { pct = null; }
  return { ...base, comparable: false, drift: null, perSet: null, e1rmChangePct: pct, reason: '중량이나 반복이 바뀌어 단순 비교 불가(부하 보정값만 표시)' };
};

export interface FatigueThresholds { lastRpeMax: number; driftWarn: number; streak: number }
export interface FatigueResult {
  version: string;
  drift: DriftResult;
  lastRpe: number | null;
  /** 마지막 Backoff가 상한을 넘음 */
  overCap: boolean;
  /** 같은 중량에서 Drift가 경고값 이상 */
  highDrift: boolean;
  level: 'normal' | 'watch' | 'high';
  messages: string[];
}

/** 한 세션의 Backoff 피로 판정. 경고만 하고 디로드·세트 삭제는 하지 않는다 */
export const evaluateBackoffFatigue = (sets: BoSet[], t: FatigueThresholds): FatigueResult => {
  const drift = calculateBackoffRPEDrift(sets);
  const withRpe = sets.filter((x) => x.rpe !== undefined);
  const lastRpe = withRpe.length ? (withRpe[withRpe.length - 1].rpe as number) : null;
  const overCap = lastRpe !== null && lastRpe > t.lastRpeMax;
  const highDrift = drift.comparable && (drift.drift as number) >= t.driftWarn;
  const messages: string[] = [];
  if (overCap) messages.push(`마지막 Backoff가 @${lastRpe}로 @${t.lastRpeMax}를 넘었습니다. 다음 세트 감량이나 종료를 검토하세요`);
  if (highDrift) messages.push(`같은 중량에서 RPE가 +${drift.drift}만큼 올랐습니다. 피로 누적 가능성이 높습니다`);
  if (drift.restShortened) messages.push('세트 간 휴식이 앞 세트보다 크게 짧아졌습니다. RPE 상승에 휴식 부족이 섞였을 수 있습니다');
  else if (drift.restUneven) messages.push('휴식시간이 세트마다 달라 RPE 상승을 피로로만 보기 어렵습니다');
  return { version: FATIGUE_VERSION, drift, lastRpe, overCap, highDrift, level: overCap ? 'high' : highDrift ? 'watch' : 'normal', messages };
};

export interface NextBackoffInput {
  load: number;
  reps: number;
  /** 지금까지 한 Backoff 세트(순서대로) */
  done: BoSet[];
  /** 남은 Backoff 세트 수 */
  remaining: number;
  rpeCap: number;
  /** 세션 데이터가 부족할 때 쓰는 세트당 기본 상승폭 */
  defaultDrift: number;
  /** 같은 운동의 지난 세션 평균 세트당 상승폭(비교 가능 세션 n회) */
  history?: { perSet: number; n: number } | null;
  step: number;
}
export interface NextBackoffAdvice {
  action: 'keep' | 'decrease' | 'increase';
  load: number;
  /** 선택지: 가벼울 때 소폭 증량 */
  altLoad?: number;
  offerStop: boolean;
  /** 같은 중량이면 마지막 세트가 몇 RPE일지 */
  predictedFinal: number | null;
  /** low: 기본 상승폭이나 이번 세션 1~2세트로만 추정한 참고값 */
  confidence: 'low' | 'normal';
  reason: string;
}

/** 직전 Backoff RPE로 다음 세트 중량 추천. 반복수는 유지하고, 결정은 사용자가 한다 */
export const recommendNextBackoffSet = (i: NextBackoffInput): NextBackoffAdvice => {
  const s = i.done.filter((x) => x.rpe !== undefined);
  const last = s[s.length - 1]?.rpe as number;
  const d = calculateBackoffRPEDrift(i.done);
  // 세트당 상승폭: 이번 세션 같은 중량 3세트 이상 > 지난 세션 평균(3회 이상) > 기본값
  let slope = i.defaultDrift; let confidence: 'low' | 'normal' = 'low';
  if (d.comparable && d.sets >= 3) { slope = Math.max(0, d.perSet as number); confidence = 'normal'; }
  else if (i.history && i.history.n >= 3) { slope = Math.max(0, i.history.perSet); confidence = 'normal'; }
  const predictedFinal = i.remaining > 0 ? Math.min(10, last + slope * i.remaining) : null;
  const down = (x: number) => roundLoad(x, i.step, 'floor');
  const oneStepDown = Math.max(0, down(i.load - i.step));
  if (last > i.rpeCap) {
    const e = impliedE1RM(i.load, i.reps, last);
    let load = down(loadForTarget(e, i.reps, i.rpeCap - 1));
    if (load >= i.load) load = oneStepDown;
    return { action: 'decrease', load, offerStop: true, predictedFinal, confidence, reason: `직전 세트가 @${last}로 상한 @${i.rpeCap}을 넘었습니다. 감량하거나 남은 세트를 끝내세요` };
  }
  if (last >= 7) {
    // 추세 근거(이번 세션 3세트 이상 또는 지난 세션 3회 이상)가 있을 때만 예상치로 감량한다. 첫 세트 @7만으로는 감량하지 않음
    if (predictedFinal !== null && predictedFinal > i.rpeCap && confidence === 'normal') {
      return { action: 'decrease', load: oneStepDown, offerStop: false, predictedFinal, confidence, reason: `@${last}. 같은 중량이면 마지막 세트가 약 @${fmt(predictedFinal)}까지 오를 수 있어 소폭 감량을 권합니다` };
    }
    const watch = predictedFinal !== null && predictedFinal > i.rpeCap;
    return { action: 'keep', load: i.load, offerStop: false, predictedFinal, confidence, reason: watch ? `@${last}. 같은 중량으로 가되 다음 세트가 @8에 가까우면 소폭 감량하세요` : `@${last}. 남은 세트도 상한 안이라 같은 중량으로 갑니다` };
  }
  if (last <= 5) {
    return { action: 'keep', load: i.load, altLoad: s.length === 1 ? i.load + i.step : undefined, offerStop: false, predictedFinal, confidence, reason: `@${last}로 목표 @6~6.5보다 가볍습니다. 같은 중량으로 가되 첫 세트였다면 소폭 올려도 됩니다` };
  }
  return { action: 'keep', load: i.load, offerStop: false, predictedFinal, confidence, reason: `@${last}. 목표 범위라 같은 중량으로 갑니다` };
};

const fmt = (n: number) => String(Math.round(n * 2) / 2);

export interface CompareObservation {
  id: string;
  date: string;
  topWeight: number; topReps: number; topRpe: number;
  /** 이 관측 이전의 개인계수 */
  kPrev: number;
  /** 실제 수행한 첫 Backoff */
  load: number; reps: number; rpe: number;
  /** 당시 목표 RPE(계산값)와 표시 범위 */
  targetRpe: number; targetMin: number; targetMax: number;
  /** 당시 Model A가 추천한 최종 중량(기록이 없으면 null) */
  recA: number | null;
  /** Model B 비율(설정 안 됐으면 null) */
  ratioB: number | null;
  step: number;
  /** 저장된 예측값이 있으면 그 값을 쓴다(공식 버전 고정) */
  storedPredA?: number;
  storedPredB?: number | null;
}
export interface ModelMetrics { n: number; mae: number | null; bias: number | null; hitRate: number | null; hitN: number; overRate: number | null; overN: number }
export interface CompareRow { id: string; date: string; actual: number; predA: number; predB: number | null; recA: number | null; recB: number | null; followedA: boolean; followedB: boolean }
export interface CompareResult { version: string; A: ModelMetrics; B: ModelMetrics; rows: CompareRow[] }

/**
 * 두 모델 비교: 실제로 수행한 중량에서 각 모델이 예측했을 RPE와 실제 RPE를 비교한다.
 * - 수행하지 않은 모델 추천 중량의 RPE를 관측값처럼 만들지 않는다
 * - 목표 범위 적중률은 그 모델의 추천 중량을 실제로 따른 세션만 센다
 * - 과중량 추천: 추천 중량이, 실제 기록에서 역산한 "목표 상단 RPE 중량"보다 무거웠던 비율(추정)
 */
export const compareBackoffModels = (obs: CompareObservation[]): CompareResult => {
  const rows: CompareRow[] = [];
  const over = { A: [] as boolean[], B: [] as boolean[] };
  const hit = { A: [] as boolean[], B: [] as boolean[] };
  for (const o of obs) {
    const e = conservativeE1RM(o.topWeight, o.topReps, o.topRpe);
    const predA = o.storedPredA ?? predictRPEAtLoad(e, o.kPrev, o.load, o.reps);
    const recB = o.ratioB ? roundLoad(o.topWeight * o.ratioB, o.step, 'floor') : null;
    const predB = o.storedPredB !== undefined ? o.storedPredB : o.ratioB ? predictRPEJoey(o.topWeight, o.ratioB, o.reps, o.targetRpe, o.load, o.reps) : null;
    const tol = o.step / 2 + 1e-6;
    const followedA = o.recA !== null && Math.abs(o.load - o.recA) < tol;
    const followedB = recB !== null && Math.abs(o.load - recB) < tol;
    const safe = loadForTarget(impliedE1RM(o.load, o.reps, o.rpe), o.reps, o.targetMax);
    if (o.recA !== null) over.A.push(o.recA > safe + 1e-6);
    if (recB !== null) over.B.push(recB > safe + 1e-6);
    const inRange = o.rpe >= o.targetMin - 1e-6 && o.rpe <= o.targetMax + 1e-6;
    if (followedA) hit.A.push(inRange);
    if (followedB) hit.B.push(inRange);
    rows.push({ id: o.id, date: o.date, actual: o.rpe, predA, predB, recA: o.recA, recB, followedA, followedB });
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const rate = (xs: boolean[]) => (xs.length ? xs.filter(Boolean).length / xs.length : null);
  const metrics = (errs: number[], h: boolean[], ov: boolean[]): ModelMetrics => ({
    n: errs.length, mae: mean(errs.map(Math.abs)), bias: mean(errs), hitRate: rate(h), hitN: h.length, overRate: rate(ov), overN: ov.length,
  });
  return {
    version: COMPARE_VERSION, rows,
    A: metrics(rows.map((r) => r.actual - r.predA), hit.A, over.A),
    B: metrics(rows.filter((r) => r.predB !== null).map((r) => r.actual - (r.predB as number)), hit.B, over.B),
  };
};
