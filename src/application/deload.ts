// 디로드: 트리거 판정용 데이터 수집, 제안 상태, 적용·취소
import type { Db, DeloadPeriod, ISODate, Patch, PerformedSet, PlannedSet, PrescriptionInstance } from '../domain/types';
import { DELOAD, deloadSetCount, detectDeload, DeloadTrigger, LiftPoint, PainSession, TopPoint } from '../engine/deload';
import { conservativeE1RM, validateSetInput } from '../engine/e1rm';
import { addDays } from '../engine/dates';
import { Ctx, fail } from './ctx';

const live = (db: Db) => Object.values(db.performed).filter((p) => !p.deleted && p.type !== 'warmup');
const isDeloadSet = (db: Db, p: PerformedSet) => !!(p.instanceId && db.instances[p.instanceId]?.deload);

/** 메인 리프트(대회 종목·Strength)별 세션의 Top Set 보수적 e1RM. 이상 태그·보조·디로드 기록은 뺀다 */
export const mainLiftSeries = (db: Db): Record<string, LiftPoint[]> => {
  const out: Record<string, LiftPoint[]> = {};
  for (const p of live(db)) {
    const ex = db.exercises[p.exerciseId];
    if (!ex || (ex.role !== 'comp' && ex.role !== 'strength')) continue;
    if (p.type !== 'top' || p.weight === null || p.reps === undefined || p.rpe === undefined || p.assist) continue;
    if (p.flags.some((f) => f !== 'merged_session') || isDeloadSet(db, p)) continue;
    const sys = p.weight + (ex.loadMode === 'bodyweight_plus' ? p.bodyweight ?? db.settings.bodyweight ?? 0 : 0);
    if (validateSetInput(sys, p.reps, p.rpe).length) continue;
    (out[ex.id] ??= []).push({ date: p.sessionDate, e1rm: conservativeE1RM(sys, p.reps, p.rpe) });
  }
  // 같은 날 여러 Top이면 높은 값 하나
  for (const id of Object.keys(out)) {
    const best = new Map<string, number>();
    for (const x of out[id]) best.set(x.date, Math.max(best.get(x.date) ?? 0, x.e1rm));
    out[id] = [...best.entries()].map(([date, e1rm]) => ({ date, e1rm }));
  }
  return out;
};

/** 운동별 세션 단위 통증 태그 유무 */
export const painSessions = (db: Db): Record<string, PainSession[]> => {
  const out: Record<string, Map<string, boolean>> = {};
  for (const p of live(db)) {
    if (!db.exercises[p.exerciseId] || db.exercises[p.exerciseId].role === 'arm') continue;
    const m = (out[p.exerciseId] ??= new Map());
    m.set(p.sessionDate, (m.get(p.sessionDate) ?? false) || p.flags.includes('pain'));
  }
  return Object.fromEntries(Object.entries(out).map(([id, m]) => [id, [...m.entries()].map(([date, pain]) => ({ date, pain }))]));
};

const lastDeloadEnd = (db: Db): ISODate | null => {
  const d = db.settings.deload;
  const ends = [...(d?.history ?? []).map((h) => h.to), ...(d?.active ? [d.active.to] : [])].sort();
  return ends[ends.length - 1] ?? null;
};

const sigOf = (ts: DeloadTrigger[]) => ts.map((t) => (t.kind === 'pain' ? `pain:${t.exerciseId}:${t.dates.join(',')}`
  : t.kind === 'stall' ? `stall:${t.exerciseId}:${t.dates.join(',')}`
  : t.kind === 'periodic' ? `periodic:${t.since}`
  : `drop:${t.lifts.map((l) => `${l.exerciseId}@${l.date}`).join(',')}`)).sort().join('|');

