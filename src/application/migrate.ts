// 한 번만 실행하는 데이터 변환. 수행 기록·계수·ARM 데이터는 건드리지 않는다.
import type { Db, Exercise, ExerciseState, Patch, PlannedSet, PrescriptionInstance, PrescriptionTemplate, ProgramDayTemplate, ProgramVersion, SetGroupSpec } from '../domain/types';
import { CONV_MAIN_ITEM, DEFAULT_EXERCISES, PAUSED_CONV_ITEM, V19C_DAYS } from '../domain/defaults';
import { dropUntouchedFuture, expandGroups, itemIdOf, nextEffectiveFrom } from './plan';
import { addDays, weekStart } from '../engine/dates';
import { Ctx } from './ctx';

export const MIGRATION_V19B = 'v19b-conv-slots';

/** 예전 보조 운동 → 슬롯과 기본 선택 운동 */
const SLOT_OF: Record<string, { slotId: string; exerciseId: string }> = {
  incline_db: { slotId: 'upper_chest', exerciseId: 'incline_machine' },
  cs_row: { slotId: 'horizontal_pull', exerciseId: 'linear_row' },
  cable_lateral: { slotId: 'lateral_delt', exerciseId: 'cable_lateral' },
  rev_pec_deck: { slotId: 'posterior_delt', exerciseId: 'rev_pec_deck' },
  oh_triceps: { slotId: 'triceps', exerciseId: 'oh_triceps' },
  leg_ext: { slotId: 'knee_extension', exerciseId: 'leg_ext' },
  leg_curl: { slotId: 'knee_flexion', exerciseId: 'leg_curl' },
  hlr: { slotId: 'abs', exerciseId: 'hlr' },
  dips_volume: { slotId: 'lower_chest', exerciseId: 'dips_volume' },
  pullup_volume: { slotId: 'vertical_pull', exerciseId: 'pullup_volume' },
};

/**
 * 요일 구성 변환(순수 함수): 화요일 Sumo Top+Backoff → Conventional Main, 금요일 Conventional Straight → Paused Conventional,
 * 보조 운동 → 슬롯 처방. 세트 수는 바꾸지 않는다(금요일 데드리프트만 명세대로 3세트로 시작).
 */
export const transformDaysV19B = (days: ProgramDayTemplate[]): ProgramDayTemplate[] => {
  const out = structuredClone(days);
  for (const d of out) {
    d.items = d.items.map((it): PrescriptionTemplate => {
      if (it.exerciseId === 'comp_sumo' && it.model === 'top_backoff') return { ...structuredClone(CONV_MAIN_ITEM), required: it.required };
      if (it.exerciseId === 'conv_dl' && it.model === 'straight_linear') return structuredClone(PAUSED_CONV_ITEM);
      const m = !it.slotId ? SLOT_OF[it.exerciseId] : undefined;
      return m ? { ...it, slotId: m.slotId, exerciseId: m.exerciseId } : it;
    });
    // 금요일 순서: Paused Conventional → RDL → 나머지
    const pi = d.items.findIndex((x) => x.exerciseId === 'paused_conv');
    const ri = d.items.findIndex((x) => x.exerciseId === 'rdl');
    if (pi > -1 && ri > -1 && pi > ri) { const [p] = d.items.splice(pi, 1); d.items.splice(ri, 0, p); }
  }
  return out;
};

/** 새 운동을 라이브러리에 넣고, 예전 기본 운동에 새 속성을 채운다. 사용자가 바꾼 값은 유지 */
const exercisePatch = (db: Db): Exercise[] => {
  const out: Exercise[] = [];
  for (const d of DEFAULT_EXERCISES) {
    const cur = db.exercises[d.id];
    if (!cur) { out.push(d); continue; }
    if (d.id === 'conv_dl' && cur.role === 'strength') {
      // 화요일 메인 리프트가 되므로 이름·역할만 바꾼다(id·기록·진행 상태는 그대로)
      out.push({ ...cur, name: cur.name === 'Conventional Deadlift' ? d.name : cur.name, role: 'comp' });
    }
  }
  return out;
};

export const migrateV19B = (db: Db, ctx: Ctx): Patch | null => {
  if (db.settings.migrations?.includes(MIGRATION_V19B)) return null;
  const exercises = exercisePatch(db);
  const patch: Patch = { put: { exercises }, settings: { migrations: [...(db.settings.migrations ?? []), MIGRATION_V19B] } };
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  if (latest) {
    const days = transformDaysV19B(latest.days);
    if (JSON.stringify(days) !== JSON.stringify(latest.days)) {
      // 지난 주·이번 주 계획은 그대로 두고, 프로그램 시작 전이면 시작 주부터, 시작 후면 다음 주부터 적용
      const effectiveFrom = nextEffectiveFrom(db, ctx.today, '2000-01-03');
      const version: ProgramVersion = {
        id: `pv-${ctx.newId()}`, name: latest.name, version: latest.version + 1, createdAt: ctx.now, effectiveFrom, days,
        changeNote: 'B안: 화 Conventional Main, 금 Paused Conventional, 보조 운동 슬롯화',
      };
      // 새 운동이 아직 없는 상태에서 계산하지 않도록 exercises를 먼저 반영한 db로 미래 계획을 정리
      const drop = dropUntouchedFuture(db, effectiveFrom);
      patch.put!.versions = [version];
      patch.del = drop.del;
    }
  }
  return patch;
};

