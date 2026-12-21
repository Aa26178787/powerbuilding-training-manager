// 새 팔씨름 루틴: 주간 세션 생성, 중량 추천(팔별 추정 1RM × 파동 %), 성장 추세, 적용·해제
import type { Db, Exercise, ISODate, Patch, PerformedSet, PlannedSet, PrescriptionInstance, Side, Workout } from '../domain/types';
import {
  ARM_ROUTINE_EXERCISES, ARM_ROUTINE_ITEMS, ARM_ROUTINE_START, ARM_ROUTINE_VERSION, ArmRoutineItem, MIGRATION_ARM_ROUTINE, WAVE_LABEL, WAVE_RPE, armRoutineItem,
} from '../domain/armRoutine';
import { addDays, diffDays, weekStart } from '../engine/dates';
import { conservativeE1RM, impliedE1RM, loadForTarget, rtsPercent } from '../engine/e1rm';
import { roundLoad } from '../engine/rounding';
import { Ctx } from './ctx';
import { incrementOf, livePerformed, stepOf } from './recommend';

export const routineWorkoutId = (date: ISODate) => `armr:${date}`;

export const routineActiveOn = (db: Db, date: ISODate): boolean => {
  const r = db.settings.armRoutine;
  return !!r?.active && date >= r.start;
};

/** 시작 주부터 센 3주 파동의 주차(1~3)와 몇 번째 파동인지 */
export const waveOf = (start: ISODate, date: ISODate): { wave: 1 | 2 | 3; cycle: number } => {
  const weeks = Math.max(0, Math.floor(diffDays(weekStart(date), weekStart(start)) / 7));
  return { wave: ((weeks % 3) + 1) as 1 | 2 | 3, cycle: Math.floor(weeks / 3) + 1 };
};

const setsFor = (item: ArmRoutineItem, wave: 1 | 2 | 3): Pick<PlannedSet, 'type' | 'reps' | 'repMin' | 'repMax' | 'seconds' | 'targetRpe' | 'targetRpeMax' | 'rpeCap'> => {
  // 단일 목표: 스태틱 @8, 컬 @9, 주종목은 그 주 파동 RPE(+0.5는 판단 허용폭)
  if (item.kind === 'static') return { type: 'arm_static', seconds: item.seconds ?? 10, targetRpe: 8, targetRpeMax: 8.5, rpeCap: 9.5 };
  if (item.kind === 'curl') return { type: 'arm', reps: item.repMax, repMin: item.repMin, repMax: item.repMax, targetRpe: 9, targetRpeMax: 9.5, rpeCap: 10 };
  return { type: 'arm', reps: item.waveReps![wave - 1], targetRpe: WAVE_RPE[wave - 1], targetRpeMax: WAVE_RPE[wave - 1] + 0.5, rpeCap: 9.5 };
};

export const prescriptionText = (item: ArmRoutineItem, wave: 1 | 2 | 3): string => {
  if (item.kind === 'static') return `${item.sets}×${item.seconds ?? 10}초 @8`;
  if (item.kind === 'curl') return `${item.sets}×${item.repMax} @9 (모든 세트 ${item.repMax}회를 채우면 증량)`;
  const reps = item.waveReps![wave - 1];
  const pct = Math.round(rtsPercent(reps + 10 - WAVE_RPE[wave - 1]) * 100);
  return `${item.sets}×${reps} @${WAVE_RPE[wave - 1]} (추정 1RM의 약 ${pct}%, 파동 ${WAVE_LABEL[wave - 1]})`;
};

const buildRoutineDay = (db: Db, date: ISODate, weekday: number) => buildArmItems(db, date, ARM_ROUTINE_ITEMS.filter((i) => i.weekday === weekday));

