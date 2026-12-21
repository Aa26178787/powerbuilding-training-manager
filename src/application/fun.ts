// 순서제 루틴: 다음 세션(A→B→C) 계산, 메뉴 추천, 세션 생성(컨디션·메뉴·팔씨름 메뉴), 컨디션 변경, 적용(마이그레이션)
import {
  FUN_BACKOFF_RPE, FUN_COND, FUN_KIND, FUN_NEW_EXERCISES, FUN_NO_RECOMMEND, FUN_ORDER, FUN_ROUTINE_VERSION, FUN_SLOTS, FunCond, FunKind, FunSlot, MIGRATION_FUN, funBackoffOf,
} from '../domain/fun';
import { ARM_MENU, ARM_ROUTINE_EXERCISES, ArmMenuCandidate, ArmRoutineKind, armMenuItem } from '../domain/armRoutine';
import type { Db, Exercise, ISODate, Patch, PerformedSet, PlannedSet, PrescriptionInstance, SetGroupSpec, Workout } from '../domain/types';
import { addDays, diffDays, weekStart } from '../engine/dates';
import { Ctx, fail } from './ctx';
import { buildArmItems, routineWorkoutId, untouched, waveOf } from './armRoutine';
import { nearLapPr } from './funBoard';
import { dropUntouchedFuture, expandGroups } from './plan';
import { livePerformed } from './recommend';

export const funActive = (db: Db, date?: ISODate): boolean => !!db.settings.fun?.active && (date === undefined || date >= (db.settings.fun?.start ?? '9999-12-31'));
export const funWorkoutOn = (db: Db, date: ISODate): Workout | undefined =>
  Object.values(db.workouts).filter((w) => w.fun && w.originalDate === date).sort((a, b) => b.id.localeCompare(a.id))[0];

const workoutHasRecords = (db: Db, workoutId: string): boolean => {
  const ids = new Set(Object.values(db.instances).filter((i) => i.workoutId === workoutId).map((i) => i.id));
  return Object.values(db.performed).some((p) => !p.deleted && p.instanceId !== null && ids.has(p.instanceId) && p.type !== 'warmup');
};

/** 다음 세션: 마지막으로 기록을 남긴 순서제 세션의 다음 종류. 못 한 세션은 그냥 넘어간다 */
export const nextFunKind = (db: Db): FunKind => {
  const done = Object.values(db.workouts).filter((w) => w.fun && workoutHasRecords(db, w.id)).sort((a, b) => a.originalDate.localeCompare(b.originalDate) || a.id.localeCompare(b.id));
  const last = done[done.length - 1];
  return last?.fun ? FUN_ORDER[(FUN_ORDER.indexOf(last.fun.kind) + 1) % FUN_ORDER.length] : 'A';
};

export const testUsedThisWeek = (db: Db, date: ISODate): boolean => (db.settings.fun?.testWeeks ?? []).includes(weekStart(date));

// ───────── 메뉴 보기·추천 ─────────

export interface FunMenuItem {
  exerciseId: string; name: string; rec: boolean; target: boolean; note?: string;
  last: { date: ISODate; weight: number | null; reps: number[] } | null; isNew: boolean; daysSince: number | null;
}
export interface FunMenuSlotView { slot: FunSlot; items: FunMenuItem[] }

const lastOf = (db: Db, exerciseId: string): FunMenuItem['last'] => {
  const sets = livePerformed(db, (p) => p.exerciseId === exerciseId && p.type !== 'warmup' && (p.reps ?? 0) > 0);
  if (!sets.length) return null;
  const d = sets[sets.length - 1].sessionDate;
  const of = sets.filter((p) => p.sessionDate === d);
  const w = Math.max(...of.map((p) => p.weight ?? 0));
  return { date: d, weight: of.some((p) => p.weight !== null) ? w : null, reps: of.filter((p) => (p.weight ?? 0) === w).map((p) => p.reps as number) };
};