/** 예전 기본 이름 → 새 이름(Competition → Comp, Stop-and-go는 Comp 없이). 사용자가 직접 바꾼 이름은 건드리지 않는다 */
const RENAMES: Record<string, string> = {
  'Competition Low-bar Squat': 'Comp Low-bar Squat',
  'Competition Paused Bench': 'Comp Paused Bench',
  'Competition Conventional Deadlift': 'Comp Conventional Deadlift',
  'Conventional Deadlift': 'Comp Conventional Deadlift',
  'Competition Sumo Deadlift': 'Comp Sumo Deadlift',
  'Competition Stop-and-go Bench': 'Stop-and-go Bench',
};

/** 운동 이름과 처방 스냅샷의 표시 이름만 바꾼다(id·기록은 그대로). 바꿀 것이 없으면 null */
export const migrateNames = (db: Db): Patch | null => {
  const exercises = Object.values(db.exercises).filter((e) => RENAMES[e.name] && (e.name !== 'Conventional Deadlift' || e.id === 'conv_dl')).map((e) => ({ ...e, name: RENAMES[e.name] }));
  const instances = Object.values(db.instances).filter((i) => RENAMES[i.exerciseName] && (i.exerciseName !== 'Conventional Deadlift' || i.exerciseId === 'conv_dl'))
    .map((i) => ({ ...i, exerciseName: RENAMES[i.exerciseName], rev: i.rev + 1 }));
  return exercises.length || instances.length ? { put: { exercises, instances } } : null;
};

export const MIGRATION_V19C = 'v19c-arm-day-split';

/**
 * ARM 날 분산 구성(V19C_DAYS)으로 바꾼다. 적용은 이번 주부터, 실제로는 오늘 이후 아직 손대지 않은 계획만 새로 만든다.
 * 지난 날짜·기록을 남긴 세션·옮긴 세션은 그대로다. 수행 기록·계수·ARM 데이터는 바뀌지 않는다.
 */
export const migrateV19C = (db: Db, ctx: Ctx): Patch | null => {
  if (db.settings.migrations?.includes(MIGRATION_V19C)) return null;
  const marker = { migrations: [...(db.settings.migrations ?? []), MIGRATION_V19C] };
  const exercises = DEFAULT_EXERCISES.filter((d) => !db.exercises[d.id]);
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  if (!latest) return { put: { exercises }, settings: marker };
  const start = db.settings.programStart;
  const effectiveFrom = !start ? '2000-01-03' : weekStart(start) <= weekStart(ctx.today) ? weekStart(ctx.today) : weekStart(start);
  const version: ProgramVersion = {
    id: `pv-${ctx.newId()}`, name: latest.name, version: latest.version + 1, createdAt: ctx.now, effectiveFrom, days: structuredClone(V19C_DAYS),
    changeNote: 'ARM 날 분산: 월·수·금 보조를 화·목으로, Larsen·레그 익스텐션 제외, Military Press 추가',
  };
  // 오늘 이후의 손대지 않은 계획만 지워 새 구성으로 다시 만든다(오늘 이미 시작한 세션은 그대로)
  const fromDate = start && start > ctx.today ? start : ctx.today;
  return { put: { exercises, versions: [version] }, del: dropUntouchedFuture(db, fromDate).del, settings: marker };
};

/** 오늘부터 적용하는 프로그램 버전 변경(이번 주 버전으로 저장하고, 오늘 이후 손대지 않은 계획만 다시 만든다) */
const fromTodayVersion = (db: Db, ctx: Ctx, days: ProgramDayTemplate[], changeNote: string): Pick<Patch, 'put' | 'del'> | null => {
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  if (!latest) return null;
  const start = db.settings.programStart;
  const effectiveFrom = !start ? '2000-01-03' : weekStart(start) <= weekStart(ctx.today) ? weekStart(ctx.today) : weekStart(start);
  const version: ProgramVersion = { id: `pv-${ctx.newId()}`, name: latest.name, version: latest.version + 1, createdAt: ctx.now, effectiveFrom, days, changeNote };
  const fromDate = start && start > ctx.today ? start : ctx.today;
  return { put: { versions: [version] }, del: dropUntouchedFuture(db, fromDate).del };
};

