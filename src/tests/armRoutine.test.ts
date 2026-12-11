// 새 팔씨름 루틴: 12/14부터 월~금 생성, 3주 파동, 팔별 추정 1RM 추천, 컬·스태틱 진행, ARM SYSTEM 보존
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet } from '../domain/types';
import { activeSession, endSession, recordArmRow } from '../application/session';
import { applyArmRoutine, armRoutineAdvice, armRoutineTrends, ensureArmRoutine, routineWorkoutId, setArmRoutineActive, waveOf } from '../application/armRoutine';
import { applyPatch } from '../application/ctx';
import { ARM_ROUTINE_ITEMS, MIGRATION_ARM_ROUTINE } from '../domain/armRoutine';
import { loadForTarget, conservativeE1RM, impliedE1RM } from '../engine/e1rm';
import { makeCtx, makeDb, run, START } from './helpers';

let N = 0;
const ctxAt = (d: string) => ({ ...makeCtx(d), newId: () => `a${(N += 1)}` });
const MON = '2026-12-14';
const setsOf = (db: Db, iid: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === iid).sort((a, b) => a.index - b.index);
const close = (db: Db, date: string) => { const s = activeSession(db); return s ? run(db, endSession(db, s.id, ctxAt(date)).patch) : db; };
const setup = () => {
  let db = makeDb([START]);
  db = applyPatch(db, { settings: { armSideMode: 'separate' } });
  db = applyPatch(db, applyArmRoutine(db, ctxAt('2026-12-12')));
  db = applyPatch(db, ensureArmRoutine(db, [MON, '2026-12-21', '2026-12-28', '2027-01-04']));
  return db;
};
const row = (db: Db, iid: string, date: string, i: number, l: number | null | undefined, r: number | null | undefined, reps: number, rpe?: number, seconds = false) =>
  run(db, recordArmRow(db, { plannedSetId: setsOf(db, iid)[i].id, date, left: l, right: r, ...(seconds ? { seconds: reps } : { reps }), rpe }, ctxAt(date)));

describe('적용과 생성', () => {
  it('12/14(월)부터 월~금, 요일별 종목·세트가 설계대로 생긴다', () => {
    const db = setup();
    expect(db.settings.armRoutine).toMatchObject({ start: MON, active: true });
    expect(db.settings.migrations).toContain(MIGRATION_ARM_ROUTINE);
    expect(db.workouts[routineWorkoutId('2026-12-11')]).toBeUndefined();
    expect(db.workouts[routineWorkoutId('2026-12-19')]).toBeUndefined(); // 토요일 없음
    const per = (d: string) => Object.values(db.instances).filter((i) => i.workoutId === routineWorkoutId(d)).map((i) => `${i.arm!.routine!.key}:${setsOf(db, i.id).length}`);
    expect(per(MON)).toEqual(['mon_bp:4', 'mon_bp_static:2', 'mon_fat_wc:3', 'mon_preacher:3']);
    expect(per('2026-12-15')).toEqual(['tue_pro:3', 'tue_sup:3']);
    expect(per('2026-12-16')).toEqual(['wed_wc:4', 'wed_bp:3', 'wed_hammer:3']);
    expect(per('2026-12-17')).toEqual(['thu_pro:3', 'thu_curl:3']);
    expect(per('2026-12-18')).toEqual(['fri_side:3', 'fri_side_static:2', 'fri_riser:2']);
    // 주간 세트(팔당): BP 9, Cupping 7, Pronation 6, Side 5, Supination 3, Riser 2, 이두 9
    const total = ARM_ROUTINE_ITEMS.reduce((a, i) => a + i.sets, 0);
    expect(total).toBe(9 + 7 + 6 + 5 + 3 + 2 + 9);
  });

  it('3주 파동: 5→4→3회(@8, @8, @8.5), 4주차에 1주로 돌아간다', () => {
    const db = setup();
    const bp = (d: string) => setsOf(db, `${routineWorkoutId(d)}:mon_bp`)[0];
    expect([bp(MON), bp('2026-12-21'), bp('2026-12-28'), bp('2027-01-04')].map((s) => `${s.reps}@${s.targetRpe}`)).toEqual(['5@8', '4@8', '3@8.5', '5@8']);
    expect(waveOf(MON, '2027-01-04')).toEqual({ wave: 1, cycle: 2 });
    const pro = setsOf(db, `${routineWorkoutId('2026-12-22')}:tue_pro`)[0];
    expect(pro.reps).toBe(7);
    const st = setsOf(db, `${routineWorkoutId(MON)}:mon_bp_static`)[0];
    expect(st.type).toBe('arm_static'); expect(st.seconds).toBe(10);
  });

  it('실행 태그와 가동범위가 처방에 붙는다', () => {
    const db = setup();
    const i = db.instances[`${routineWorkoutId(MON)}:mon_bp`];
    expect(i.arm!.rom).toBe('Short ROM'); expect(i.arm!.execution).toEqual(['Explosive Start']);
    expect(db.instances[`${routineWorkoutId('2026-12-16')}:wed_bp`].arm!.rom).toBe('Full ROM');
    expect(db.instances[`${routineWorkoutId(MON)}:mon_fat_wc`].arm!.bilateral).toBe(true);
  });

  it('멱등: 다시 생성해도 중복되지 않는다', () => {
    const db = setup();
    expect(ensureArmRoutine(db, [MON])).toEqual({});
  });

  it('미리 배정해 둔 ARM SYSTEM Day는 손대지 않았으면 배정을 풀고 진행 위치를 되돌린다', () => {
    let db = makeDb([START]);
    db = applyPatch(db, { put: { workouts: [{ id: 'arm:7', track: 'arm', label: 'ARM', originalDate: '2026-12-15', arm: { block: 'B', week: 3, day: 2, dayIndex: 7 }, closedAs: null, rev: 1 }, { id: 'arm:6', track: 'arm', label: 'ARM', originalDate: '2026-12-10', arm: { block: 'B', week: 3, day: 1, dayIndex: 6 }, closedAs: null, rev: 1 }] }, settings: { armCursor: 8 } });
    db = applyPatch(db, applyArmRoutine(db, ctxAt('2026-12-12')));
    expect(db.workouts['arm:7']).toBeUndefined();
    expect(db.workouts['arm:6']).toBeDefined();
    expect(db.settings.armCursor).toBe(7);
  });
});

