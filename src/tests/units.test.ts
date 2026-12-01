// kg·lb 단위: 저장은 kg, 표시·입력·반올림·원판 계산은 설정 단위
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet } from '../domain/types';
import { activeSession, endSession, recordSet, setSeed } from '../application/session';
import { incrementOf, stepOf, suggestForSet } from '../application/recommend';
import { plateUnitSetup } from '../domain/slots';
import { plateBreakdown } from '../engine/rounding';
import { dispNum, LB, lbStepFor, localizeKg, parseWeight, weightInput } from '../domain/units';
import { makeCtx, makeDb, run, START } from './helpers';

const lbDb = (): Db => { const db = makeDb(); return { ...db, settings: { ...db.settings, unit: 'lb' } }; };
const setsOf = (db: Db, inst: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === inst).sort((a, b) => a.index - b.index);
const onGrid = (kg: number, lbStep: number) => Math.abs(kg / LB / lbStep - Math.round(kg / LB / lbStep)) < 1e-6;

describe('변환', () => {
  it('정의값 1lb = 0.45359237kg, 표시는 lb 0.1 단위', () => {
    expect(dispNum(100, 'lb')).toBe(220.5);
    expect(dispNum(225 * LB, 'lb')).toBe(225);
    expect(parseWeight('225', 'lb')).toBeCloseTo(102.05828, 5);
    expect(weightInput(225 * LB, 'lb')).toBe('225');
    expect(weightInput(150, 'kg')).toBe('150');
  });
  it('kg 증량에 맞는 lb 단위: 2.5kg → 5lb, 1.25kg → 2.5lb, 2kg → 5lb, 0.5kg → 1lb', () => {
    expect([2.5, 1.25, 2, 1, 0.5, 5].map(lbStepFor)).toEqual([5, 2.5, 5, 2.5, 1, 10]);
  });
  it('엔진 문장 속 kg를 lb로', () => {
    expect(localizeKg('계산값 102.06kg → 102.06kg (NEAREST, 2.268kg 단위)', 'lb')).toBe('계산값 225lb → 225lb (NEAREST, 5lb 단위)');
    expect(localizeKg('다음 세션 +2.268kg 제안', 'lb')).toBe('다음 세션 +5lb 제안');
    expect(localizeKg('그대로 150kg', 'kg')).toBe('그대로 150kg');
  });
});

describe('lb 모드 계산', () => {
  it('반올림 단위와 증량은 lb 격자(바벨은 가진 lb 원판 기준)', () => {
    const db = lbDb();
    expect(stepOf(db, db.exercises.comp_squat) / LB).toBeCloseTo(5, 6);
    expect(incrementOf(db, db.exercises.comp_squat) / LB).toBeCloseTo(5, 6);
    expect(incrementOf(db, db.exercises.comp_bench) / LB).toBeCloseTo(2.5, 6);
    expect(stepOf(db, db.exercises.cable_lateral) / LB).toBeCloseTo(2.5, 6);
  });
  it('추천 중량은 5lb 단위로, 원판은 45lb 바와 lb 원판으로', () => {
    let db = lbDb();
    db = run(db, setSeed(db, 'comp_squat', { weight: 150, reps: 5, rpe: 8 }, makeCtx()));
    const top = setsOf(db, `pb:${START}:mon_sq`)[0];
    const s = suggestForSet(db, top, START);
    expect(onGrid(s.load as number, 5)).toBe(true);
    const pu = plateUnitSetup(db.exercises.comp_squat, db.settings)!;
    expect(pu).toMatchObject({ unit: 'lb', base: 45 });
    expect(plateBreakdown(225, pu.base, pu.plates, pu.stock)?.perSide).toEqual([45, 45]);
    expect(plateBreakdown(dispNum(s.load as number, 'lb'), pu.base, pu.plates)?.remainder).toBe(0);
  });
  it('다음 세션: 225lb 성공 → 230lb(기록은 kg로 저장)', () => {
    let db = lbDb();
    const ctx = makeCtx(START);
    for (const s of setsOf(db, `pb:${START}:mon_sq`)) db = run(db, recordSet(db, { plannedSetId: s.id, exerciseId: 'comp_squat', date: START, weight: 225 * LB, reps: 5, rpe: s.type === 'top' ? 7.5 : 7 }, ctx));
    db = run(db, endSession(db, activeSession(db)!.id, ctx).patch);
    expect(dispNum(db.exStates.comp_squat.nextLoad as number, 'lb')).toBe(230);
    expect(Object.values(db.performed)[0].weight).toBeCloseTo(102.058, 3);
  });
  it('kg 기록에서 lb로 바꾸면 다음 중량을 lb 격자에 맞춘다', () => {
    let db = makeDb();
    db = { ...db, exStates: { comp_squat: { exerciseId: 'comp_squat', k: 1, nextLoad: 152.5, failStreak: 0, updatedAt: '' } } };
    db = { ...db, settings: { ...db.settings, unit: 'lb' } };
    const s = suggestForSet(db, setsOf(db, `pb:${START}:mon_sq`)[0], START);
    expect(onGrid(s.load as number, 5)).toBe(true);
    expect(dispNum(s.load as number, 'lb')).toBe(335); // 152.5kg = 336.2lb → 335lb
  });
});

describe('운동별 단위', () => {
  it('설정은 kg, 이 운동만 lb: 그 운동만 lb 격자·lb 원판', () => {
    let db = makeDb();
    db = { ...db, exercises: { ...db.exercises, ohp: { ...db.exercises.ohp, unit: 'lb' }, incline_db: { ...db.exercises.incline_db, unit: 'lb' } } };
    expect(stepOf(db, db.exercises.comp_squat)).toBe(2.5);
    expect(stepOf(db, db.exercises.ohp) / LB).toBeCloseTo(5, 6); // 2.5lb 원판 한 쌍 → 5lb
    expect(incrementOf(db, db.exercises.incline_db) / LB).toBeCloseTo(5, 6); // 덤벨 2kg → 5lb
    expect(plateUnitSetup(db.exercises.ohp, db.settings)).toMatchObject({ unit: 'lb', base: 45 });
    expect(plateUnitSetup(db.exercises.comp_squat, db.settings)).toMatchObject({ unit: 'kg', base: 20 });
  });
  it('설정이 lb여도 이 운동만 kg로 둘 수 있다', () => {
    let db = lbDb();
    db = { ...db, exercises: { ...db.exercises, comp_squat: { ...db.exercises.comp_squat, unit: 'kg' } } };
    expect(stepOf(db, db.exercises.comp_squat)).toBe(2.5);
    expect(stepOf(db, db.exercises.conv_dl) / LB).toBeCloseTo(5, 6);
  });
});