export const MIGRATION_V19D = 'v19d-iso-rpe9-sng5';
/** 고립 보조 운동 항목(목표 @8~9, 상한 9) */
export const ISOLATION_ITEMS = ['tue_lat', 'thu_lat', 'thu_rpd', 'thu_tri', 'tue_legcurl', 'fri_legcurl'];

/** 고립 보조 운동은 실패 직전 1~2회까지(@8~9, 상한 9), Stop-and-go Bench는 4 → 5세트. 나머지는 그대로 */
export const transformDaysV19D = (days: ProgramDayTemplate[]): ProgramDayTemplate[] => days.map((d) => ({
  ...d,
  items: d.items.map((it) => {
    if (ISOLATION_ITEMS.includes(it.id)) return { ...it, groups: it.groups.map((g) => ({ ...g, targetRpe: 8.5, targetRpeMin: 8, targetRpeMax: 9, rpeCap: 9 })) };
    if (it.id === 'mon_sng') return { ...it, groups: it.groups.map((g) => ({ ...g, count: 5 })) };
    return it;
  }),
}));

export const migrateV19D = (db: Db, ctx: Ctx): Patch | null => {
  if (db.settings.migrations?.includes(MIGRATION_V19D)) return null;
  const marker = { migrations: [...(db.settings.migrations ?? []), MIGRATION_V19D] };
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  const days = latest ? transformDaysV19D(latest.days) : null;
  if (!latest || !days || JSON.stringify(days) === JSON.stringify(latest.days)) return { settings: marker };
  const v = fromTodayVersion(db, ctx, days, '고립 보조 운동 @8~9(상한 9), Stop-and-go Bench 5세트')!;
  return { ...v, settings: marker };
};

export const MIGRATION_V19E = 'v19e-dp-target-recheck';

/**
 * Double Progression 판정 기준을 목표 RPE 상단으로 바꾼 뒤, 예전 규칙으로 이미 증량된 운동을 다시 판정할 처방 목록.
 * 직전 판정이 증량이고, 그 세션 최고 RPE가 목표 상단을 넘었고, 사용자가 다음 중량을 직접 바꾸지 않은 경우만.
 */
export const dpRecheckTargets = (db: Db): string[] => {
  if (db.settings.migrations?.includes(MIGRATION_V19E)) return [];
  const out: string[] = [];
  for (const st of Object.values(db.exStates)) {
    const d = st.lastDecision;
    if (!d || d.action !== 'increase' || st.nextLoad !== d.nextLoad) continue;
    const inst = db.instances[d.instanceId];
    if (!inst || inst.model !== 'double_progression' || inst.deload) continue;
    const g = inst.groups[0];
    const goal = Math.min(g.targetRpeMax ?? g.targetRpe ?? g.rpeCap, g.rpeCap);
    const rpes = Object.values(db.performed).filter((p) => !p.deleted && p.instanceId === inst.id && p.plannedSetId !== null && p.type !== 'warmup' && !p.assist && p.rpe !== undefined).map((p) => p.rpe as number);
    if (rpes.length && Math.max(...rpes) > goal) out.push(inst.id);
  }
  return out;
};

/* ---------------- V1.9.2 ---------------- */

export const V192_KEY = 'v1.9.2';
export const V192_NAME = 'V1.9.2 Off-season Powerbuilding';
export const V192_NOTE = 'Larsen / Backoff Volume / RPE & Accessory Quality Update';

/** 월요일 Stop-and-go Bench 자리에 들어가는 Larsen Bench(다리 지지 없음, Feet-up Bench와 다른 운동) */
export const LARSEN_ITEM: PrescriptionTemplate = {
  id: 'mon_larsen', exerciseId: 'larsen_bench', model: 'double_progression', required: true, dpCriterion: 'all_sets',
  note: 'Larsen Standard(다리를 들지 않고 바닥에서 떼어 leg drive 제거). 첫 세트 @7, 마지막 ≤8',
  groups: [{ type: 'volume', count: 3, repMin: 6, repMax: 8, targetRpe: 7, targetRpeMin: 7, targetRpeMax: 8, rpeCap: 8 }],
};

/** 선택: 월요일 Comp Bench 기술 연습(기본 프로그램 세트 수에 넣지 않음, 진행 판정 없음) */
export const BENCH_PRACTICE_ITEM: PrescriptionTemplate = {
  id: 'mon_bench_tech', exerciseId: 'comp_bench', model: 'double_progression', required: false, practice: true,
  note: 'Comp 자세·언랙·정지·leg drive 패턴 유지용 기술 연습. Comp Bench 진행·계수에 반영하지 않음',
  groups: [{ type: 'volume', count: 2, repMin: 2, repMax: 3, targetRpe: 5.5, targetRpeMin: 5, targetRpeMax: 6, rpeCap: 6 }],
};