/** 체감 4단계 메인 리프트의 세션별 Top 판정(힘듦 이상·반복 미달이면 유지·감소) */
export const bandTopSeries = (db: Db): Record<string, TopPoint[]> => {
  const out: Record<string, TopPoint[]> = {};
  for (const p of live(db)) {
    if (p.type !== 'top' || !p.instanceId || p.rpe === undefined) continue;
    const inst = db.instances[p.instanceId];
    if (!inst || inst.scheme !== 'band' || inst.deload) continue;
    const target = Object.values(db.plannedSets).find((x) => x.id === p.plannedSetId)?.reps ?? p.reps ?? 0;
    (out[p.exerciseId] ??= []).push({ date: p.sessionDate, held: p.rpe >= 8.5 || (p.reps ?? 0) < target });
  }
  return out;
};

export interface DeloadState {
  /** 지금 적용 중인 디로드(오늘이 기간 안일 때) */
  active: DeloadPeriod | null;
  /** 새로 보여 줄 제안(적용 중이거나 넘긴 제안이면 비어 있음) */
  triggers: DeloadTrigger[];
  sig: string;
}

export const deloadState = (db: Db, today: ISODate): DeloadState => {
  const a = db.settings.deload?.active;
  const active = a && a.from <= today && today <= a.to ? { from: a.from, to: a.to, appliedAt: a.appliedAt, reason: a.reason } : null;
  if (active || (a && today < a.from)) return { active: active ?? { from: a!.from, to: a!.to, appliedAt: a!.appliedAt, reason: a!.reason }, triggers: [], sig: '' };
  const triggers = detectDeload({ pain: painSessions(db), lifts: mainLiftSeries(db), today, lastDeloadEnd: lastDeloadEnd(db), tops: bandTopSeries(db), bandStart: db.settings.bandStart ?? null });
  const sig = sigOf(triggers);
  return { active: null, triggers: sig && sig === db.settings.deload?.dismissedSig ? [] : triggers, sig };
};

export const triggerText = (db: Db, t: DeloadTrigger): string => t.kind === 'pain'
  ? `${db.exercises[t.exerciseId]?.name ?? t.exerciseId}: 최근 두 세션 연속 통증 태그`
  : t.kind === 'stall' ? `${db.exercises[t.exerciseId]?.name ?? t.exerciseId}: Top이 2주 연속 유지·감소(힘듦 이상 또는 반복 미달)`
  : t.kind === 'periodic' ? `정기 디로드: 마지막 디로드(또는 루틴 시작) 뒤 ${t.weeks}주`
  : `성과 하락: ${t.lifts.map((l) => `${db.exercises[l.exerciseId]?.name ?? l.exerciseId} e1RM ${l.latest.toFixed(1)}kg(3주 최고 ${l.peak.toFixed(1)}kg, −${l.dropPct}%)`).join(', ')}`;

/**
 * 디로드 적용: 시작일부터 7일 동안 아직 손대지 않은 파워빌딩 처방을 조정한다.
 * 메인(Top+Backoff): Top은 @6~6.5(상한 7), Backoff는 절반·@6.5~7. 그 외: 세트 절반·@6.5~7(상한 7).
 * 운동 빈도·종목은 그대로이고, 추천 중량은 평소의 90%. ARM은 바꾸지 않는다.
 */
