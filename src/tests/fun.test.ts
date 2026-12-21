// 순서제 재미 루틴: A→B→C, 컨디션 표, @8 환산 증량
import { describe, expect, it } from 'vitest';
import type { Db } from '../domain/types';
import { applyPatch } from '../application/ctx';
import { ensureWeeks } from '../application/plan';
import { applyFunRoutine, changeFunCondition, funActive, funMenuView, nextFunKind, startFunSession } from '../application/fun';
import { funNextBase, funTopLoad } from '../engine/fun';
import { FUN_COND, funBackoffOf } from '../domain/fun';
import { makeCtx, makeDb } from './helpers';

const setup = (): Db => {
  let db = makeDb(['2026-12-14']);
  db = applyPatch(db, ensureWeeks(db, ['2026-12-14', '2026-12-21']));
  return applyPatch(db, applyFunRoutine(db, makeCtx('2026-12-22'), '2026-12-22'));
};

describe('엔진: 싱글 중량·@8 환산', () => {
  it('컨디션이 좋을수록 오늘 싱글이 무겁다', () => {
    const lo = funTopLoad(100, 7, 5, 80);
    const hi = funTopLoad(100, 9, 5, 80);
    expect(hi).toBeGreaterThan(lo);
  });
  it('증량은 한 번에 큰 단계(하체 5kg)를 넘지 않는다', () => {
    const r = funNextBase({ weight: 140, reps: 5, rpe: 7, prevBase: 100, step: 2.5, big: 5, bodyweight: 80 });
    expect(r.nextBase).toBeLessThanOrEqual(105);
    expect(r.nextBase).toBeGreaterThan(100);
  });
  it('싱글을 못 하면 5% 내린다', () => {
    const r = funNextBase({ weight: 0, reps: 0, rpe: 10, prevBase: 100, step: 2.5, big: 5, bodyweight: 80 });
    expect(r.nextBase).toBeLessThan(100);
  });
});

describe('도메인: 컨디션 표', () => {
  it('SQ/BP와 스모 백오프', () => {
    expect(funBackoffOf('A', 'good')).toEqual([4, 4]);
    expect(funBackoffOf('B', 'norm')).toEqual([3, 5]);
    expect(funBackoffOf('A', 'tired')).toEqual([1, 10]);
    expect(funBackoffOf('C', 'good')).toEqual([3, 3]);
    expect(funBackoffOf('C', 'tired')).toEqual([2, 3]);
    expect(FUN_COND.test.single).toBe(9);
  });
});

describe('세션 시작', () => {
  it('켜지고 첫 순서는 A', () => {
    const db = setup();
    expect(funActive(db, '2026-12-22')).toBe(true);
    expect(nextFunKind(db)).toBe('A');
  });
  it('좋음: Top 1 + 백오프 4×4 @8, 컨디션 변경 시 보통 3×5', () => {
    let db = setup();
    const menu = Object.fromEntries(funMenuView(db, 'A', '2026-12-22').map((v) => [v.slot.id, v.items.find((x) => x.rec)?.exerciseId ?? v.items[0].exerciseId]));
    db = applyPatch(db, startFunSession(db, makeCtx('2026-12-22'), { date: '2026-12-22', kind: 'A', cond: 'good', menu, arm: [] }));
    const w = Object.values(db.workouts).find((x) => x.fun)!;
    const main = Object.values(db.instances).find((i) => i.workoutId === w.id && i.fun?.role === 'main')!;
    const sets = () => Object.values(db.plannedSets).filter((s) => s.instanceId === main.id && s.status === 'planned').sort((a, b) => a.index - b.index);
    expect(sets().map((s) => `${s.type}:${s.reps}`)).toEqual(['top:1', 'backoff:4', 'backoff:4', 'backoff:4', 'backoff:4']);
    expect(sets()[0].targetRpe).toBe(8.5);
    db = applyPatch(db, changeFunCondition(db, w.id, 'norm', undefined, makeCtx('2026-12-22')));
    expect(sets().map((s) => `${s.type}:${s.reps}`)).toEqual(['top:1', 'backoff:5', 'backoff:5', 'backoff:5']);
    expect(sets()[0].targetRpe).toBe(8);
  });
  it('스모 백오프는 3회를 넘지 않는다', () => {
    let db = setup();
    db = applyPatch(db, startFunSession(db, makeCtx('2026-12-22'), { date: '2026-12-22', kind: 'C', cond: 'norm', backoff: [3, 8], menu: {}, arm: [] }));
    const w = Object.values(db.workouts).find((x) => x.fun)!;
    const main = Object.values(db.instances).find((i) => i.workoutId === w.id && i.fun?.role === 'main')!;
    const reps = Object.values(db.plannedSets).filter((s) => s.instanceId === main.id && s.type === 'backoff').map((s) => s.reps);
    expect(Math.max(...reps.map((x) => x ?? 0))).toBe(3);
  });
});