/** 보조 복합 운동(로우·인클라인 머신): 마지막 세트 ≤8.5 허용 */
const COMPOUND_ACC_ITEMS = ['tue_row', 'thu_row', 'wed_incline'];

/**
 * V1.9.2 변환(순수 함수). 사용자가 바꾼 값은 덮어쓰지 않는다: 바꾸려는 값이 기존 기본값일 때만 바꾸고, 아니면 건너뛴 항목으로 알린다.
 * - Squat·Conventional Backoff 4 → 3, High-bar 4 → 3세트
 * - 월요일 Stop-and-go Bench(mon_sng) → Larsen Bench 3×6~8(새 항목 id, SnG 기록·배정과 섞이지 않음)
 * - 로우·인클라인 머신 상한 8 → 8.5
 */
export const transformDaysV192 = (days: ProgramDayTemplate[]): { days: ProgramDayTemplate[]; changes: string[]; skipped: string[] } => {
  const out = structuredClone(days);
  const changes: string[] = []; const skipped: string[] = [];
  const all = out.flatMap((d) => d.items);
  const find = (id: string) => all.find((x) => x.id === id);
  const setCount = (id: string, type: string, from: number, to: number, label: string) => {
    const it = find(id); const g = it?.groups.find((x) => x.type === type);
    if (!g) { skipped.push(`${label}: 항목이 없어 건너뜀`); return; }
    if (g.count === from) { g.count = to; changes.push(`${label} ${from} → ${to}세트`); }
    else if (g.count !== to) skipped.push(`${label}: 지금 ${g.count}세트로 직접 바꾼 값이라 유지`);
  };
  setCount('mon_sq', 'backoff', 4, 3, 'Comp Squat Backoff');
  setCount('tue_conv', 'backoff', 4, 3, 'Comp Conventional Backoff');
  setCount('wed_hsq', 'volume', 4, 3, 'High-bar Squat');
  for (const d of out) {
    const i = d.items.findIndex((x) => x.id === 'mon_sng');
    if (i > -1) { d.items.splice(i, 1, structuredClone(LARSEN_ITEM)); changes.push('Stop-and-go Bench 5×8~10 → Larsen Bench 3×6~8 @7~8'); }
  }
  if (!all.some((x) => x.id === 'mon_sng') && !out.some((d) => d.items.some((x) => x.id === 'mon_larsen'))) skipped.push('Stop-and-go Bench 항목이 없어 Larsen을 넣지 않음');
  for (const id of COMPOUND_ACC_ITEMS) {
    const g = find(id)?.groups[0];
    if (g && g.rpeCap === 8) { g.rpeCap = 8.5; changes.push(`${id === 'wed_incline' ? 'Incline Chest Press' : 'Row'}(${id}) 마지막 세트 상한 8 → 8.5`); }
  }
  return { days: out, changes, skipped };
};

/** 최신 버전에 V1.9.2 변환을 적용했을 때의 변경 미리보기 */
export const previewV192 = (db: Db) => {
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  if (!latest) return null;
  const r = transformDaysV192(latest.days);
  const count = (days: ProgramDayTemplate[]) => days.reduce((n, d) => n + d.items.filter((x) => !x.practice).reduce((m, x) => m + x.groups.reduce((k, g) => k + g.count, 0), 0), 0);
  return { ...r, before: count(latest.days), after: count(r.days), from: latest };
};

/**
 * 사용자 승인으로 V1.9.2 적용: 새 버전(이전 버전은 그대로 보존)을 이번 주부터 만들고, 오늘 이후 아직 손대지 않은 계획만 새 처방으로 다시 만든다.
 * 이미 기록한 세션·진행 중 세션·옮긴 세션·지난 날짜는 바뀌지 않는다. 기록·계수·진행 상태·슬롯 배정·ARM은 건드리지 않는다.
 */
export const applyV192 = (db: Db, ctx: Ctx): Patch => {
  const pv = previewV192(db);
  if (!pv) return { settings: { programUpdates: { ...db.settings.programUpdates, [V192_KEY]: { status: 'applied', at: ctx.now, changes: [] } } } };
  if (db.settings.programUpdates?.[V192_KEY]?.status === 'applied') throw new Error('이미 적용한 업데이트입니다');
  const v = fromTodayVersion(db, ctx, pv.days, V192_NOTE)!;
  const version = { ...v.put!.versions![0], name: V192_NAME };
  return {
    put: { versions: [version] }, del: v.del,
    settings: { programUpdates: { ...db.settings.programUpdates, [V192_KEY]: { status: 'applied', at: ctx.now, versionId: version.id, changes: [...pv.changes, ...pv.skipped.map((x) => `유지: ${x}`)] } } },
  };
};