/** 항목 목록(요일 고정 루틴 또는 순서제 메뉴 선택)으로 그날 팔씨름 세션을 만든다 */
export const buildArmItems = (db: Db, date: ISODate, items: ArmRoutineItem[], menu = false, wid: string = routineWorkoutId(date)) => {
  const { wave, cycle } = waveOf(db.settings.armRoutine!.start, date);
  const workout: Workout = { id: wid, track: 'arm', label: menu ? `팔씨름 메뉴 · 파동 ${wave}주` : `팔씨름 · ${cycle}번째 파동 ${wave}주`, originalDate: date, armRoutine: { wave, cycle }, closedAs: null, rev: 1 };
  const instances: PrescriptionInstance[] = [];
  const sets: PlannedSet[] = [];
  items.forEach((item, idx) => {
    const name = ARM_ROUTINE_EXERCISES.find((e) => e.id === item.exerciseId)?.name ?? item.exerciseId;
    const inst: PrescriptionInstance = {
      id: `${workout.id}:${item.key}`, workoutId: workout.id, track: 'arm', exerciseId: item.exerciseId, exerciseName: db.exercises[item.exerciseId]?.name ?? name,
      itemId: item.key, order: 1000 + idx * 10, model: 'arm_manual', groups: [], required: false, originalDate: date, rev: 1,
      arm: {
        prescriptionId: item.key, sourcePage: 0, sourceText: prescriptionText(item, wave), rom: item.rom, execution: [...item.execution], notes: [...item.notes],
        loadNote: null, percent1rm: null, rpe: item.kind === 'heavy' || item.kind === 'medium' ? WAVE_RPE[wave - 1] : item.kind === 'curl' ? 9 : 8, rpeRange: null, sourceMissing: [],
        routine: { key: item.key, kind: item.kind, wave, cycle, ...(item.tracked ? { tracked: item.tracked } : {}) }, ...(item.bilateral ? { bilateral: true } : {}),
      },
    };
    instances.push(inst);
    const spec = setsFor(item, wave);
    for (let i = 0; i < item.sets; i += 1) {
      sets.push({ id: `${inst.id}:${i}`, instanceId: inst.id, workoutId: workout.id, track: 'arm', exerciseId: item.exerciseId, index: i, ...spec, originalDate: date, plannedDate: date, status: 'planned', inOriginalPlan: true, rev: 1 });
    }
  });
  return { workout, instances, sets };
};

const missingExercises = (db: Db): Exercise[] => ARM_ROUTINE_EXERCISES.filter((e) => !db.exercises[e.id]);

/** 루틴 시작일 이후 월~금 세션을 스냅샷으로 생성(이미 있으면 건너뜀 — 멱등) */
export const ensureArmRoutine = (db: Db, weekStarts: ISODate[]): Patch => {
  const r = db.settings.armRoutine;
  if (!r?.active) return {};
  const out = { workouts: [] as Workout[], instances: [] as PrescriptionInstance[], plannedSets: [] as PlannedSet[] };
  for (const ws of [...new Set(weekStarts.map(weekStart))]) {
    for (let wd = 1; wd <= 5; wd += 1) {
      const date = addDays(ws, wd - 1);
      if (date < r.start || (db.settings.programStart && date < db.settings.programStart) || db.workouts[routineWorkoutId(date)]) continue;
      // 순서제 루틴이 켜진 뒤에는 세션을 시작할 때 팔씨름 메뉴로 만든다(요일 고정 생성 없음)
      if (db.settings.fun?.active && date >= db.settings.fun.start) continue;
      const b = buildRoutineDay(db, date, wd);
      out.workouts.push(b.workout); out.instances.push(...b.instances); out.plannedSets.push(...b.sets);
    }
  }
  if (!out.workouts.length) return {};
  const exercises = missingExercises(db);
  return { put: { ...out, ...(exercises.length ? { exercises } : {}) } };
};

export const untouched = (db: Db, workoutId: string) => {
  const sets = Object.values(db.plannedSets).filter((s) => s.workoutId === workoutId);
  const ok = sets.every((s) => s.status === 'planned' && s.plannedDate === s.originalDate && s.inOriginalPlan)
    && !Object.values(db.performed).some((p) => !p.deleted && p.instanceId?.startsWith(`${workoutId}:`))
    && !Object.values(db.instances).some((i) => i.workoutId === workoutId && i.note);
  return { ok, sets };
};

/**
 * 새 루틴 적용(사용자 승인, 12/14부터). ARM SYSTEM 자료·기록·진행 위치는 지우지 않는다.
 * 시작일 이후에 미리 배정해 둔 ARM SYSTEM Day 중 손대지 않은 것만 배정을 풀고, 진행 위치를 그 Day로 되돌린다.
 */
export const applyArmRoutine = (db: Db, ctx: Ctx, start: ISODate = ARM_ROUTINE_START): Patch => {
  const mig = [...(db.settings.migrations ?? []), MIGRATION_ARM_ROUTINE];
  const s = start < ctx.today ? addDays(weekStart(ctx.today), 7) : start;
  const del = { workouts: [] as string[], instances: [] as string[], plannedSets: [] as string[] };
  let cursor = db.settings.armCursor;
  for (const w of Object.values(db.workouts)) {
    if (w.track !== 'arm' || !w.arm || w.originalDate < s || w.closedAs) continue;
    const u = untouched(db, w.id);
    if (!u.ok) continue;
    del.workouts.push(w.id); del.plannedSets.push(...u.sets.map((x) => x.id));
    del.instances.push(...Object.values(db.instances).filter((i) => i.workoutId === w.id).map((i) => i.id));
    cursor = Math.min(cursor, w.arm.dayIndex);
  }
  const exercises = missingExercises(db);
  return {
    ...(exercises.length ? { put: { exercises } } : {}),
    ...(del.workouts.length ? { del } : {}),
    settings: { migrations: mig, armRoutine: { start: s, active: true, version: ARM_ROUTINE_VERSION }, armCursor: cursor },
  };
};

