// Backoff 분석: 모델 A/B 비교, 세션별 지표, 훈련 적응도(자기평가 vs 기록), 정책 설정 변경
import type { BackoffPolicySettings, Db, Patch, ToleranceLevel, TrainingProfile } from '../domain/types';
import { BACKOFF_CAP_RANGE, BACKOFF_TARGET_RANGE } from '../domain/defaults';
import { compareBackoffModels, CompareObservation, CompareResult, predictRPEAtLoad } from '../engine/backoffPolicy';
import { conservativeE1RM } from '../engine/e1rm';
import { fail } from './ctx';
import { backoffSessions, bpSettings, BoSession, driftStreak } from './backoffPolicy';
import { coefficientEvaluation } from './learning';
import { stepOf } from './recommend';

export const BACKOFF_LIFTS = ['comp_squat', 'comp_bench', 'conv_dl', 'comp_sumo'] as const;

interface StoredComparison { predA?: number | null; predB?: number | null; recA?: number; recB?: number | null }

/** 운동 하나의 모델 비교. 정상 수행한 첫 Backoff만 쓰고(이상 태그·Top 없음 제외), 저장된 예측값이 있으면 그 값을 쓴다 */
export const modelComparison = (db: Db, exerciseId: string): { result: CompareResult; sessions: BoSession[] } => {
  const sessions = backoffSessions(db, exerciseId);
  const ex = db.exercises[exerciseId];
  const bp = bpSettings(db);
  const ev = coefficientEvaluation(db, exerciseId);
  const kPrevOf = new Map(ev.rows.map((r) => [r.id, r.kPrev]));
  const obs: CompareObservation[] = [];
  for (const s of sessions) {
    const t = s.top; const f = s.rows[0];
    if (!t || t.weight === null || t.reps === undefined || t.rpe === undefined || !f || f.weight === null || !f.reps || f.rpe === undefined || f.flags.length || t.flags.length) continue;
    const firstPerf = Object.values(db.performed).find((p) => !p.deleted && p.instanceId === s.instanceId && p.type === 'backoff' && p.plannedSetId !== null && p.weight === f.weight && p.rpe === f.rpe);
    const rec = firstPerf?.recommendationId ? db.recs[firstPerf.recommendationId] : undefined;
    const cmp = (rec?.inputs as { comparison?: StoredComparison } | undefined)?.comparison;
    const ps = firstPerf?.plannedSetId ? db.plannedSets[firstPerf.plannedSetId] : undefined;
    const target = s.policy ? { targetRpe: s.policy.targetRpe, targetMin: s.policy.min, targetMax: s.policy.max }
      : { targetRpe: ps?.targetRpe ?? 7, targetMin: ps?.targetRpe ?? 7, targetMax: ps?.targetRpeMax ?? ps?.targetRpe ?? 7 };
    obs.push({
      id: s.instanceId, date: s.date, topWeight: t.weight, topReps: t.reps, topRpe: t.rpe, kPrev: kPrevOf.get(`k:${s.instanceId}`) ?? 1,
      load: f.weight, reps: f.reps, rpe: f.rpe, ...target,
      recA: rec && (rec.kind === 'backoff') ? (rec.roundedLoad ?? null) : null,
      // Model B 비율: 당시 저장된 값이 있으면 그 값, 없으면 지금 설정(비교 모델이라 소급 계산 허용)
      ratioB: s.policy ? s.policy.joeyRatio : bp.joeyRatio[exerciseId] ?? null,
      step: ex ? stepOf(db, ex) : 2.5,
      ...(cmp?.predA != null ? { storedPredA: cmp.predA } : {}),
      ...(cmp && 'predB' in cmp ? { storedPredB: cmp.predB ?? null } : {}),
    });
  }
  return { result: compareBackoffModels(obs), sessions };
};

export interface BackoffSummary {
  exerciseId: string;
  sessions: BoSession[];
  comparison: CompareResult;
  /** 최근 연속 Drift 경고 세션 수와 검토 메시지 */
  streak: number;
  review: string | null;
}

export const backoffSummary = (db: Db, exerciseId: string): BackoffSummary => {
  const { result, sessions } = modelComparison(db, exerciseId);
  const streak = driftStreak(sessions);
  const need = bpSettings(db).fatigue.streak;
  return {
    exerciseId, sessions, comparison: result, streak,
    review: streak >= need ? `최근 ${streak}회 연속 같은 중량에서 RPE가 크게 올랐습니다. Backoff 세트 수나 시작 중량(비율 상한)을 검토해 보세요. 자동으로 바꾸지는 않습니다` : null,
  };
};