export const dismissV192 = (db: Db, ctx: Ctx): Patch => ({ settings: { programUpdates: { ...db.settings.programUpdates, [V192_KEY]: { status: 'dismissed', at: ctx.now } } } });

/** 기록이 하나도 없는 새 설치면 바로 적용할지(지킬 기록·계획이 없음) */
export const isFreshInstall = (db: Db): boolean => !Object.values(db.performed).some((p) => !p.deleted);

/** 월요일 Comp Bench 기술 연습 켜기/끄기: 새 버전을 오늘부터(손대지 않은 계획만) */
export const setBenchPractice = (db: Db, on: boolean, ctx: Ctx): Patch => {
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  if (!latest) throw new Error('프로그램이 없습니다');
  const has = latest.days.some((d) => d.items.some((x) => x.id === BENCH_PRACTICE_ITEM.id));
  if (has === on) return {};
  const days = structuredClone(latest.days).map((d) => {
    if (!on) return { ...d, items: d.items.filter((x) => x.id !== BENCH_PRACTICE_ITEM.id) };
    if (d.weekday !== 1) return d;
    const i = d.items.findIndex((x) => x.id === 'mon_larsen' || x.id === 'mon_sng');
    const items = [...d.items];
    items.splice(i > -1 ? i : items.length, 0, structuredClone(BENCH_PRACTICE_ITEM));
    return { ...d, items };
  });
  const v = fromTodayVersion(db, ctx, days, on ? '월요일 Comp Bench 기술 연습 추가(선택)' : '월요일 Comp Bench 기술 연습 제외')!;
  return { put: { versions: [{ ...v.put!.versions![0], name: latest.name }] }, del: v.del };
};

/* ---------------- 중량 풀업: 화 3×3, 금 4×5 ---------------- */

export const MIGRATION_PULLUP_SPLIT = 'pullup-tue3x3-fri4x5';
/** 화요일 Weighted Pull-up (Strength): 3×3 @7~8 상한 8, 선형 증량(무거운 날, ARM 없는 날) */
export const PULLUP_TUE_GROUPS: SetGroupSpec[] = [{ type: 'straight', count: 3, reps: 3, targetRpe: 7.5, targetRpeMin: 7, targetRpeMax: 8, rpeCap: 8 }];
/** 금요일 Weighted Pull-up (Volume): 4×5 @6.5~7.5 상한 8, 선형 증량(데드리프트·ARM 뒤라 한 단계 가볍게) */
export const PULLUP_FRI_GROUPS: SetGroupSpec[] = [{ type: 'straight', count: 4, reps: 5, targetRpe: 7, targetRpeMin: 6.5, targetRpeMax: 7.5, rpeCap: 8 }];
const PULLUP_ITEMS: Record<string, SetGroupSpec[]> = { tue_pull: PULLUP_TUE_GROUPS, fri_pullv: PULLUP_FRI_GROUPS };

/** 순수 변환: 두 풀업 항목을 선형 증량 Straight Set으로 */
export const transformDaysPullup = (days: ProgramDayTemplate[]): ProgramDayTemplate[] =>
  structuredClone(days).map((d) => ({
    ...d,
    items: d.items.map((it) => (PULLUP_ITEMS[it.id] ? { ...it, model: 'straight_linear' as const, groups: structuredClone(PULLUP_ITEMS[it.id]), dpCriterion: undefined } : it)),
  }));

/**
 * 오늘부터 적용: 새 버전(이전 버전 보존) + 오늘 이후 손대지 않은 계획 교체.
 * 오늘 세션을 이미 시작했어도 풀업 세트를 아직 하나도 안 했으면 그 처방만 바꾼다. 지난 기록은 그대로.
 * 반복 구성이 바뀌어 예전 다음 중량(5회·8~12회 기준)은 맞지 않으므로 비우고, 첫 세트는 e1RM에서 다시 계산한다.
 */