/** 루틴 켜기·끄기. 끄면 내일 이후의 손대지 않은 루틴 세션을 지운다(기록은 그대로) */
export const setArmRoutineActive = (db: Db, active: boolean, ctx: Ctx): Patch => {
  const cur = db.settings.armRoutine ?? { start: addDays(weekStart(ctx.today), 7), active: false, version: ARM_ROUTINE_VERSION };
  if (active) {
    return { settings: { armRoutine: { ...cur, active: true } } };
  }
  const del = { workouts: [] as string[], instances: [] as string[], plannedSets: [] as string[] };
  for (const w of Object.values(db.workouts)) {
    if (!w.armRoutine || w.originalDate <= ctx.today) continue;
    const u = untouched(db, w.id);
    if (!u.ok) continue;
    del.workouts.push(w.id); del.plannedSets.push(...u.sets.map((x) => x.id));
    del.instances.push(...Object.values(db.instances).filter((i) => i.workoutId === w.id).map((i) => i.id));
  }
  return { settings: { armRoutine: { ...cur, active: false } }, ...(del.workouts.length ? { del } : {}) };
};

// ───────── 중량 추천 ─────────

const romOf = (db: Db, p: PerformedSet): string | null | undefined => (p.instanceId ? db.instances[p.instanceId]?.arm?.rom : undefined);
const sideMatch = (p: PerformedSet, side: Side) => p.side === side || p.side === 'both' || side === 'both';
/** 세션 사이: 보수적 RTS(RPE를 0.5 높게 봄). 같은 세션의 다음 세트: 보정 없는 역산(직전 세트 RPE를 그대로 반영) */
const e1Of = (p: PerformedSet, implied = false): number | null => {
  if (p.weight === null || !(p.weight > 0) || !p.reps || p.rpe === undefined || p.flags.length) return null;
  try { return implied ? impliedE1RM(p.weight, p.reps, p.rpe) : conservativeE1RM(p.weight, p.reps, p.rpe); } catch { return null; }
};

/** 같은 운동·같은 가동범위의 루틴 기록(계획 세트만) */
const routineSets = (db: Db, exerciseId: string, rom: string | null) =>
  livePerformed(db, (p) => p.exerciseId === exerciseId && p.plannedSetId !== null && p.type !== 'warmup' && !!p.instanceId && !!db.instances[p.instanceId]?.arm?.routine && romOf(db, p) === rom);

/** 팔별 추정 1RM: 가장 최근 세션의 세트 중 최고값(보수적 RTS) */
export const routineE1RM = (db: Db, exerciseId: string, rom: string | null, side: Side, beforeDate: ISODate): { e1rm: number; date: ISODate } | null => {
  const all = routineSets(db, exerciseId, rom).filter((p) => p.sessionDate < beforeDate && sideMatch(p, side));
  const dates = [...new Set(all.map((p) => p.sessionDate))].sort();
  for (let i = dates.length - 1; i >= 0; i -= 1) {
    const vals = all.filter((p) => p.sessionDate === dates[i]).map((p) => e1Of(p)).filter((v): v is number => v !== null);
    if (vals.length) return { e1rm: Math.max(...vals), date: dates[i] };
  }
  return null;
};

export interface ArmRoutineAdvice {
  /** 팔별 추천 중량(kg). bilateral이면 both만 */
  loads: Partial<Record<Side, number>>;
  message: string;
  calibration: boolean;
}

