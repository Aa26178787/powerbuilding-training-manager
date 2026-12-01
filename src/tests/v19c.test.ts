// ARM 날 분산 구성(오늘부터 적용), Military Press 메인 리프트 처리, 항목별 운동 배정
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet } from '../domain/types';
import { activeSession, endSession, recordSet, setSeed } from '../application/session';
import { suggestForSet } from '../application/recommend';
import { assignItem, assignSlot, slotAchievement } from '../application/slots';
import { dpRecheckTargets, migrateV19C, migrateV19D, MIGRATION_V19C, transformDaysV19D } from '../application/migrate';
import { evaluateProgression } from '../application/session';
import { ensureWeeks } from '../application/plan';
import { applyPatch } from '../application/ctx';
import { conservativeE1RM, loadForTarget } from '../engine/e1rm';
import { plateBreakdown, roundLoad } from '../engine/rounding';
import { plateSetup } from '../domain/slots';
import { V19C_DAYS } from '../domain/defaults';
import { makeCtx, makeDb, run, START } from './helpers';

const MON = START; const TUE = '2026-12-01'; const THU = '2026-12-03'; const FRI = '2026-12-04';
const NEXT = (d: string) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 7); return t.toISOString().slice(0, 10); };
let N = 0;
const ctxAt = (date: string) => ({ ...makeCtx(date), newId: () => `c${(N += 1)}` });
const setsOf = (db: Db, inst: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === inst).sort((a, b) => a.index - b.index);
const dayItems = (db: Db, date: string) => Object.values(db.instances).filter((i) => i.originalDate === date).sort((a, b) => a.order - b.order);
const daySets = (db: Db, date: string) => Object.values(db.plannedSets).filter((s) => s.originalDate === date).length;

/** B안 프로그램으로 이번 주를 만들고 월요일 세션을 이미 한 상태에서, 화요일에 변환 */
const migrated = () => {
  let db = makeDb([MON, NEXT(MON)]);
  const ctx = ctxAt(MON);
  for (const s of setsOf(db, `pb:${MON}:mon_sq`)) db = run(db, recordSet(db, { plannedSetId: s.id, exerciseId: 'comp_squat', date: MON, weight: 140, reps: 5, rpe: 7.5 }, ctx));
  db = run(db, endSession(db, activeSession(db)!.id, ctx).patch);
  const before = db;
  db = applyPatch(db, migrateV19C(db, ctxAt(TUE))!);
  db = applyPatch(db, ensureWeeks(db, [MON, NEXT(MON)]));
  return { before, db };
};

describe('ARM 날 분산 구성', () => {
  it('요일별 세트: 월 11, 화 19, 수 11, 목 17, 금 14 = 72', () => {
    const count = (wd: number) => V19C_DAYS.find((d) => d.weekday === wd)!.items.reduce((n, i) => n + i.groups.reduce((m, g) => m + g.count, 0), 0);
    expect([1, 2, 3, 4, 5].map(count)).toEqual([11, 19, 11, 17, 14]);
    const ids = V19C_DAYS.flatMap((d) => d.items.map((i) => i.exerciseId));
    expect(ids).not.toContain('leg_ext');
    expect(ids).not.toContain('larsen_bench');
  });

  it('오늘(화)부터 새 구성, 이미 한 월요일 세션과 기록은 그대로. 한 번만 실행', () => {
    const { before, db } = migrated();
    expect(db.performed).toEqual(before.performed);
    expect(dayItems(db, MON).map((i) => i.exerciseId)).toEqual(dayItems(before, MON).map((i) => i.exerciseId));
    expect(dayItems(db, TUE).map((i) => i.exerciseId)).toEqual(['conv_dl', 'pullup_strength', 'linear_row', 'lateral_machine', 'leg_curl', 'hlr']);
    expect(dayItems(db, THU).map((i) => i.exerciseId)).toEqual(['dips_strength', 'ohp', 'cable_lateral', 'cs_row', 'rev_pec_deck', 'oh_triceps']);
    expect(dayItems(db, FRI).map((i) => i.exerciseId)).toEqual(['paused_conv', 'rdl', 'leg_curl', 'pullup_volume', 'hlr']);
    expect([TUE, '2026-12-02', THU, FRI].map((d) => daySets(db, d))).toEqual([19, 11, 17, 14]);
    expect([NEXT(MON)].map((d) => daySets(db, d))).toEqual([11]);
    expect(db.settings.migrations).toContain(MIGRATION_V19C);
    expect(migrateV19C(db, ctxAt(TUE))).toBeNull();
  });

  it('로우·레터럴은 화·목 주 2회(다음 주 전체 기준 6세트씩)', () => {
    const { db } = migrated();
    const rows = slotAchievement(db, { start: NEXT(MON), end: '2026-12-13' });
    const by = Object.fromEntries(rows.map((r) => [r.slotId, r]));
    expect(by.horizontal_pull.planned).toBe(6);
    expect(by.horizontal_pull.exercises.sort()).toEqual(['cs_row', 'linear_row']);
    expect(by.lateral_delt.planned).toBe(6);
    expect(by.knee_flexion.planned).toBe(5);
  });
});