export const applyPullupSplit = (db: Db, ctx: Ctx): Patch => {
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  if (!latest || !latest.days.some((d) => d.items.some((x) => PULLUP_ITEMS[x.id]))) return { settings: { migrations: [...(db.settings.migrations ?? []), MIGRATION_PULLUP_SPLIT] } };
  const v = fromTodayVersion(db, ctx, transformDaysPullup(latest.days), '중량 풀업: 화 3×3 @7~8, 금 4×5 @6.5~7.5(선형 증량)')!;
  const dropped = new Set(v.del?.instances ?? []);
  const instances: PrescriptionInstance[] = []; const plannedSets: PlannedSet[] = []; const delSets: string[] = [];
  for (const inst of Object.values(db.instances)) {
    const item = itemIdOf(inst);
    if (inst.track !== 'pb' || !PULLUP_ITEMS[item] || inst.originalDate < ctx.today || dropped.has(inst.id) || inst.id.includes('~')) continue;
    const sets = Object.values(db.plannedSets).filter((s) => s.instanceId === inst.id);
    if (sets.some((s) => s.status !== 'planned') || Object.values(db.performed).some((p) => !p.deleted && p.instanceId === inst.id)) continue;
    const groups = structuredClone(PULLUP_ITEMS[item]);
    instances.push({ ...inst, model: 'straight_linear', groups, dpCriterion: undefined, rev: inst.rev + 1 });
    delSets.push(...sets.map((s) => s.id));
    const d = sets[0] ?? { workoutId: inst.workoutId, originalDate: inst.originalDate, plannedDate: inst.originalDate };
    expandGroups(groups).forEach((g, i) => plannedSets.push({
      id: `${inst.id}:p${i}`, instanceId: inst.id, workoutId: d.workoutId, track: 'pb', exerciseId: inst.exerciseId, index: i,
      ...g, originalDate: d.originalDate, plannedDate: d.plannedDate, status: 'planned', inOriginalPlan: true, rev: 1,
    }));
  }
  const exStates = ['pullup_strength', 'pullup_volume'].map((id) => db.exStates[id]).filter((s): s is ExerciseState => !!s && s.nextLoad != null)
    .map((s) => ({ ...s, nextLoad: null, updatedAt: ctx.now }));
  const pv = db.exercises.pullup_volume;
  return {
    put: {
      versions: v.put!.versions, instances, plannedSets, exStates,
      ...(pv && !pv.effortMode ? { exercises: [{ ...pv, effortMode: 'rpe' as const }] } : {}),
    },
    del: { ...v.del, plannedSets: [...(v.del?.plannedSets ?? []), ...delSets] },
    settings: { migrations: [...(db.settings.migrations ?? []), MIGRATION_PULLUP_SPLIT] },
  };
};

// ───────── 데드리프트 메인을 스모로(사용자 결정, 2026-12-16) ─────────
export const MIGRATION_SUMO_MAIN = 'sumo-main-v1';
/** 금요일 Paused Sumo: 무릎 바로 위 2초 정지, 3×3 @7~7.5 상한 8, 선형 증량(장골근 부담 때문에 3회 고정) */
export const PAUSED_SUMO_ITEM: PrescriptionTemplate = {
  id: 'fri_psumo', exerciseId: 'paused_sumo', model: 'straight_linear', required: true,
  note: '바닥에서 출발해 무릎 바로 위에서 2초 정지 후 끝까지. 정지하는 동안 가슴을 들고 흉추를 편 채 버팁니다. 발끝은 시합보다 더 벌리지 않습니다',
  groups: [{ type: 'straight', count: 3, reps: 3, targetRpe: 7, targetRpeMin: 7, targetRpeMax: 7.5, rpeCap: 8 }],
};
/** 금요일 Hip Thrust: 2×6~8 @7~8(둔근으로 마무리하는 락아웃), Double Progression */
export const HIP_THRUST_ITEM: PrescriptionTemplate = {
  id: 'fri_hipthrust', exerciseId: 'hip_thrust', slotId: 'hip_extension', model: 'double_progression', required: false, dpCriterion: 'all_sets',
  groups: [{ type: 'volume', count: 2, repMin: 6, repMax: 8, targetRpe: 7.5, targetRpeMin: 7, targetRpeMax: 8, rpeCap: 8 }],
};

/**
 * 화 Comp Conventional(Top+Backoff) → Comp Sumo(Top 4회 + Backoff 같은 세트 수 × 3회: 넓은 스탠스 고반복이 장골근에 부담),
 * 금 Paused Conventional → Paused Sumo(무릎 위 2초), 금 레그컬 → 힙 쓰러스트. 순수 함수
 */
export const transformDaysSumo = (days: ProgramDayTemplate[]): ProgramDayTemplate[] => days.map((d) => ({
  ...d,
  items: d.items.map((it): PrescriptionTemplate => {
    if (it.exerciseId === 'conv_dl' && it.model === 'top_backoff') {
      return { ...structuredClone(it), id: 'tue_sumo', exerciseId: 'comp_sumo', groups: it.groups.map((g) => (g.type === 'backoff' ? { ...g, reps: 3 } : { ...g })) };
    }
    if (it.exerciseId === 'paused_conv') return structuredClone(PAUSED_SUMO_ITEM);
    if (d.weekday === 5 && (it.slotId === 'knee_flexion' || it.exerciseId === 'leg_curl' || it.exerciseId === 'lying_leg_curl')) return structuredClone(HIP_THRUST_ITEM);
    return it;
  }),
}));

