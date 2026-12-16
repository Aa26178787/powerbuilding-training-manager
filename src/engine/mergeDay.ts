// 하루 합치기: 못 한 날(from)의 남은 세트를 같은 주의 다른 날(to)에 규칙대로 줄여서 붙인다. 순수 함수.
// 결과는 일반 일정 변경(SchedulePreview)과 같은 형식이라 승인·기록·취소를 그대로 쓴다.
//
// 구성 규칙
//  R1 주종목(Comp)은 최대 2개, 순서 스쿼트 → 벤치 → 데드. 두 번째 주종목은 백오프 1세트 줄임
//     (수행할 때도 두 번째 주종목은 뒤쪽 백오프 RPE 상한 −0.5, 첫 백오프 @7 초과면 1세트 더 줄이기 안내 — application/backoffPolicy)
//  R2 하체 주종목(스쿼트·데드)이 더해지면 하체 Variation·Strength(스쿼트·힌지 패턴)는 뺀다
//  R3 같은 패턴은 하나만(도착일 우선, 역할이 더 높은 쪽). 옮겨온 Variation·Strength는 1세트 줄임
//  R4 보조·코어는 그 주 다른 날에 같은 종목·패턴이 있으면 빼고, 남기면 최대 2세트
//  상한 본세트 20세트: 넘으면 코어 → 보조 뒤쪽부터 1세트씩
//  팔씨름: 옮겨온 날 종목은 빼고, 도착일은 첫 종목만
// 점수(낮을수록 좋음) = 잃는 세트 가중합(Comp 3, Variation·Strength 2, 보조 1, 코어 0.5, 팔씨름 0.25)
//   + 회복 감점(합치기로 새로 생긴 것만): 하체 Comp 앞뒤 24시간에 같은 하체 패턴 +10 → 후보 탈락,
//     스쿼트↔힌지 교차 주종목끼리 +7·그 외 +5, 스쿼트·데드 주종목 같은 날 +8
import type { Exercise, ISODate, PlannedSet, PrescriptionInstance, ScheduleWarning, SetPatch } from '../domain/types';
import { addDays, diffDays, fmtDateKo, weekDates, weekStart } from './dates';
import { buildDayPlan, PlanView, ruleWarnings, SchedulePreview } from './scheduleMerge';

export const MERGE_VERSION = 'merge-1.0.0';
export const MERGE_SET_CAP = 20;
export const MERGE_REASON = '합치기로 생략';
const LOWER = new Set(['squat', 'hinge']);
const SBD = ['squat', 'bench', 'hinge'];
const SQUAT_DL_SAME_DAY = 8;

export type MergeKind = 'comp' | 'strength' | 'variation' | 'accessory' | 'core' | 'arm';
const WEIGHT: Record<MergeKind, number> = { comp: 3, strength: 2, variation: 2, accessory: 1, core: 0.5, arm: 0.25 };
const RANK: Record<MergeKind, number> = { comp: 0, strength: 1, variation: 1, accessory: 2, core: 3, arm: 4 };

export type MergeAction = 'keep' | 'reduce' | 'drop';
export interface MergeDecision {
  instanceId: string;
  name: string;
  side: 'from' | 'to';
  kind: MergeKind;
  pattern: string;
  action: MergeAction;
  before: number;
  after: number;
  reason: string;
  /** 사용자가 되살릴 수 있는지(생략·축소된 항목) */
  restorable: boolean;
}

export interface MergePlan {
  from: ISODate;
  to: ISODate;
  preview: SchedulePreview;
  decisions: MergeDecision[];
  score: number;
  lost: number;
  penalties: { message: string; points: number }[];
  /** 같은 하체 패턴을 24시간 안에 다시 하게 되는 후보(추천하지 않음) */
  blocked: boolean;
  totalSets: number;
  estMinutes: number;
}