/** 칸마다 ★ 3개: 목표 종목 1개 + 가장 오래 안 한 것 + 랩 PR에 가까운 것 */
export const funMenuView = (db: Db, kind: FunKind, today: ISODate): FunMenuSlotView[] =>
  FUN_SLOTS[kind].map((slot) => {
    const known = slot.candidates.map((c) => {
      const ex = db.exercises[c.exerciseId] ?? FUN_NEW_EXERCISES.find((e) => e.id === c.exerciseId);
      const last = lastOf(db, c.exerciseId);
      const days = last ? diffDays(today, last.date) : null;
      const score = (days === null ? 30 : Math.min(30, days)) + (c.target ? 12 : 0) + (nearLapPr(db, c.exerciseId) ? 6 : 0);
      return { c, ex, last, days, score, ok: !FUN_NO_RECOMMEND.includes(c.exerciseId) };
    });
    const ranked = known.filter((k) => k.ok).sort((a, b) => b.score - a.score);
    const tgt = ranked.find((k) => k.c.target);
    const recSet = new Set<string>();
    if (tgt) recSet.add(tgt.c.exerciseId);
    for (const k of ranked) { if (recSet.size >= 3) break; recSet.add(k.c.exerciseId); }
    return {
      slot,
      items: known.map((k): FunMenuItem => ({
        exerciseId: k.c.exerciseId, name: k.ex?.name ?? k.c.exerciseId, rec: recSet.has(k.c.exerciseId), target: !!k.c.target, note: k.c.note, last: k.last,
        isNew: !k.last, daysSince: k.days,
      })),
    };
  });

export interface ArmMenuItemView { cand: ArmMenuCandidate; rec: boolean; reason: string; lastDate: ISODate | null }

/** 팔씨름 메뉴: 이번 주 미션(Back Pressure·Cupping)을 못 채운 종목과 오래 안 한 종목을 위에 */
export const armMenuView = (db: Db, today: ISODate): ArmMenuItemView[] => {
  const ws = weekStart(today);
  const rows = ARM_MENU.map((cand) => {
    const sets = livePerformed(db, (p) => p.exerciseId === cand.exerciseId && p.plannedSetId !== null && p.type !== 'warmup');
    const lastDate = sets.length ? sets[sets.length - 1].sessionDate : null;
    const weekDays = new Set(sets.filter((p) => p.sessionDate >= ws).map((p) => p.sessionDate)).size;
    const mission = cand.mission ? Math.max(0, 2 - weekDays) : 0;
    const score = mission * 20 + (lastDate === null ? 14 : Math.min(14, diffDays(today, lastDate)));
    const reason = mission > 0 ? `이번 주 미션 ${weekDays}/2번` : lastDate === null ? '아직 안 해 봄' : `${diffDays(today, lastDate)}일 전`;
    return { cand, lastDate, score, reason };
  });
  const top = new Set([...rows].sort((a, b) => b.score - a.score).slice(0, 3).map((r) => r.cand.id));
  return rows.map((r) => ({ cand: r.cand, rec: top.has(r.cand.id), reason: r.reason, lastDate: r.lastDate }));
};

// ───────── 세션 생성 ─────────

const grp = (type: SetGroupSpec['type'], count: number, reps: number | [number, number], rpe: number, cap: number): SetGroupSpec => {
  const [lo, hi] = Array.isArray(reps) ? reps : [reps, reps];
  return { type, count, ...(lo === hi ? { reps: lo } : {}), repMin: lo, repMax: hi, targetRpe: rpe, targetRpeMin: rpe, targetRpeMax: rpe + 0.5, rpeCap: cap };
};

export interface FunStartOpts {
  date: ISODate;
  kind: FunKind;
  cond: FunCond;
  /** 스쿼트·벤치 백오프를 이번만 바꿀 때(세트, 반복). 스모는 3회를 넘기지 않는다 */
  backoff?: [number, number];
  /** 칸 id → 운동 id (고르지 않은 칸은 생략) */
  menu: Record<string, string>;
  arm: { id: string; kind: ArmRoutineKind }[];
}

const deloadOn = (db: Db, date: ISODate): boolean => { const a = db.settings.deload?.active; return !!a && date >= a.from && date <= a.to; };

const purge = (db: Db, id: string): { workouts: string[]; instances: string[]; plannedSets: string[] } | null => {
  if (!db.workouts[id]) return { workouts: [], instances: [], plannedSets: [] };
  const u = untouched(db, id);
  if (!u.ok) return null;
  return { workouts: [id], plannedSets: u.sets.map((x) => x.id), instances: Object.values(db.instances).filter((i) => i.workoutId === id).map((i) => i.id) };
};

const mainGroups = (kind: FunKind, cond: FunCond, backoff: [number, number] | undefined, deload: boolean): SetGroupSpec[] => {
  const c = FUN_COND[cond];
  let [sets, reps] = backoff && kind !== 'C' ? backoff : funBackoffOf(kind, cond);
  if (kind === 'C') reps = Math.min(3, reps);
  const bo = grp('backoff', deload ? Math.max(1, Math.ceil(sets / 2)) : sets, reps, FUN_BACKOFF_RPE, 9.5);
  return deload ? [bo] : [grp('top', 1, 1, c.single, cond === 'test' ? 10 : 9.5), bo];
};