const level = (v: number | null, hi: number, mid: number, higherIsBetter: boolean): ToleranceLevel => {
  if (v === null) return 'unknown';
  if (higherIsBetter) return v >= hi ? 'high' : v >= mid ? 'medium' : 'low';
  return v <= hi ? 'high' : v <= mid ? 'medium' : 'low';
};

export interface ProfileEvidence { key: keyof TrainingProfile; label: string; data: ToleranceLevel; n: number; value: number | null; note: string }

/**
 * 기록으로 본 훈련 적응도(관측 3회 미만이면 unknown). 자기평가와 맞는지 보는 용도이며 계산계수에 곱하지 않는다.
 * - Volume: 같은 중량 Backoff의 세트당 평균 RPE 상승(작을수록 높음)
 * - Intensity: 첫 Backoff 실제 RPE − 기본 RTS(k=1) 예측(작을수록 Top 이후 수행 능력 유지)
 * - Technical: Backoff 세트 중 기술·ROM 태그 비율(작을수록 높음)
 */
export const profileEvidence = (db: Db): ProfileEvidence[] => {
  const all = BACKOFF_LIFTS.flatMap((id) => backoffSessions(db, id));
  const per = all.filter((s) => s.fatigue.drift.comparable).map((s) => s.fatigue.drift.perSet as number);
  const gaps: number[] = [];
  for (const s of all) {
    const t = s.top; const f = s.rows[0];
    if (!t || t.weight === null || t.reps === undefined || t.rpe === undefined || !f || f.weight === null || !f.reps || f.rpe === undefined || f.flags.length) continue;
    try { gaps.push(f.rpe - predictRPEAtLoad(conservativeE1RM(t.weight, t.reps, t.rpe), 1, f.weight, f.reps)); } catch { /* 계산 불가 기록 */ }
  }
  const rows = all.flatMap((s) => s.rows.filter((r) => r.weight !== null));
  const tech = rows.filter((r) => r.flags.includes('technique_breakdown') || r.flags.includes('range_of_motion_changed')).length;
  const mean = (xs: number[]) => (xs.length >= 3 ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const techRate = rows.length >= 8 ? tech / rows.length : null;
  return [
    { key: 'volume', label: 'Volume Tolerance', data: level(mean(per), 0.34, 0.67, false), n: per.length, value: mean(per), note: '같은 중량 Backoff의 세트당 RPE 상승' },
    { key: 'intensity', label: 'Intensity Tolerance', data: level(mean(gaps), 0.25, 0.75, false), n: gaps.length, value: mean(gaps), note: '첫 Backoff 실제 RPE − 기본 RTS 예측' },
    { key: 'technical', label: 'Technical Consistency', data: level(techRate, 0.05, 0.15, false), n: rows.length, value: techRate, note: '기술·ROM 태그가 붙은 Backoff 세트 비율' },
  ];
};

/** 정책 설정 변경(범위 검사). 이미 기록한 세션의 처방은 바뀌지 않는다 */
export const updateBackoffPolicy = (db: Db, change: Partial<Omit<BackoffPolicySettings, 'fatigue'>> & { fatigue?: Partial<BackoffPolicySettings['fatigue']> }): Patch => {
  const cur = bpSettings(db);
  const next: BackoffPolicySettings = {
    enabled: change.enabled ?? cur.enabled, targetRpe: change.targetRpe ?? cur.targetRpe,
    ratioCap: { ...cur.ratioCap, ...change.ratioCap }, joeyRatio: { ...cur.joeyRatio, ...change.joeyRatio }, fatigue: { ...cur.fatigue, ...change.fatigue },
  };
  if (!(next.targetRpe >= 5 && next.targetRpe <= 7.5)) fail('Backoff 목표 RPE는 5~7.5 사이로 정하세요');
  for (const [id, v] of Object.entries(next.ratioCap)) {
    const [lo, hi] = BACKOFF_CAP_RANGE[id] ?? [0.85, 0.97];
    if (!(v >= lo - 1e-9 && v <= hi + 1e-9)) fail(`${db.exercises[id]?.name ?? id} 비율 상한은 ${Math.round(lo * 100)}~${Math.round(hi * 100)}% 범위입니다`);
  }
  for (const v of Object.values(next.joeyRatio)) if (v !== null && !(v >= 0.8 && v <= 0.97)) fail('비교 모델 비율은 80~97% 범위입니다');
  if (!(next.fatigue.lastRpeMax >= 7 && next.fatigue.lastRpeMax <= 9.5) || !(next.fatigue.driftWarn >= 0.5 && next.fatigue.driftWarn <= 4) || !(next.fatigue.streak >= 1 && next.fatigue.streak <= 5)) fail('피로 경고 값을 확인하세요');
  return { settings: { backoffPolicy: next } };
};

export const TARGET_LABEL = `${BACKOFF_TARGET_RANGE[0]}~${BACKOFF_TARGET_RANGE[1]}`;