describe('Military Press: 메인 리프트처럼 Top Set + Backoff', () => {
  it('Top 1×6 @7~8 + Backoff 2×6 첫 @7, RTS e1RM으로 계산, 바벨 원판 그림', () => {
    let { db } = migrated();
    const sets = setsOf(db, `pb:${THU}:thu_ohp`);
    expect(sets.map((s) => s.type)).toEqual(['top', 'backoff', 'backoff']);
    expect(sets[0]).toMatchObject({ reps: 6, targetRpe: 7.5, targetRpeMax: 8, rpeCap: 8 });
    expect(db.exercises.ohp).toMatchObject({ role: 'strength', barbell: true, fixed: true });
    // 기록이 없으면 가벼운 세트로 정한다(벤치 기록으로 환산하지 않음)
    expect(suggestForSet(db, sets[0], THU).needsCalibration).toBe(true);
    db = run(db, setSeed(db, 'ohp', { weight: 60, reps: 6, rpe: 8 }, makeCtx()));
    const top = suggestForSet(db, sets[0], THU);
    expect(top.load).toBe(roundLoad(loadForTarget(conservativeE1RM(60, 6, 8), 6, 7.5), 1.25, 'nearest'));
    db = run(db, recordSet(db, { plannedSetId: sets[0].id, exerciseId: 'ohp', date: THU, weight: top.load, reps: 6, rpe: 7.5 }, ctxAt(THU)));
    const bo = suggestForSet(db, sets[1], THU);
    expect(bo.kind).toBe('backoff');
    expect(bo.load!).toBeLessThan(top.load!);
    expect(plateSetup(db.exercises.ohp, db.settings)).toEqual({ base: 20 });
    expect(plateBreakdown(top.load!, 20, db.settings.plates)?.perSide.length).toBeGreaterThan(0);
  });
});

describe('항목별 운동 배정', () => {
  it('한 슬롯을 요일마다 다른 종목으로 나누면 슬롯 전체 배정은 적용하지 않는다', () => {
    let { db } = migrated();
    db = run(db, assignSlot(db, 'horizontal_pull', 'seated_cable_row', makeCtx(TUE)));
    db = applyPatch(db, ensureWeeks(db, [NEXT(MON)]));
    expect(db.instances[`pb:${NEXT(TUE)}:tue_row`].exerciseId).toBe('linear_row');
    expect(db.instances[`pb:${NEXT(THU)}:thu_row`].exerciseId).toBe('cs_row');
  });
  it('운동 변경을 이후 계획에 적용하면 그 요일 항목만 바뀐다', () => {
    let { db } = migrated();
    db = run(db, assignItem(db, 'thu_row', 'seated_cable_row', makeCtx(TUE), { fromDate: TUE }));
    expect(db.instances[`pb:${THU}:thu_row`].exerciseId).toBe('seated_cable_row');
    expect(db.instances[`pb:${NEXT(THU)}:thu_row`].exerciseId).toBe('seated_cable_row');
    expect(db.instances[`pb:${TUE}:tue_row`].exerciseId).toBe('linear_row');
    expect(db.instances[`pb:${NEXT(TUE)}:tue_row`].exerciseId).toBe('linear_row');
    // 새로 만드는 주에도 항목 배정을 따른다
    const fresh = applyPatch({ ...db, workouts: {}, instances: {}, plannedSets: {} }, ensureWeeks({ ...db, workouts: {}, instances: {}, plannedSets: {} }, [NEXT(MON)]));
    expect(fresh.instances[`pb:${NEXT(THU)}:thu_row`].exerciseId).toBe('seated_cable_row');
    expect(fresh.instances[`pb:${NEXT(TUE)}:tue_row`].exerciseId).toBe('linear_row');
  });
});

describe('고립 보조 @8~9(상한 9), SnG 5세트', () => {
  it('고립 운동만 상한 9로, 복합 보조·메인은 그대로. SnG 5세트, 주간 73세트', () => {
    const days = transformDaysV19D(V19C_DAYS);
    const items = days.flatMap((d) => d.items);
    const cap = (id: string) => items.find((i) => i.id === id)!.groups.map((g) => g.rpeCap);
    for (const id of ['tue_lat', 'thu_lat', 'thu_rpd', 'thu_tri', 'tue_legcurl', 'fri_legcurl']) {
      expect(cap(id)).toEqual([9]);
      expect(items.find((i) => i.id === id)!.groups[0]).toMatchObject({ targetRpeMin: 8, targetRpeMax: 9 });
    }
    for (const id of ['tue_row', 'thu_row', 'wed_incline', 'mon_dipsv', 'tue_hlr', 'mon_sq', 'thu_ohp', 'fri_rdl']) expect(cap(id).every((c) => c === 8)).toBe(true);
    expect(items.find((i) => i.id === 'mon_sng')!.groups[0].count).toBe(5);
    expect(items.reduce((n, i) => n + i.groups.reduce((m, g) => m + g.count, 0), 0)).toBe(73);
  });
  it('오늘부터: 남은 계획에 반영, 한 번만', () => {
    let { db } = migrated();
    db = applyPatch(db, migrateV19D(db, ctxAt(TUE))!);
    db = applyPatch(db, ensureWeeks(db, [MON, NEXT(MON)]));
    expect(setsOf(db, `pb:${THU}:thu_lat`).map((s) => s.rpeCap)).toEqual([9, 9, 9]);
    expect(setsOf(db, `pb:${NEXT(MON)}:mon_sng`)).toHaveLength(5);
    expect(migrateV19D(db, ctxAt(TUE))).toBeNull();
  });
});