describe('추천과 진행', () => {
  it('첫 주는 보정: 기록이 없으면 중량을 추정하지 않고, 첫 세트 뒤에는 팔별로 다시 계산', () => {
    let db = setup();
    const iid = `${routineWorkoutId(MON)}:mon_bp`;
    const a0 = armRoutineAdvice(db, db.instances[iid], setsOf(db, iid)[0], MON)!;
    expect(a0.calibration).toBe(true); expect(a0.loads).toEqual({});
    db = row(db, iid, MON, 0, 20, 22.5, 5, 7);
    expect(Object.values(db.performed).filter((p) => p.instanceId === iid).map((p) => p.side).sort()).toEqual(['L', 'R']);
    const a1 = armRoutineAdvice(db, db.instances[iid], setsOf(db, iid)[1], MON)!;
    expect(a1.calibration).toBe(false);
    expect(a1.loads.L).toBeCloseTo(Math.round(loadForTarget(impliedE1RM(20, 5, 7), 5, 8) / 1.25) * 1.25, 5);
    expect(a1.loads.L).toBe(21.25);
    expect(a1.loads.R! > a1.loads.L!).toBe(true);
  });

  it('다음 파동 주에는 지난 기록의 팔별 추정 1RM × 그 주 %', () => {
    let db = setup();
    const iid = `${routineWorkoutId(MON)}:mon_bp`;
    db = row(db, iid, MON, 0, 25, 27.5, 5, 8);
    db = row(db, iid, MON, 1, 25, 27.5, 5, 8.5);
    db = close(db, MON);
    const nid = `${routineWorkoutId('2026-12-21')}:mon_bp`;
    const a = armRoutineAdvice(db, db.instances[nid], setsOf(db, nid)[0], '2026-12-21')!;
    const e1 = conservativeE1RM(25, 5, 8);
    expect(a.loads.L).toBeCloseTo(Math.round(loadForTarget(e1, 4, 8) / 1.25) * 1.25, 5);
    // Wed Full ROM Back Pressure는 Short ROM 기록을 쓰지 않는다(가동범위가 달라 따로 보정)
    const wid = `${routineWorkoutId('2026-12-16')}:wed_bp`;
    expect(armRoutineAdvice(db, db.instances[wid], setsOf(db, wid)[0], '2026-12-16')!.calibration).toBe(true);
  });

  it('컬: 양손 한 번에 기록, 모든 세트 상단 반복 @9 이하면 증량', () => {
    let db = setup();
    const iid = `${routineWorkoutId(MON)}:mon_preacher`;
    for (let i = 0; i < 3; i += 1) db = row(db, iid, MON, i, 30, undefined, 10, 8.5);
    expect(Object.values(db.performed).filter((p) => p.instanceId === iid).every((p) => p.side === 'both')).toBe(true);
    db = close(db, MON);
    const nid = `${routineWorkoutId('2026-12-21')}:mon_preacher`;
    expect(armRoutineAdvice(db, db.instances[nid], setsOf(db, nid)[0], '2026-12-21')!.loads.both).toBe(32.5);
  });

  it('스태틱: 10초를 @8 이하면 증량, 아니면 유지', () => {
    let db = setup();
    const iid = `${routineWorkoutId(MON)}:mon_bp_static`;
    db = row(db, iid, MON, 0, 30, 30, 10, 8, true);
    db = row(db, iid, MON, 1, 30, 30, 8, 9, true);
    db = close(db, MON);
    const nid = `${routineWorkoutId('2026-12-21')}:mon_bp_static`;
    const a = armRoutineAdvice(db, db.instances[nid], setsOf(db, nid)[0], '2026-12-21')!;
    expect(a.loads).toEqual({ L: 30, R: 30 });
  });

  it('성장 추세: 추적 4종목, 팔별 세션 최고 추정 1RM', () => {
    let db = setup();
    const iid = `${routineWorkoutId(MON)}:mon_bp`;
    db = row(db, iid, MON, 0, 25, 27.5, 5, 8);
    const t = armRoutineTrends(db);
    expect(t.map((x) => x.ability)).toEqual(['Back Pressure', 'Cupping', 'Pronation', 'Side Pressure']);
    expect(t[0].points[0].L).toBeCloseTo(Math.round(conservativeE1RM(25, 5, 8) * 10) / 10, 5);
  });

  it('끄면 내일 이후 손대지 않은 루틴 세션만 지운다', () => {
    let db = setup();
    db = row(db, `${routineWorkoutId(MON)}:mon_bp`, MON, 0, 25, 27.5, 5, 8);
    db = close(db, MON);
    db = run(db, setArmRoutineActive(db, false, ctxAt(MON)));
    expect(db.workouts[routineWorkoutId(MON)]).toBeDefined();
    expect(db.workouts[routineWorkoutId('2026-12-15')]).toBeUndefined();
    expect(ensureArmRoutine(db, ['2026-12-21'])).toEqual({});
  });
});