const kindOf = (ex: Exercise | undefined, inst: PrescriptionInstance): MergeKind => {
  if (inst.track === 'arm' || ex?.role === 'arm') return 'arm';
  if (ex?.pattern === 'core') return 'core';
  return (ex?.role ?? 'accessory') as MergeKind;
};

interface Item {
  inst: PrescriptionInstance;
  ex: Exercise | undefined;
  kind: MergeKind;
  pattern: string;
  side: 'from' | 'to';
  open: PlannedSet[];
  keep: number;
  reason: string;
}

const isLive = (s: PlannedSet) => s.status !== 'removed' && s.status !== 'excused';

const itemsOn = (v: PlanView, date: ISODate, side: 'from' | 'to'): Item[] => {
  const byInst = new Map<string, PlannedSet[]>();
  for (const s of Object.values(v.plannedSets)) {
    if (s.plannedDate !== date || s.status !== 'planned') continue;
    byInst.set(s.instanceId, [...(byInst.get(s.instanceId) ?? []), s]);
  }
  return [...byInst.entries()].flatMap(([iid, sets]) => {
    const inst = v.instances[iid];
    if (!inst) return [];
    const ex = v.exercises[inst.exerciseId];
    const open = sets.sort((a, b) => a.index - b.index);
    return [{ inst, ex, kind: kindOf(ex, inst), pattern: ex?.pattern ?? 'other', side, open, keep: open.length, reason: '' }];
  }).sort((a, b) => a.inst.order - b.inst.order);
};

/** 세트당 시간(분): 기본 휴식 + 수행 1분 */
const restMin = (it: Item): number => {
  if (it.kind === 'arm') return 1.5;
  const sec = it.ex?.restSec ?? (it.kind === 'comp' ? (it.pattern === 'bench' ? 210 : 240) : it.kind === 'variation' ? 210 : it.kind === 'strength' ? 180 : 120);
  return sec / 60 + 1;
};

/** 백오프·마지막 세트부터 줄이기 위한 제거 순서 */
const dropOrder = (it: Item): PlannedSet[] => [...it.open].sort((a, b) => (a.type === 'top' ? -1 : 0) - (b.type === 'top' ? -1 : 0) || a.index - b.index).reverse();

export interface MergeOptions {
  /** 사용자가 되살린 운동(규칙과 관계없이 남은 세트를 모두 유지) */
  restore?: string[];
}

