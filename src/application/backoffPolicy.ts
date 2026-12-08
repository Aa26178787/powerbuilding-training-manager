// Comp SBD Backoff 정책 적용 여부·세션별 Backoff 기록 정리(읽기 전용)
import type { BackoffPolicySettings, Db, ISODate, PerformedSet, PlannedSet } from '../domain/types';
import { BACKOFF_TARGET_RANGE, DEFAULT_BACKOFF_POLICY } from '../domain/defaults';
import { BACKOFF_POLICY_VERSION, evaluateBackoffFatigue, FatigueResult } from '../engine/backoffPolicy';

export const bpSettings = (db: Db): BackoffPolicySettings => {
  const s = db.settings.backoffPolicy;
  const d = DEFAULT_BACKOFF_POLICY;
  return {
    enabled: s?.enabled ?? d.enabled, targetRpe: s?.targetRpe ?? d.targetRpe,
    ratioCap: { ...d.ratioCap, ...s?.ratioCap }, joeyRatio: { ...d.joeyRatio, ...s?.joeyRatio }, fatigue: { ...d.fatigue, ...s?.fatigue },
  };
};

/** 기록 시점에 추천 스냅샷(rec.inputs.policy)으로 남기는 정책 값 */
export interface PolicySnapshot { version: string; targetRpe: number; min: number; max: number; capRatio: number; joeyRatio: number | null }
export interface ActivePolicy extends PolicySnapshot { fatigue: BackoffPolicySettings['fatigue']; locked: boolean }

const live = (db: Db, pred: (p: PerformedSet) => boolean) =>
  Object.values(db.performed).filter((p) => !p.deleted && pred(p)).sort((a, b) => a.performedAt.localeCompare(b.performedAt));

/**
 * 이 처방에 새 Backoff 정책을 쓰는지.
 * - 첫 Backoff를 이미 기록했으면 그때 저장한 정책을 따른다(정책이 없던 기록은 예전 규칙 그대로: 소급 변경 없음)
 * - 아직이면 설정이 켜져 있고, 비율 상한이 있는 운동(Comp SBD)의 Top+Backoff 처방이며, 디로드가 아닐 때
 */
export const policyFor = (db: Db, instanceId: string): ActivePolicy | null => {
  const inst = db.instances[instanceId];
  if (!inst || inst.model !== 'top_backoff' || inst.deload) return null;
  const bp = bpSettings(db);
  const firstBo = live(db, (p) => p.instanceId === instanceId && p.type === 'backoff' && p.plannedSetId !== null)[0];
  if (firstBo) {
    const snap = (firstBo.recommendationId ? db.recs[firstBo.recommendationId]?.inputs as { policy?: PolicySnapshot } | undefined : undefined)?.policy;
    return snap ? { ...snap, fatigue: bp.fatigue, locked: true } : null;
  }
  const cap = bp.ratioCap[inst.exerciseId];
  if (!bp.enabled || !cap) return null;
  return { version: BACKOFF_POLICY_VERSION, targetRpe: bp.targetRpe, min: BACKOFF_TARGET_RANGE[0], max: BACKOFF_TARGET_RANGE[1], capRatio: cap, joeyRatio: bp.joeyRatio[inst.exerciseId] ?? null, fatigue: bp.fatigue, locked: false };
};

/** 화면용: 정책이 적용되는 Backoff 세트는 목표 RPE를 6~6.5로 보여 준다(저장된 계획은 바꾸지 않음) */
export const withPolicyTarget = (db: Db, s: PlannedSet): PlannedSet => {
  if (s.type !== 'backoff') return s;
  const p = policyFor(db, s.instanceId);
  return p ? { ...s, targetRpe: p.min, targetRpeMax: p.max } : s;
};