export const applySumoMain = (db: Db, ctx: Ctx): Patch => {
  const marker = { migrations: [...(db.settings.migrations ?? []), MIGRATION_SUMO_MAIN] };
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  const exercises = DEFAULT_EXERCISES.filter((e) => ['paused_sumo', 'hip_thrust'].includes(e.id) && !db.exercises[e.id]);
  if (!latest || !latest.days.some((d) => d.items.some((x) => x.exerciseId === 'conv_dl' || x.exerciseId === 'paused_conv'))) {
    return { ...(exercises.length ? { put: { exercises } } : {}), settings: marker };
  }
  const v = fromTodayVersion(db, ctx, transformDaysSumo(latest.days), '데드리프트 메인을 스모로: 화 Comp Sumo(Backoff 3회), 금 Paused Sumo 3×3(무릎 위 2초), 금 레그컬 → 힙 쓰러스트')!;
  // 오래된 스모 진행값이 남아 있으면 지우고 새로 시작(최근 기록으로 다시 계산)
  const exStates = ['comp_sumo'].map((id) => db.exStates[id]).filter((s): s is ExerciseState => !!s && s.nextLoad != null).map((s) => ({ ...s, nextLoad: null, updatedAt: ctx.now }));
  return { put: { versions: v.put!.versions, ...(exercises.length ? { exercises } : {}), ...(exStates.length ? { exStates } : {}) }, del: v.del, settings: marker };
};

// ───────── 새 루틴: 체감 4단계 Top 3회 + 백오프, 올드스쿨 보조(사용자 설문, 2026-12-17부터) ─────────
export const MIGRATION_BAND = 'band-program-v1';
type G = SetGroupSpec;
/** 단일 목표 RPE: 화면에는 목표 하나만, 증량 판단은 목표 +0.5까지 */
const one = (type: G['type'], count: number, reps: number, rpe: number, cap: number): G => ({ type, count, reps, repMin: reps, repMax: reps, targetRpe: rpe, targetRpeMin: rpe, targetRpeMax: rpe + 0.5, rpeCap: cap });
const bandItem = (id: string, exerciseId: string, topReps: number, boSets: number, boReps: number, boRpe: number): PrescriptionTemplate => ({
  id, exerciseId, model: 'top_backoff', scheme: 'band', required: true,
  groups: [one('top', 1, topReps, 8, 9), one('backoff', boSets, boReps, boRpe, 8.5)],
});
const straightItem = (id: string, exerciseId: string, sets: number, reps: number, rpe: number, note?: string): PrescriptionTemplate => ({
  id, exerciseId, model: 'straight_linear', required: true, ...(note ? { note } : {}), groups: [one('straight', sets, reps, rpe, Math.min(10, rpe + 1))],
});
/** 보조(품질 기록) 고정 반복: Double Progression으로 상단=하단 */
const accItem = (id: string, exerciseId: string, sets: number, reps: number, rpe: number, note?: string): PrescriptionTemplate => ({
  id, exerciseId, model: 'double_progression', required: false, dpCriterion: 'all_sets', ...(note ? { note } : {}), groups: [one('volume', sets, reps, rpe, Math.min(10, rpe + 1))],
});
/** Myo-reps: 활성 1×15 @9 + 미니 3×5(20초 휴식). 활성 세트로만 진행 판정 */
const myoItem = (id: string, exerciseId: string): PrescriptionTemplate => ({
  id, exerciseId, model: 'double_progression', required: false, dpCriterion: 'all_sets', myo: true,
  note: 'Myo-reps: 활성 세트 15회(1회 남기고) → 20초 쉬고 5회 × 3. 활성 세트가 15회를 넘으면 다음에 증량',
  groups: [one('volume', 1, 15, 9, 10), { ...one('volume', 3, 5, 9, 10) }],
});