export const applyDeload = (db: Db, ctx: Ctx, reason: string, from?: ISODate): Patch => {
  const cur = db.settings.deload?.active;
  if (cur && cur.to >= ctx.today) fail('이미 디로드 기간입니다');
  const startedToday = Object.values(db.performed).some((p) => !p.deleted && p.sessionDate === ctx.today && p.instanceId && db.instances[p.instanceId]?.track === 'pb');
  const start = from ?? (startedToday ? addDays(ctx.today, 1) : ctx.today);
  const end = addDays(start, DELOAD.days - 1);
  const touched = new Set(Object.values(db.performed).filter((p) => !p.deleted && p.instanceId).map((p) => p.instanceId as string));
  const byInst = new Map<string, PlannedSet[]>();
  for (const s of Object.values(db.plannedSets)) {
    if (s.track !== 'pb' || s.plannedDate < start || s.plannedDate > end || s.status !== 'planned' || touched.has(s.instanceId)) continue;
    byInst.set(s.instanceId, [...(byInst.get(s.instanceId) ?? []), s]);
  }
  const instances: PrescriptionInstance[] = [];
  const plannedSets: PlannedSet[] = [];
  const before = { plannedSets: [] as PlannedSet[], instances: [] as PrescriptionInstance[] };
  for (const iid of byInst.keys()) {
    const inst = db.instances[iid];
    if (!inst || inst.deload) continue;
    // 처방 전체가 아직 그대로인 경우만(일부만 남은 처방은 건드리지 않음)
    const all = Object.values(db.plannedSets).filter((s) => s.instanceId === iid);
    if (all.some((s) => s.status !== 'planned')) continue;
    before.instances.push(inst);
    before.plannedSets.push(...all);
    instances.push({ ...inst, deload: true, rev: inst.rev + 1 });
    const sorted = [...all].sort((a, b) => a.index - b.index);
    const top = sorted.filter((s) => s.type === 'top');
    const rest = sorted.filter((s) => s.type !== 'top');
    const keep = deloadSetCount(rest.length);
    // 체감 4단계 처방은 Top 없이 백오프만(세트 절반, 평소의 90%)
    for (const s of top) plannedSets.push(inst.scheme === 'band'
      ? { ...s, status: 'removed', statusReason: '디로드: Top 없이 백오프만', rev: s.rev + 1 }
      : { ...s, targetRpe: DELOAD.mainTopRpe, targetRpeMax: DELOAD.mainTopRpeMax, rpeCap: DELOAD.mainCap, rev: s.rev + 1 });
    rest.forEach((s, i) => plannedSets.push(i < keep
      ? { ...s, targetRpe: DELOAD.accRpe, targetRpeMax: DELOAD.accRpeMax, rpeCap: DELOAD.accCap, rev: s.rev + 1 }
      : { ...s, status: 'removed', statusReason: '디로드: 세트 절반', rev: s.rev + 1 }));
  }
  if (!instances.length) fail('디로드로 조정할 남은 계획이 없습니다');
  const history = [...(db.settings.deload?.history ?? []), ...(cur ? [{ from: cur.from, to: cur.to, appliedAt: cur.appliedAt, reason: cur.reason }] : [])];
  return {
    put: { instances, plannedSets },
    settings: { deload: { ...db.settings.deload, history, active: { from: start, to: end, appliedAt: ctx.now, reason, before } } },
  };
};

/** 디로드 취소: 아직 손대지 않은 처방만 원래대로 되돌린다(이미 한 세트는 그대로) */
export const cancelDeload = (db: Db): Patch => {
  const a = db.settings.deload?.active ?? fail('적용 중인 디로드가 없습니다');
  const touched = new Set(Object.values(db.performed).filter((p) => !p.deleted && p.instanceId).map((p) => p.instanceId as string));
  const instances = a.before.instances.filter((i) => db.instances[i.id] && !touched.has(i.id)).map((i) => ({ ...i, rev: db.instances[i.id].rev + 1 }));
  const ok = new Set(instances.map((i) => i.id));
  const plannedSets = a.before.plannedSets.filter((s) => ok.has(s.instanceId) && db.plannedSets[s.id]).map((s) => ({ ...s, rev: db.plannedSets[s.id].rev + 1 }));
  const { active: _drop, ...rest } = db.settings.deload ?? {};
  void _drop;
  return { put: { instances, plannedSets }, settings: { deload: rest } };
};

/** 디로드 처방의 추천 중량: 평소 추천의 90%(체중 운동은 체중 포함 하중 기준), 사용 가능한 단위로 내림 */
export const deloadLoad = (load: number, step: number, bodyweight?: number | null): number => {
  const bw = bodyweight ?? 0;
  const raw = Math.max(0, (load + bw) * DELOAD.loadPct - bw);
  return Math.round(Math.floor(raw / step + 1e-9) * step * 1000) / 1000;
};