export const armRoutineAdvice = (db: Db, inst: PrescriptionInstance, set: PlannedSet, date: ISODate): ArmRoutineAdvice | null => {
  const r = inst.arm?.routine;
  const ex = db.exercises[inst.exerciseId];
  if (!r || !ex) return null;
  const item = armRoutineItem(r.key);
  const sides: Side[] = inst.arm?.bilateral || db.settings.armSideMode === 'both' ? ['both'] : ['L', 'R'];
  const step = stepOf(db, ex);
  const inc = incrementOf(db, ex);
  const rom = inst.arm?.rom ?? null;
  const loads: Partial<Record<Side, number>> = {};
  const today = livePerformed(db, (p) => p.instanceId === inst.id && p.plannedSetId !== null);
  const sideKo = (s: Side) => (s === 'L' ? '왼' : s === 'R' ? '오' : '');

  if (r.kind === 'heavy' || r.kind === 'medium') {
    const reps = set.reps ?? 5;
    const rpe = set.targetRpe ?? 8;
    const notes: string[] = [];
    let anyHistory = false;
    for (const s of sides) {
      // 오늘 이 종목을 이미 했으면 직전 세트에서 다시 계산(세트 사이 자동 조정)
      const last = [...today].filter((p) => sideMatch(p, s)).sort((a, b) => a.performedAt.localeCompare(b.performedAt)).pop();
      const e1 = last ? e1Of(last, true) : null;
      const base = e1 !== null ? { e1rm: e1, today: true } : (() => { const h = routineE1RM(db, inst.exerciseId, rom, s, date); return h ? { e1rm: h.e1rm, today: false } : null; })();
      if (!base) continue;
      anyHistory = true;
      loads[s] = roundLoad(loadForTarget(base.e1rm, reps, rpe), step, 'nearest');
      notes.push(`${sideKo(s)}${sideKo(s) ? ' ' : ''}추정 1RM ${Math.round(base.e1rm * 10) / 10}kg${base.today ? '(오늘 직전 세트)' : ''}`);
    }
    if (!anyHistory) return { loads, calibration: true, message: `첫 기록(시작 중량 보정): 가볍게 시작해 세트마다 올리며 ${reps}회 @${rpe}가 되는 중량을 찾으세요. 다음 세트부터 기록으로 계산합니다` };
    const pct = Math.round(rtsPercent(reps + 10 - rpe) * 100);
    return { loads, calibration: false, message: `${notes.join(', ')} × 약 ${pct}% (${reps}회 @${rpe})` };
  }

  // 스태틱·컬: 지난 세션 결과로 유지/증량
  const hist = routineSets(db, inst.exerciseId, rom).filter((p) => p.sessionDate < date);
  const lastDate = hist.map((p) => p.sessionDate).sort().pop();
  if (!lastDate) {
    return { loads, calibration: true, message: r.kind === 'static' ? '첫 기록: 10초를 @8 정도로 버틸 중량을 찾으세요' : `첫 기록: ${item?.repMin ?? 6}~${item?.repMax ?? 10}회를 @8~9로 할 중량을 찾으세요` };
  }
  const msgs: string[] = [];
  for (const s of sides) {
    const ss = hist.filter((p) => p.sessionDate === lastDate && sideMatch(p, s) && p.weight !== null);
    if (!ss.length) continue;
    const w = Math.max(...ss.map((p) => p.weight as number));
    const atW = ss.filter((p) => p.weight === w);
    const ok = r.kind === 'static'
      ? atW.every((p) => (p.seconds ?? 0) >= (item?.seconds ?? 10) && (p.rpe ?? 10) <= 8)
      : atW.length >= (item?.sets ?? 3) && atW.every((p) => (p.reps ?? 0) >= (item?.repMax ?? 10) && (p.rpe ?? 9) <= 9);
    loads[s] = roundLoad(ok ? w + inc : w, step, 'nearest');
    msgs.push(`${sideKo(s)}${sideKo(s) ? ' ' : ''}${ok ? `지난번 목표 달성 → +${Math.round(inc * 100) / 100}kg` : '지난번 중량 유지'}`);
  }
  return { loads, calibration: false, message: msgs.join(', ') + (r.kind === 'static' ? ' (10초 @8 이하면 증량)' : ` (모든 세트 ${item?.repMax}회 @9 이하면 증량)`) };
};

// ───────── 성장 추세 ─────────

export interface RoutineTrendPoint { date: ISODate; L: number | null; R: number | null; both: number | null }
export interface RoutineTrend { ability: string; exerciseId: string; rom: string; name: string; points: RoutineTrendPoint[] }

/** 추적 4종목(Back Pressure·Cupping·Pronation·Side Pressure)의 세션별 팔별 추정 1RM(세션 최고값) */
export const armRoutineTrends = (db: Db): RoutineTrend[] =>
  ARM_ROUTINE_ITEMS.filter((i) => i.tracked).map((item) => {
    const sets = routineSets(db, item.exerciseId, item.rom);
    const dates = [...new Set(sets.map((p) => p.sessionDate))].sort();
    const best = (d: ISODate, side: Side) => {
      const v = sets.filter((p) => p.sessionDate === d && p.side === side).map((p) => e1Of(p)).filter((x): x is number => x !== null);
      return v.length ? Math.round(Math.max(...v) * 10) / 10 : null;
    };
    return {
      ability: item.tracked!, exerciseId: item.exerciseId, rom: item.rom, name: db.exercises[item.exerciseId]?.name ?? item.exerciseId,
      points: dates.map((d) => ({ date: d, L: best(d, 'L'), R: best(d, 'R'), both: best(d, 'both') })).filter((p) => p.L !== null || p.R !== null || p.both !== null),
    };
  });