export interface BoRow {
  setNo: number;
  weight: number | null;
  reps?: number;
  rpe?: number;
  /** 직전 세트(Top 포함) 기록 후 지난 시간(초). 세트 수행 시간이 포함된 근사값 */
  restSec: number | null;
  weightChanged: boolean;
  flags: string[];
  endReason: string;
}
export interface BoSession {
  instanceId: string;
  date: ISODate;
  top: PerformedSet | null;
  rows: BoRow[];
  planned: number;
  fatigue: FatigueResult;
  /** 첫 Backoff ÷ Top 중량 */
  ratio: number | null;
  policy: PolicySnapshot | null;
  targetReps: number | null;
}

/** 운동 하나의 Top+Backoff 세션 목록(날짜순). 디로드 처방은 뺀다 */
export const backoffSessions = (db: Db, exerciseId: string): BoSession[] => {
  const bp = bpSettings(db);
  const out: BoSession[] = [];
  for (const inst of Object.values(db.instances)) {
    if (inst.exerciseId !== exerciseId || inst.model !== 'top_backoff' || inst.deload) continue;
    const perf = live(db, (p) => p.instanceId === inst.id && p.plannedSetId !== null);
    const top = perf.find((p) => p.type === 'top') ?? null;
    const bos = perf.filter((p) => p.type === 'backoff');
    if (!bos.length) continue;
    const plannedBo = Object.values(db.plannedSets).filter((s) => s.instanceId === inst.id && s.type === 'backoff').sort((a, b) => a.index - b.index);
    const targetReps = plannedBo[0]?.reps ?? null;
    const rows: BoRow[] = bos.map((p, i) => {
      const prev = i === 0 ? top : bos[i - 1];
      const ps = p.plannedSetId ? db.plannedSets[p.plannedSetId] : undefined;
      const short = targetReps !== null && p.reps !== undefined && p.reps < targetReps;
      return {
        setNo: i + 1, weight: p.weight, reps: p.reps, rpe: p.rpe,
        restSec: prev ? Math.round((Date.parse(p.performedAt) - Date.parse(prev.performedAt)) / 1000) : null,
        weightChanged: i > 0 && p.weight !== bos[i - 1].weight, flags: p.flags,
        endReason: p.flags.length ? '이상 태그' : short ? '반복 미달' : ps?.status === 'done' ? '완료' : '기록',
      };
    });
    const stopped = plannedBo.filter((s) => s.status === 'skipped_by_autoregulation' || s.status === 'skipped');
    for (const s of stopped) rows.push({ setNo: rows.length + 1, weight: null, restSec: null, weightChanged: false, flags: [], endReason: s.status === 'skipped_by_autoregulation' ? '조기 종료' : '건너뜀' });
    const first = bos[0];
    const policy = (first.recommendationId ? db.recs[first.recommendationId]?.inputs as { policy?: PolicySnapshot } | undefined : undefined)?.policy ?? null;
    out.push({
      instanceId: inst.id, date: first.sessionDate, top, rows, planned: plannedBo.length,
      fatigue: evaluateBackoffFatigue(bos, bp.fatigue),
      ratio: top?.weight && first.weight !== null ? first.weight / top.weight : null,
      policy, targetReps,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.instanceId.localeCompare(b.instanceId));
};

/** 지난 세션들의 세트당 평균 RPE 상승폭(같은 중량·반복 세션만, 최근 5회) */
export const driftHistory = (db: Db, exerciseId: string, beforeDate: ISODate): { perSet: number; n: number } | null => {
  const xs = backoffSessions(db, exerciseId).filter((s) => s.date < beforeDate && s.fatigue.drift.comparable).slice(-5).map((s) => s.fatigue.drift.perSet as number);
  return xs.length ? { perSet: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length } : null;
};

/** 같은 운동에서 최근 연속으로 Drift 경고가 난 세션 수 */
export const driftStreak = (sessions: BoSession[]): number => {
  let n = 0;
  for (let i = sessions.length - 1; i >= 0; i -= 1) { if (sessions[i].fatigue.highDrift) n += 1; else break; }
  return n;
};