export const startFunSession = (db: Db, ctx: Ctx, o: FunStartOpts): Patch => {
  if (!funActive(db, o.date)) fail('순서제 루틴이 켜져 있지 않습니다');
  if (o.cond === 'test' && testUsedThisWeek(db, o.date)) fail('이번 주 테스트 싱글은 이미 썼습니다');
  const del = { workouts: [] as string[], instances: [] as string[], plannedSets: [] as string[] };
  const existing = funWorkoutOn(db, o.date);
  if (existing && workoutHasRecords(db, existing.id)) fail('이 날짜에 이미 기록한 순서제 세션이 있습니다');
  for (const id of [`pb:${o.date}`, `armr:${o.date}`, ...Object.values(db.workouts).filter((w) => w.fun && w.originalDate === o.date).map((w) => w.id)]) {
    const d = purge(db, id);
    if (!d) fail(id.startsWith('pb:') ? '오늘은 이미 기록한 운동이 있습니다. 내일부터 순서제로 시작하세요' : '이 날짜에 이미 기록한 세션이 있습니다');
    del.workouts.push(...d!.workouts); del.instances.push(...d!.instances); del.plannedSets.push(...d!.plannedSets);
  }
  const wid = db.workouts[`fun:${o.date}`] ? `fun:${o.date}~${ctx.newId().slice(0, 4)}` : `fun:${o.date}`;
  const deload = deloadOn(db, o.date);
  const workout: Workout = { id: wid, track: 'pb', label: `${o.kind} · ${FUN_KIND[o.kind].name} 세션`, originalDate: o.date, fun: { kind: o.kind, cond: o.cond }, closedAs: null, rev: 1 };
  const instances: PrescriptionInstance[] = [];
  const sets: PlannedSet[] = [];
  const exercises: Exercise[] = [];
  const addEx = (id: string) => {
    if (db.exercises[id]) return db.exercises[id];
    const e = FUN_NEW_EXERCISES.find((x) => x.id === id);
    if (!e) fail('운동을 찾을 수 없습니다');
    exercises.push(e as Exercise);
    return e as Exercise;
  };
  const push = (inst: PrescriptionInstance) => {
    instances.push(inst);
    expandGroups(inst.groups).forEach((s, i) => sets.push({ id: `${inst.id}:${i}`, instanceId: inst.id, workoutId: wid, track: 'pb', exerciseId: inst.exerciseId, index: i, ...s, originalDate: o.date, plannedDate: o.date, status: 'planned', inOriginalPlan: true, rev: 1 }));
  };
  const mainEx = addEx(FUN_KIND[o.kind].main);
  push({
    id: `${wid}:main`, workoutId: wid, track: 'pb', exerciseId: mainEx.id, exerciseName: mainEx.name, itemId: 'fun_main', order: 0, model: 'top_backoff', scheme: 'band',
    groups: mainGroups(o.kind, o.cond, o.backoff, deload), required: true, fun: { kind: o.kind, role: 'main' }, ...(deload ? { deload: true } : {}), originalDate: o.date, rev: 1,
  });
  const slots = FUN_SLOTS[o.kind];
  slots.forEach((slot, idx) => {
    const exId = o.menu[slot.id];
    if (!exId) return;
    const cand = slot.candidates.find((c) => c.exerciseId === exId) ?? fail('이 칸에 없는 운동입니다');
    const ex = addEx(exId);
    const count = deload ? Math.max(1, Math.ceil((cand!.sets ?? (slot.style === 'heavy' ? 3 : 2)) / 2)) : cand!.sets ?? (slot.style === 'heavy' ? 3 : 2);
    const reps: [number, number] = cand!.reps ?? (slot.style === 'heavy' ? [5, 8] : [12, 20]);
    push({
      id: `${wid}:${slot.id}`, workoutId: wid, track: 'pb', exerciseId: ex.id, exerciseName: ex.name, itemId: slot.id, order: 10 * (idx + 1), model: 'double_progression', dpCriterion: 'all_sets',
      groups: [grp('volume', count, reps, 9, 10)], required: false, fun: { kind: o.kind, role: 'menu', slot: slot.id },
      ...(slot.style === 'light' ? { note: '마지막 세트 뒤에 무게를 20% 줄여 실패 근처까지 한 번 더(드롭세트)는 하고 싶을 때만' } : cand!.note ? { note: cand!.note } : {}),
      ...(deload ? { deload: true } : {}), originalDate: o.date, rev: 1,
    });
  });
  const put: NonNullable<Patch['put']> = { workouts: [workout], instances, plannedSets: sets };
  // 팔씨름 메뉴: 선택한 종목으로 그날 팔씨름 세션 만들기
  if (o.arm.length && db.settings.armRoutine) {
    const armWid = db.workouts[routineWorkoutId(o.date)] ? `${routineWorkoutId(o.date)}~${ctx.newId().slice(0, 4)}` : routineWorkoutId(o.date);
    const items = o.arm.map((a) => {
      const cand = ARM_MENU.find((m) => m.id === a.id) ?? fail('팔씨름 메뉴에 없는 종목입니다');
      return armMenuItem(cand!, a.kind);
    });
    const b = buildArmItems(db, o.date, items, true, armWid);
    put.workouts!.push(b.workout); put.instances!.push(...b.instances); put.plannedSets!.push(...b.sets);
    for (const e of ARM_ROUTINE_EXERCISES) if (!db.exercises[e.id] && !exercises.some((x) => x.id === e.id)) exercises.push(e);
  }
  if (exercises.length) put.exercises = exercises;
  const fun = db.settings.fun as NonNullable<Db['settings']['fun']>;
  return {
    put, ...(del.workouts.length ? { del } : {}),
    ...(o.cond === 'test' ? { settings: { fun: { ...fun, testWeeks: [...(fun.testWeeks ?? []), weekStart(o.date)] } } } : {}),
  };
};

