// Comp SBD Backoff 정책 적용 여부·세션별 Backoff 기록 정리(읽기 전용)
import type { BackoffPolicySettings, Db, ISODate, PerformedSet, PlannedSet } from '../domain/types';
import { BACKOFF_LATER_RANGE, BACKOFF_TARGET_RANGE, DEFAULT_BACKOFF_POLICY } from '../domain/defaults';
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
  // 체감 4단계 처방은 자체 규칙(band)으로 백오프를 정한다
  if (!inst || inst.model !== 'top_backoff' || inst.deload || inst.scheme === 'band') return null;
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

/**
 * 화면용: 정책이 적용되는 첫 Backoff는 @6~6.5, 그 뒤 세트는 자연 상승을 허용해 @6.5~8(Conventional @6.5~7.5)로 보여 준다.
 * 상한(rpeCap 8)은 목표가 아니라 허용 한계. 저장된 계획은 바꾸지 않는다.
 */
export const withPolicyTarget = (db: Db, s: PlannedSet): PlannedSet => {
  if (s.type !== 'backoff') return s;
  const p = policyFor(db, s.instanceId);
  if (!p) return s;
  const first = Object.values(db.plannedSets).filter((x) => x.instanceId === s.instanceId && x.type === 'backoff' && x.status !== 'removed').sort((a, b) => a.index - b.index)[0];
  if (!first || first.id === s.id) return { ...s, targetRpe: p.min, targetRpeMax: p.max };
  const later = BACKOFF_LATER_RANGE[s.exerciseId] ?? [p.max, db.plannedSets[s.id]?.rpeCap ?? s.rpeCap];
  if (mergedSecondComp(db, s.instanceId)) {
    // 합친 날 두 번째 주종목: 뒤쪽 세트 상한 −0.5(첫 백오프 목표는 중량 기준이라 그대로)
    const hi = Math.max(later[0], later[1] - MERGE_SECOND_RPE_DROP);
    // 원본 상한에서 계산해 여러 번 적용해도 같은 값(멱등)
    return { ...s, targetRpe: Math.min(later[0], hi), targetRpeMax: hi, rpeCap: (db.plannedSets[s.id]?.rpeCap ?? s.rpeCap) - MERGE_SECOND_RPE_DROP };
  }
  return { ...s, targetRpe: later[0], targetRpeMax: later[1] };
};

export const MERGE_SECOND_RPE_DROP = 0.5;
/** 합친 날 두 번째 주종목의 첫 백오프가 이 값을 넘으면 1세트 더 줄이기 안내 */
export const MERGE_SECOND_FIRST_LIMIT = 7;

/**
 * 합친 날(다른 날 세트가 들어왔거나 이 운동이 옮겨진 날)에 주종목이 2개 이상이고, 이 운동이 두 번째 이후인지.
 * 순서는 합치기에서 정한 수행 순서(order)를 따른다.
 */
export const mergedSecondComp = (db: Db, instanceId: string): boolean => {
  const inst = db.instances[instanceId];
  if (!inst || db.exercises[inst.exerciseId]?.role !== 'comp' || !scheduleAltered(db, instanceId)) return false;
  const live = (iid: string) => Object.values(db.plannedSets).filter((s) => s.instanceId === iid && s.status !== 'removed' && s.status !== 'excused');
  const date = live(instanceId)[0]?.plannedDate;
  if (!date) return false;
  const comps = new Set(Object.values(db.plannedSets).filter((s) => s.track === 'pb' && s.plannedDate === date && s.status !== 'removed' && s.status !== 'excused'
    && db.exercises[s.exerciseId]?.role === 'comp').map((s) => s.instanceId));
  return [...comps].some((iid) => iid !== instanceId && (db.instances[iid]?.order ?? 0) < inst.order);
};

const EQUIP = ['equipment_failure', 'grip_slip', 'j_cup_collision'];
const TECH = ['technique_breakdown', 'range_of_motion_changed'];

/**
 * 한 세션의 Backoff 과부하(Top 판정과 별개). 정상 기술로 반복 미달, RPE가 상한 초과, 피로로 남은 세트 조기 종료 중 하나.
 * 장비 문제·기술 태그 세트는 과부하로 세지 않고, 통증·일정 변경·디로드 세션은 판정에서 뺀다(excluded).
 */
/**
 * 일정 변경 영향을 받은 세션: 이 운동 세트가 다른 날로 옮겨졌거나, 같은 날에 다른 날 세트가 합쳐져 들어왔다.
 * 피로가 섞이므로 과부하 판정·RPE drift 비교에서 뺀다(중량 진행 판단은 그대로).
 */
export const scheduleAltered = (db: Db, instanceId: string): boolean => {
  const own = Object.values(db.plannedSets).filter((s) => s.instanceId === instanceId && s.status !== 'removed');
  if (own.some((s) => s.plannedDate !== s.originalDate)) return true;
  const dates = new Set(own.map((s) => s.plannedDate));
  return Object.values(db.plannedSets).some((s) => s.track === 'pb' && s.status !== 'removed' && s.status !== 'excused' && dates.has(s.plannedDate) && s.plannedDate !== s.originalDate);
};