export const planMerge = (v: PlanView, from: ISODate, to: ISODate, opts: MergeOptions = {}): MergePlan => {
  const restore = new Set(opts.restore ?? []);
  const src = itemsOn(v, from, 'from');
  const dst = itemsOn(v, to, 'to');
  const errors: string[] = [];
  if (from === to) errors.push('같은 날짜로는 합칠 수 없습니다');
  if (!src.some((i) => i.kind !== 'arm')) errors.push('옮길 파워빌딩 세트가 없습니다');

  // 그 주의 나머지 날(합치는 두 날 제외)에 있는 운동·패턴: 이미 한 것과 예정 모두
  const others = weekDates(weekStart(from)).filter((d) => d !== from && d !== to);
  const restPat = new Set<string>();
  const restEx = new Set<string>();
  for (const s of Object.values(v.plannedSets)) {
    if (!others.includes(s.plannedDate) || !isLive(s) || s.track !== 'pb') continue;
    restEx.add(s.exerciseId);
    const p = v.exercises[s.exerciseId]?.pattern; if (p) restPat.add(p);
  }

  const kept: Item[] = [];
  const dropped: Item[] = [];
  const drop = (it: Item, reason: string) => { it.keep = 0; it.reason = reason; dropped.push(it); };
  const movedLowerComp = src.some((i) => i.kind === 'comp' && LOWER.has(i.pattern));

  // 도착일
  const dstArm = dst.filter((i) => i.kind === 'arm');
  for (const it of dst) {
    if (it.kind === 'arm') { if (it !== dstArm[0]) drop(it, '팔씨름은 첫 종목만'); else kept.push(it); continue; }
    if ((it.kind === 'variation' || it.kind === 'strength') && LOWER.has(it.pattern) && movedLowerComp) { drop(it, '하체 주종목이 더해져서(R2)'); continue; }
    kept.push(it);
  }
  // 옮겨오는 날
  for (const it of src) {
    if (it.kind === 'arm') { drop(it, '팔씨름은 도착일 첫 종목만'); continue; }
    if (it.kind === 'comp') { kept.push(it); continue; }
    const same = kept.find((k) => k.pattern === it.pattern && k.kind !== 'arm');
    if (same) {
      if (RANK[it.kind] < RANK[same.kind]) {
        kept.splice(kept.indexOf(same), 1); drop(same, `같은 패턴은 하나만(R3, ${it.inst.exerciseName} 유지)`);
      } else { drop(it, `같은 패턴은 하나만(R3, ${same.inst.exerciseName} 유지)`); continue; }
    }
    if ((it.kind === 'variation' || it.kind === 'strength') && LOWER.has(it.pattern) && kept.some((k) => k.kind === 'comp' && LOWER.has(k.pattern))) { drop(it, '하체 주종목과 같은 날(R2)'); continue; }
    if ((it.kind === 'accessory' || it.kind === 'core') && (restEx.has(it.inst.exerciseId) || restPat.has(it.pattern))) { drop(it, '이번 주 다른 날에 같은 운동·패턴이 있음(R4)'); continue; }
    if (it.kind === 'variation' || it.kind === 'strength') { if (it.open.length > 1) { it.keep = it.open.length - 1; it.reason = '옮겨온 Variation·Strength −1(R3)'; } }
    else if (it.open.length > 2) { it.keep = 2; it.reason = '옮겨온 보조는 최대 2세트(R4)'; }
    kept.push(it);
  }
  // R1: 주종목 최대 2개(3개 이상이면 옮겨온 쪽부터 뺀다)
  for (const it of [...kept].reverse()) {
    if (kept.filter((k) => k.kind === 'comp').length <= 2) break;
    if (it.kind === 'comp' && it.side === 'from') { kept.splice(kept.indexOf(it), 1); drop(it, '주종목은 하루 2개까지(R1)'); }
  }
  // 되살린 운동: 남은 세트 모두
  for (const it of [...dropped]) {
    if (!restore.has(it.inst.id)) continue;
    dropped.splice(dropped.indexOf(it), 1); it.keep = it.open.length; it.reason = '직접 되살림'; kept.push(it);
  }
  for (const it of kept) if (restore.has(it.inst.id) && it.keep < it.open.length) { it.keep = it.open.length; it.reason = '직접 되살림'; }

  // 순서: 스쿼트 → 벤치 → 데드(주종목), Strength·Variation, 보조, 코어, 팔씨름. 같은 순위는 도착일 먼저
  kept.sort((a, b) => RANK[a.kind] - RANK[b.kind]
    || (a.kind === 'comp' ? SBD.indexOf(a.pattern) - SBD.indexOf(b.pattern) : 0)
    || (a.side === b.side ? 0 : a.side === 'to' ? -1 : 1) || a.inst.order - b.inst.order);
  // R1: 하루에 주종목이 2개면 두 번째(스쿼트 → 벤치 → 데드 순)의 백오프 −1. 피로는 옮겨온 쪽이 아니라 두 번째 주종목에 쌓인다
  const comps = kept.filter((k) => k.kind === 'comp');
  if (comps.length >= 2) {
    const second = comps[1];
    if (second.open.some((s) => s.type === 'backoff') && !restore.has(second.inst.id)) { second.keep = second.open.length - 1; second.reason = '두 번째 주종목 백오프 −1(R1)'; }
  }
  // 세트 상한(팔씨름 제외)
  const pbSets = () => kept.filter((k) => k.kind !== 'arm').reduce((n, k) => n + k.keep, 0);
  for (const kind of ['core', 'accessory'] as MergeKind[]) {
    for (const it of [...kept].reverse()) {
      while (pbSets() > MERGE_SET_CAP && it.kind === kind && it.keep > 0 && !restore.has(it.inst.id)) {
        it.keep -= 1; it.reason = `하루 ${MERGE_SET_CAP}세트 상한`;
      }
    }
  }
  for (const it of [...kept]) if (it.keep === 0) { kept.splice(kept.indexOf(it), 1); dropped.push(it); }

  // 세트 변경
  const setPatches: SetPatch[] = [];
  const next: Record<string, PlannedSet> = { ...v.plannedSets };
  const patch = (s: PlannedSet, after: SetPatch['after']) => {
    const before: SetPatch['before'] = {};
    (Object.keys(after) as (keyof SetPatch['after'])[]).forEach((k) => { (before as Record<string, unknown>)[k] = s[k]; });
    setPatches.push({ id: s.id, before, after });
    next[s.id] = { ...s, ...after };
  };
  let lost = 0;
  for (const it of [...kept, ...dropped]) {
    const removeIds = new Set(dropOrder(it).slice(0, it.open.length - it.keep).map((s) => s.id));
    lost += WEIGHT[it.kind] * removeIds.size;
    for (const s of it.open) {
      if (removeIds.has(s.id)) patch(s, { status: 'removed', statusReason: MERGE_REASON });
      else if (it.side === 'from') patch(s, { plannedDate: to });
    }
  }
  const orderPatches = kept.map((it, idx) => ({ instanceId: it.inst.id, before: it.inst.order, after: idx * 10 })).filter((o) => o.before !== o.after);

  // 회복 감점: 도착일 앞뒤 하루의 하체 패턴(이미 한 것 포함). 원래 일정에도 있던 간격(예: 월 스쿼트 → 화 데드)은 빼고,
  // 합치기로 새로 생긴 것만 센다. 옮겨오는 날은 비게 되므로 합친 뒤에는 이웃에서 제외
  type Lite = { kind: MergeKind | string; pattern: string };
  const recovery = (items: Lite[], view: Record<string, PlannedSet>, skip: ISODate | null) => {
    const out: MergePlan['penalties'] = [];
    const lowerComp = items.filter((k) => k.kind === 'comp' && LOWER.has(k.pattern));
    const lower = items.filter((k) => ['comp', 'variation', 'strength'].includes(k.kind) && LOWER.has(k.pattern));
    for (const off of [-1, 1]) {
      const d = addDays(to, off);
      if (d === skip) continue;
      const nb = buildDayPlan(v, d, view).filter((g) => g.track === 'pb' && LOWER.has(g.pattern) && ['comp', 'variation', 'strength'].includes(g.role));
      for (const g of nb) {
        if (lowerComp.some((k) => k.pattern === g.pattern) || (g.role === 'comp' && lower.some((k) => k.pattern === g.pattern))) { out.push({ points: 10, message: `${fmtDateKo(d)} ${g.name}과(와) 24시간 간격(같은 하체 패턴)` }); continue; }
        // 교차: 주종목끼리(예: Comp 스쿼트 ↔ Comp 데드)는 7, 한쪽이 Variation이면 5
        if (g.role === 'comp' && lowerComp.some((k) => k.pattern !== g.pattern)) out.push({ points: 7, message: `${fmtDateKo(d)} ${g.name}과(와) 24시간 간격(스쿼트·힌지 주종목 교차)` });
        else if (lowerComp.some((k) => k.pattern !== g.pattern) || (g.role === 'comp' && lower.some((k) => k.pattern !== g.pattern))) out.push({ points: 5, message: `${fmtDateKo(d)} ${g.name}과(와) 24시간 간격(스쿼트·힌지 교차)` });
      }
    }
    if (lowerComp.length >= 2) out.push({ points: SQUAT_DL_SAME_DAY, message: '스쿼트와 데드리프트 주종목이 같은 날' });
    return out;
  };
  const baseline = new Set(recovery(dst, v.plannedSets, null).map((p) => p.message));
  const penalties = recovery(kept, next, from).filter((p) => !baseline.has(p.message));
  const dedup = penalties.filter((p, i) => penalties.findIndex((q) => q.message === p.message) === i);
  const blocked = dedup.some((p) => p.points >= 10);
  const score = Math.round((lost + dedup.reduce((n, p) => n + p.points, 0)) * 10) / 10;
  const totalSets = kept.filter((k) => k.kind !== 'arm').reduce((n, k) => n + k.keep, 0);
  // 본세트 × (휴식 + 1분) + 준비 세트(주종목 10분, Strength·Variation 5분)
  const warm = kept.reduce((n, k) => n + (k.kind === 'comp' ? 10 : k.kind === 'strength' || k.kind === 'variation' ? 5 : 0), 0);
  const estMinutes = Math.round((kept.reduce((n, k) => n + k.keep * restMin(k), 0) + warm) / 5) * 5;

  const decisions: MergeDecision[] = [...kept, ...dropped].map((it) => ({
    instanceId: it.inst.id, name: it.inst.exerciseName, side: it.side, kind: it.kind, pattern: it.pattern,
    action: it.keep === 0 ? 'drop' : it.keep < it.open.length ? 'reduce' : 'keep',
    before: it.open.length, after: it.keep, reason: it.reason, restorable: it.keep < it.open.length || restore.has(it.inst.id),
  }));

  const warnings: ScheduleWarning[] = errors.length ? [] : [
    ...dedup.map((p) => ({ code: 'merge_recovery', severity: (p.points >= 10 ? 'approval' : 'warn') as ScheduleWarning['severity'], date: to, message: p.message })),
    ...ruleWarnings(v, next, [to]).filter((w) => w.code !== 'duplicate_exercise'),
  ];
  const removedRequired = dropped.filter((d) => d.inst.required && d.side === 'to' && !restore.has(d.inst.id));
  if (removedRequired.length) warnings.push({ code: 'required_reduced', severity: 'approval', message: `필수 운동이 빠집니다: ${removedRequired.map((d) => d.inst.exerciseName).join(', ')}` });
  const before = buildDayPlan(v, to);
  const withOrder: PlanView = { ...v, instances: { ...v.instances, ...Object.fromEntries(orderPatches.map((o) => [o.instanceId, { ...v.instances[o.instanceId], order: o.after }])) } };
  const moved = setPatches.filter((p) => p.after.plannedDate !== undefined).length;
  const removed = setPatches.filter((p) => p.after.status === 'removed').length;
  const preview: SchedulePreview = {
    ok: !errors.length, errors, type: 'merge', setPatches, orderPatches,
    affected: [{ date: to, before, after: buildDayPlan(withOrder, to, next) }],
    warnings, counts: { moved, removed, excused: 0, skipped: 0, preserved: Object.values(next).filter((s) => s.plannedDate === to && s.status === 'planned').length },
    summary: errors.length ? errors[0] : `${fmtDateKo(from)} → ${fmtDateKo(to)} 합치기 (이동 ${moved}, 생략 ${removed}세트)`,
  };
  return { from, to, preview, decisions, score, lost: Math.round(lost * 10) / 10, penalties: dedup, blocked, totalSets, estMinutes };
};

/** 합칠 수 있는 날: 같은 주 평일 중 오늘 이후(뒤로 미루기·앞으로 당기기 모두). 점수 순, 탈락 후보는 뒤로 */
export const mergeCandidates = (v: PlanView, from: ISODate, today: ISODate): MergePlan[] => {
  const days = weekDates(weekStart(from)).slice(0, 5).filter((d) => d !== from && d >= today);
  return days.map((d) => planMerge(v, from, d)).filter((p) => p.preview.ok)
    .sort((a, b) => Number(a.blocked) - Number(b.blocked) || a.score - b.score
      || Math.abs(diffDays(a.to, from)) - Math.abs(diffDays(b.to, from)) || a.to.localeCompare(b.to));
};