/** 시작만 하고 기록이 없는 세션을 지워 다시 고를 수 있게 한다 */
export const cancelFunSession = (db: Db, date: ISODate): Patch => {
  const del = { workouts: [] as string[], instances: [] as string[], plannedSets: [] as string[] };
  for (const id of [...Object.values(db.workouts).filter((w) => (w.fun || w.id.startsWith('armr:')) && w.originalDate === date).map((w) => w.id)]) {
    const d = purge(db, id);
    if (!d) fail('이미 기록한 세트가 있어 취소할 수 없습니다');
    del.workouts.push(...d!.workouts); del.instances.push(...d!.instances); del.plannedSets.push(...d!.plannedSets);
  }
  const fun = db.settings.fun;
  const w = funWorkoutOn(db, date);
  const settings = w?.fun?.cond === 'test' && fun ? { fun: { ...fun, testWeeks: (fun.testWeeks ?? []).filter((x) => x !== weekStart(date)) } } : undefined;
  return { del, ...(settings ? { settings } : {}) };
};

/** 세션 중간에 컨디션(또는 이번만 백오프)을 바꾼다. 싱글을 끝냈으면 백오프만 바뀌고, 끝낸 세트는 그대로 둔다 */
export const changeFunCondition = (db: Db, workoutId: string, cond: FunCond, backoff: [number, number] | undefined, _ctx: Ctx): Patch => {
  const w = db.workouts[workoutId];
  if (!w?.fun) fail('순서제 세션이 아닙니다');
  if (cond === 'test' && w!.fun!.cond !== 'test' && testUsedThisWeek(db, w!.originalDate)) fail('이번 주 테스트 싱글은 이미 썼습니다');
  const inst = Object.values(db.instances).find((i) => i.workoutId === workoutId && i.fun?.role === 'main') ?? fail('메인 처방을 찾을 수 없습니다');
  const mine = Object.values(db.plannedSets).filter((s) => s.instanceId === inst!.id && s.status !== 'removed');
  const topDone = mine.some((s) => s.type === 'top' && s.status !== 'planned');
  const doneBackoff = mine.filter((s) => s.type === 'backoff' && s.status !== 'planned').length;
  const groups = mainGroups(w!.fun!.kind, cond, backoff, !!inst!.deload);
  const wanted = groups.flatMap((g) => (g.type === 'top' && topDone ? [] : expandGroups([g])));
  const spec = expandGroups(groups);
  const remainingBackoff = Math.max(0, (groups.find((g) => g.type === 'backoff')?.count ?? 0) - doneBackoff);
  let startIdx = Math.max(-1, ...mine.map((s) => s.index)) + 1;
  const del = mine.filter((s) => s.status === 'planned').map((s) => s.id);
  const created: PlannedSet[] = [];
  const add = (s: (typeof spec)[number]) => { created.push({ id: `${inst!.id}:${startIdx}`, instanceId: inst!.id, workoutId, track: 'pb', exerciseId: inst!.exerciseId, index: startIdx, ...s, originalDate: w!.originalDate, plannedDate: w!.originalDate, status: 'planned', inOriginalPlan: true, rev: 1 }); startIdx += 1; };
  for (const s of wanted) if (s.type === 'top') add(s);
  const bo = spec.find((s) => s.type === 'backoff');
  if (bo) for (let i = 0; i < remainingBackoff; i += 1) add(bo);
  const fun = db.settings.fun as NonNullable<Db['settings']['fun']>;
  const wasTest = w!.fun!.cond === 'test';
  const week = weekStart(w!.originalDate);
  const testWeeks = cond === 'test' && !wasTest ? [...(fun.testWeeks ?? []), week] : wasTest && cond !== 'test' ? (fun.testWeeks ?? []).filter((x) => x !== week) : fun.testWeeks;
  return {
    put: { workouts: [{ ...w!, fun: { ...w!.fun!, cond }, rev: w!.rev + 1 }], instances: [{ ...inst!, groups, rev: inst!.rev + 1 }], plannedSets: created },
    ...(del.length ? { del: { plannedSets: del } } : {}),
    ...(testWeeks !== fun.testWeeks ? { settings: { fun: { ...fun, testWeeks } } } : {}),
  };
};