export const BAND_DAYS: ProgramDayTemplate[] = [
  { weekday: 1, label: '월', items: [
    bandItem('b_mon_squat', 'comp_squat', 3, 3, 5, 7.5),
    straightItem('b_mon_cgbp', 'close_grip_bench', 3, 6, 8),
    accItem('b_mon_dipsv', 'dips_volume', 2, 8, 8),
    straightItem('b_mon_bss', 'bss_db', 2, 8, 8, '다리당 8회. 중량은 덤벨 한 개 무게'),
  ] },
  { weekday: 2, label: '화', items: [
    bandItem('b_tue_sumo', 'comp_sumo', 2, 3, 3, 7),
    straightItem('b_tue_pull', 'pullup_strength', 3, 3, 8),
    straightItem('b_tue_dbrow', 'db_row_1arm', 2, 10, 9, '벤치에 손·무릎을 지지하고 팔당 10회'),
    myoItem('b_tue_legcurl', 'lying_leg_curl'),
    accItem('b_tue_hlr', 'hlr', 2, 12, 8),
  ] },
  { weekday: 3, label: '수', items: [
    bandItem('b_wed_bench', 'comp_bench', 3, 4, 5, 7.5),
    straightItem('b_wed_psq', 'pause_squat', 3, 4, 7.5, '하단 시합 깊이에서 2초 정지. 정지 중 무릎·상체 각도 유지'),
    accItem('b_wed_incline', 'incline_db', 2, 10, 9),
    myoItem('b_wed_lat', 'db_lateral'),
  ] },
  { weekday: 4, label: '목', items: [
    bandItem('b_thu_dips', 'dips_strength', 3, 2, 6, 7.5),
    bandItem('b_thu_ohp', 'ohp', 5, 2, 8, 7.5),
    accItem('b_thu_pulldown', 'lat_pulldown', 2, 10, 9),
    myoItem('b_thu_rdf', 'rear_delt_fly'),
    straightItem('b_thu_skull', 'ez_skull', 2, 10, 9),
  ] },
  { weekday: 5, label: '금', items: [
    { ...straightItem('b_fri_psumo', 'paused_sumo', 3, 3, 7.5), note: '바닥에서 출발해 무릎 바로 위에서 2초 정지 후 끝까지. 정지 중 가슴을 들고 흉추를 편 채 버팁니다. 발끝은 시합보다 더 벌리지 않습니다' },
    straightItem('b_fri_rdl', 'rdl', 2, 6, 8),
    straightItem('b_fri_bext', 'weighted_back_ext', 2, 8, 8, '원판을 가슴에 안고. 엉덩이로 올라온 뒤 마지막에 흉추까지 펴고 1초 정지'),
    straightItem('b_fri_pullv', 'pullup_volume', 4, 5, 7.5),
    accItem('b_fri_crow', 'seated_cable_row', 2, 10, 9),
  ] },
];
/** 반복수가 바뀌어 예전 다음 중량을 쓰면 안 되는 운동(처음엔 추정 1RM에서 다시 계산) */
const BAND_RESET = ['comp_squat', 'comp_bench', 'comp_sumo', 'dips_strength', 'ohp', 'rdl', 'dips_volume'];
const BAND_NEW_EX = ['close_grip_bench', 'pause_squat', 'bss_db', 'db_row_1arm', 'db_lateral', 'ez_skull', 'weighted_back_ext', 'paused_sumo'];

/** 새 루틴 적용: 이번 주 버전으로 만들고, 내일부터 손대지 않은 세션만 새 처방으로 다시 생성(오늘 이전·오늘은 그대로) */
export const applyBandProgram = (db: Db, ctx: Ctx, startDate?: string): Patch => {
  const start = startDate ?? addDays(ctx.today, 1);
  const marker = { migrations: [...(db.settings.migrations ?? []), MIGRATION_BAND], bandStart: start };
  const latest = Object.values(db.versions).sort((a, b) => b.version - a.version)[0];
  const exercises = DEFAULT_EXERCISES.filter((e) => BAND_NEW_EX.includes(e.id) && !db.exercises[e.id]);
  if (!latest) return { ...(exercises.length ? { put: { exercises } } : {}), settings: marker };
  const ps = db.settings.programStart;
  const effectiveFrom = !ps ? '2000-01-03' : weekStart(ps) <= weekStart(start) ? weekStart(start) : weekStart(ps);
  const version: ProgramVersion = { id: `pv-${ctx.newId()}`, name: latest.name, version: latest.version + 1, createdAt: ctx.now, effectiveFrom, days: structuredClone(BAND_DAYS),
    changeNote: '새 루틴: Top 3회(스모 2회) + 백오프, 체감 4단계 진행, 단일 목표 RPE, 올드스쿨 보조, Myo-reps' };
  const exStates = BAND_RESET.map((id) => db.exStates[id]).filter((x): x is ExerciseState => !!x && x.nextLoad != null).map((x) => ({ ...x, nextLoad: null, updatedAt: ctx.now }));
  // 팔씨름 루틴의 앞으로 세션도 단일 목표 RPE로 다시 만들도록 손대지 않은 것만 지운다
  const pbDel = dropUntouchedFuture(db, start).del!;
  for (const w of Object.values(db.workouts)) {
    if (!w.armRoutine || w.originalDate < start) continue;
    const sets = Object.values(db.plannedSets).filter((x) => x.workoutId === w.id);
    const untouched = sets.every((x) => x.status === 'planned' && x.plannedDate === x.originalDate) && !Object.values(db.performed).some((p) => !p.deleted && p.instanceId?.startsWith(`${w.id}:`));
    if (!untouched) continue;
    pbDel.workouts!.push(w.id); pbDel.plannedSets!.push(...sets.map((x) => x.id));
    pbDel.instances!.push(...Object.values(db.instances).filter((i) => i.workoutId === w.id).map((i) => i.id));
  }
  return {
    put: { versions: [version], ...(exercises.length ? { exercises } : {}), ...(exStates.length ? { exStates } : {}) },
    del: pbDel,
    settings: marker,
  };
};