export const sessionOverload = (db: Db, instanceId: string): { overload: boolean; reasons: string[]; excluded?: string } => {
  const inst = db.instances[instanceId];
  if (!inst) return { overload: false, reasons: [], excluded: '처방 없음' };
  if (inst.deload) return { overload: false, reasons: [], excluded: '디로드 세션' };
  const planned = Object.values(db.plannedSets).filter((s) => s.instanceId === instanceId && s.type === 'backoff');
  if (scheduleAltered(db, instanceId)) return { overload: false, reasons: [], excluded: '일정 변경(이동·병합)된 세션' };
  const bos = live(db, (p) => p.instanceId === instanceId && p.type === 'backoff' && p.plannedSetId !== null);
  if (bos.some((p) => p.flags.includes('pain'))) return { overload: false, reasons: [], excluded: '통증 표시(근력 실패와 따로 관리)' };
  const cap = planned[0]?.rpeCap ?? 8;
  const target = planned[0]?.reps;
  const reasons: string[] = [];
  const counted = bos.filter((p) => !p.flags.some((f) => EQUIP.includes(f)));
  if (target !== undefined && counted.some((p) => p.reps !== undefined && p.reps < target && !p.flags.some((f) => TECH.includes(f)))) reasons.push(`Backoff 목표 ${target}회 미달`);
  const over = counted.filter((p) => p.rpe !== undefined && p.rpe > cap);
  if (over.length) reasons.push(`Backoff RPE ${Math.max(...over.map((p) => p.rpe as number))} > ${cap}`);
  if (planned.some((s) => s.status === 'skipped_by_autoregulation')) reasons.push('피로로 남은 Backoff 조기 종료');
  return { overload: reasons.length > 0, reasons };
};

/** 과부하 판정과 같은 운동 최근 연속 횟수(판정에서 뺀 세션은 건너뜀). holdLoad = 유지 선택 시 Top 중량 */
export const overloadDecision = (db: Db, instanceId: string, holdLoad: number | null): { overload: boolean; reasons: string[]; streak: number; holdLoad: number | null; excluded?: string } => {
  const cur = sessionOverload(db, instanceId);
  const inst = db.instances[instanceId];
  if (!cur.overload) return { ...cur, streak: 0, holdLoad: null };
  const date = inst.originalDate;
  const prev = Object.values(db.instances)
    .filter((i) => i.id !== instanceId && i.exerciseId === inst.exerciseId && i.model === 'top_backoff' && i.originalDate < date)
    .filter((i) => live(db, (p) => p.instanceId === i.id && p.type === 'backoff').length > 0)
    .sort((a, b) => b.originalDate.localeCompare(a.originalDate));
  let streak = 1;
  for (const i of prev) {
    const o = sessionOverload(db, i.id);
    if (o.excluded) continue;
    if (!o.overload) break;
    streak += 1;
  }
  return { ...cur, streak, holdLoad: streak >= 2 ? holdLoad : null };
};

export interface BoRow {
  setNo: number;
  weight: number | null;
  reps?: number;
  rpe?: number;
  /** 직전 세트(Top 포함) 기록 후 지난 시간(초). 세트 수행 시간이 포함된 근사값 */
  restSec: number | null;
  /** 타이머로 기록한 실제 휴식(초). 없으면 null */
  restSeconds: number | null;
  quality?: string;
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
        setNo: i + 1, weight: p.weight, reps: p.reps, rpe: p.rpe, restSeconds: p.restSeconds ?? null, quality: p.quality,
        restSec: prev ? Math.round((Date.parse(p.performedAt) - Date.parse(prev.performedAt)) / 1000) : null,
        weightChanged: i > 0 && p.weight !== bos[i - 1].weight, flags: p.flags,
        endReason: p.flags.length ? '이상 태그' : short ? '반복 미달' : ps?.status === 'done' ? '완료' : '기록',
      };
    });
    const stopped = plannedBo.filter((s) => s.status === 'skipped_by_autoregulation' || s.status === 'skipped');
    for (const s of stopped) rows.push({ setNo: rows.length + 1, weight: null, restSec: null, restSeconds: null, weightChanged: false, flags: [], endReason: s.status === 'skipped_by_autoregulation' ? '조기 종료' : '건너뜀' });
    const first = bos[0];
    const policy = (first.recommendationId ? db.recs[first.recommendationId]?.inputs as { policy?: PolicySnapshot } | undefined : undefined)?.policy ?? null;
    out.push({
      instanceId: inst.id, date: first.sessionDate, top, rows, planned: plannedBo.length,
      fatigue: evaluateBackoffFatigue(bos.map((p) => ({ weight: p.weight, reps: p.reps, rpe: p.rpe, flags: p.flags, restSeconds: p.restSeconds ?? null })), bp.fatigue),
      ratio: top?.weight && first.weight !== null ? first.weight / top.weight : null,
      policy, targetReps,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.instanceId.localeCompare(b.instanceId));
};

/** 지난 세션들의 세트당 평균 RPE 상승폭(같은 중량·반복 세션만, 최근 5회) */
export const driftHistory = (db: Db, exerciseId: string, beforeDate: ISODate): { perSet: number; n: number } | null => {
  const xs = backoffSessions(db, exerciseId).filter((s) => s.date < beforeDate && s.fatigue.drift.comparable && !scheduleAltered(db, s.instanceId)).slice(-5).map((s) => s.fatigue.drift.perSet as number);
  return xs.length ? { perSet: xs.reduce((a, b) => a + b, 0) / xs.length, n: xs.length } : null;
};

/** 같은 운동에서 최근 연속으로 Drift 경고가 난 세션 수 */
export const driftStreak = (sessions: BoSession[]): number => {
  let n = 0;
  for (let i = sessions.length - 1; i >= 0; i -= 1) { if (sessions[i].fatigue.highDrift) n += 1; else break; }
  return n;
};