/** 순서제 루틴 켜기. 시작일 이후 손대지 않은 요일 고정 세션(파워빌딩·팔씨름)을 지우고, 이후 주간 계획은 만들지 않는다 */
export const applyFunRoutine = (db: Db, ctx: Ctx, startDate?: ISODate): Patch => {
  const mig = [...(db.settings.migrations ?? []), MIGRATION_FUN];
  const touchedToday = Object.values(db.performed).some((p) => !p.deleted && p.sessionDate === ctx.today);
  const start = startDate ?? (touchedToday ? addDays(ctx.today, 1) : ctx.today);
  const exercises = [...FUN_NEW_EXERCISES, ...ARM_ROUTINE_EXERCISES].filter((e) => !db.exercises[e.id]);
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  const effectiveFrom = weekStart(start);
  const versions = latest ? [{ id: `pv-${ctx.newId()}`, name: latest.name, version: latest.version + 1, createdAt: ctx.now, effectiveFrom, days: [], changeNote: '순서제 루틴: 요일 없이 A 스쿼트 → B 벤치 → C 스모, 컨디션·메뉴 선택' }] : [];
  // 요일 고정으로 만든 메인 처방의 다음 중량은 3회 Top 기준이라 싱글에는 쓰지 않는다(처음엔 e1RM에서 다시 계산)
  const reset = ['comp_squat', 'comp_bench', 'comp_sumo', 'dips_strength', 'rdl', 'dips_volume', 'pullup_volume', 'paused_sumo', 'pause_squat', 'bss_db', 'db_row_1arm', 'seated_cable_row', 'lat_pulldown', 'incline_db', 'weighted_back_ext'];
  const exStates = reset.map((id) => db.exStates[id]).filter((x) => !!x && x.nextLoad != null).map((x) => ({ ...x, nextLoad: null, updatedAt: ctx.now }));
  const del = dropUntouchedFuture(db, start).del!;
  for (const w of Object.values(db.workouts)) {
    if (!w.armRoutine || w.originalDate < start || w.id.includes('~')) continue;
    const u = untouched(db, w.id);
    if (!u.ok) continue;
    del.workouts!.push(w.id); del.plannedSets!.push(...u.sets.map((x) => x.id));
    del.instances!.push(...Object.values(db.instances).filter((i) => i.workoutId === w.id).map((i) => i.id));
  }
  return {
    put: { ...(exercises.length ? { exercises } : {}), ...(versions.length ? { versions } : {}), ...(exStates.length ? { exStates } : {}) },
    del, settings: { migrations: mig, fun: { start, active: true, version: FUN_ROUTINE_VERSION, testWeeks: [], challenges: {} } },
  };
};

export const setFunActive = (db: Db, active: boolean, ctx: Ctx): Patch => {
  const cur = db.settings.fun;
  if (!cur) return applyFunRoutine(db, ctx);
  return { settings: { fun: { ...cur, active } } };
};

/** 오늘 기록판에 쓸 요약: 이번 주 한 세션 수 */
export const funWeekSessions = (db: Db, today: ISODate): number => new Set(
  livePerformed(db, (p: PerformedSet) => p.sessionDate >= weekStart(today) && p.sessionDate <= addDays(weekStart(today), 6) && !!p.instanceId && !!db.instances[p.instanceId]?.fun).map((p) => p.sessionDate),
).size;
export { waveOf };