describe('Double Progression 증량은 목표 RPE 상단 기준', () => {
  const run4 = (rpe: number, reps = 10) => {
    let db = makeDb();
    const date = '2026-12-02';
    const ctx = ctxAt(date);
    for (const s of setsOf(db, `pb:${date}:wed_hsq`)) db = run(db, recordSet(db, { plannedSetId: s.id, exerciseId: 'highbar_squat', date, weight: 130, reps, rpe }, ctx));
    db = run(db, endSession(db, activeSession(db)!.id, ctx).patch);
    return db.exStates.highbar_squat;
  };
  it('하이바(목표 @6.5~7, 상한 8): 10회 @7이면 증량', () => {
    expect(run4(7)).toMatchObject({ nextLoad: 132.5 });
    expect(run4(7).lastDecision?.action).toBe('increase');
  });
  it('10회를 채워도 @7.5~8이면 증량하지 않고 유지(실패로 세지 않음)', () => {
    const st = run4(8);
    expect(st.lastDecision?.action).toBe('hold');
    expect(st.nextLoad).toBe(130);
    expect(st.failStreak).toBe(0);
    expect(st.lastDecision?.reason).toMatch(/목표 상단 7/);
  });
  it('상한 8을 넘으면 지금처럼 실패로 센다', () => {
    const st = run4(8.5);
    expect(st.failStreak).toBe(1);
  });
});

describe('목표 범위 아래쪽 시작, 예전 증량 재판정', () => {
  it('하이바 첫 중량은 @6.5 기준(목표 @6.5~7), SnG는 @7 그대로', () => {
    let db = makeDb();
    db = run(db, setSeed(db, 'comp_squat', { weight: 170, reps: 5, rpe: 8 }, makeCtx()));
    db = run(db, setSeed(db, 'comp_bench', { weight: 110, reps: 5, rpe: 8 }, makeCtx()));
    const hb = suggestForSet(db, setsOf(db, `pb:2026-12-02:wed_hsq`)[0], '2026-12-02');
    expect(hb.basis).toMatchObject({ targetReps: 8, targetRpe: 6.5 });
    expect(hb.load).toBe(roundLoad(loadForTarget(conservativeE1RM(170, 5, 8) * 0.925, 8, 6.5), 2.5, 'nearest'));
    const sng = suggestForSet(db, setsOf(db, `pb:${MON}:mon_sng`)[0], MON);
    expect(sng.basis?.targetRpe).toBe(7);
  });
  it('예전 규칙으로 @8에서 증량된 하이바는 다시 판정해 유지로 되돌림, 직접 바꾼 중량은 그대로', () => {
    let db = makeDb();
    const date = '2026-12-02'; const ctx = ctxAt(date);
    for (const s of setsOf(db, `pb:${date}:wed_hsq`)) db = run(db, recordSet(db, { plannedSetId: s.id, exerciseId: 'highbar_squat', date, weight: 130, reps: 10, rpe: 8 }, ctx));
    db = run(db, endSession(db, activeSession(db)!.id, ctx).patch);
    // 예전 규칙의 결과를 흉내: 증량 132.5
    const st = db.exStates.highbar_squat;
    db = { ...db, exStates: { ...db.exStates, highbar_squat: { ...st, nextLoad: 132.5, lastDecision: { ...st.lastDecision!, action: 'increase', nextLoad: 132.5 } } } };
    const targets = dpRecheckTargets(db);
    expect(targets).toEqual([`pb:${date}:wed_hsq`]);
    db = run(db, evaluateProgression(db, targets[0], ctx));
    expect(db.exStates.highbar_squat).toMatchObject({ nextLoad: 130 });
    expect(db.exStates.highbar_squat.lastDecision?.action).toBe('hold');
    // 사용자가 직접 지정했으면 건드리지 않음
    const manual = { ...db, exStates: { ...db.exStates, highbar_squat: { ...st, nextLoad: 127.5, lastDecision: { ...st.lastDecision!, action: 'increase' as const, nextLoad: 132.5 } } } };
    expect(dpRecheckTargets(manual)).toEqual([]);
  });
});
