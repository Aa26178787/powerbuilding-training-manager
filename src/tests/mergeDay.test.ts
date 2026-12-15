// 하루 합치기: 현재 주간 프로그램(V1.9.2 + 풀업 분할) 기준 10가지 조합
import { describe, expect, it } from 'vitest';
import type { Db } from '../domain/types';
import { applyPatch } from '../application/ctx';
import { applyPullupSplit, applyV192, migrateV19B, migrateV19C, migrateV19D } from '../application/migrate';
import { ensureWeeks } from '../application/plan';
import { commitMerge, mergeOptions, previewMerge, undoChange } from '../application/schedule';
import { scheduleAltered } from '../application/backoffPolicy';
import { makeCtx, makeDb, run } from './helpers';

const MON = '2026-12-14';
const D = { 월: '2026-12-14', 화: '2026-12-15', 수: '2026-12-16', 목: '2026-12-17', 금: '2026-12-18' } as const;
const setup = (): Db => {
  let db = makeDb(['2026-11-30']);
  for (const m of [migrateV19B, migrateV19C, migrateV19D]) { const x = m(db, makeCtx('2026-11-30')); if (x) db = applyPatch(db, x); }
  db = applyPatch(db, applyV192(db, makeCtx('2026-11-30')));
  db = applyPatch(db, applyPullupSplit(db, makeCtx('2026-12-07')));
  return applyPatch(db, ensureWeeks(db, [MON]));
};
const names = (db: Db, date: string) => Object.values(db.plannedSets).filter((s) => s.plannedDate === date && s.status === 'planned' && s.track === 'pb')
  .reduce<Record<string, number>>((m, s) => { const n = db.instances[s.instanceId].exerciseName; m[n] = (m[n] ?? 0) + 1; return m; }, {});

describe('후보와 추천', () => {
  const db = setup();
  const best = (from: string) => mergeOptions(db, from, from)[0];
  it('월 → 금, 화 → 수, 수 → 금, 목 → 금이 추천', () => {
    expect(best(D.월).to).toBe(D.금);
    expect(best(D.화).to).toBe(D.수);
    expect(best(D.수).to).toBe(D.금);
    expect(best(D.목).to).toBe(D.금);
  });
  it('금요일은 같은 주에 합칠 날이 없다', () => {
    expect(mergeOptions(db, D.금, D.금)).toEqual([]);
  });
  it('24시간 안에 같은 하체 패턴이면 탈락: 월→화, 월→목, 화→목', () => {
    const blocked = (from: string, to: string) => previewMerge(db, from, to).blocked;
    expect(blocked(D.월, D.화)).toBe(true);
    expect(blocked(D.월, D.목)).toBe(true);
    expect(blocked(D.화, D.목)).toBe(true);
    expect(blocked(D.화, D.수)).toBe(false);
    expect(blocked(D.월, D.금)).toBe(false);
  });
  it('지난 날은 후보가 아니다(오늘이 목요일이면 화요일 합치기 후보는 목·금)', () => {
    expect(mergeOptions(db, D.화, D.목).map((p) => p.to).sort()).toEqual([D.목, D.금]);
  });
});

describe('합친 날 구성', () => {
  it('화 → 수: 벤치 → 데드(백오프 −1), 하이바 생략, 풀업 −1, 보조·코어는 다른 날에 있어 생략', () => {
    const db = setup();
    const p = previewMerge(db, D.화, D.수);
    const after = p.preview.affected[0].after.map((g) => `${g.name}`);
    expect(after.slice(0, 2)).toEqual(['Comp Paused Bench', 'Comp Conventional Deadlift']);
    const dec = Object.fromEntries(p.decisions.map((d) => [d.name, `${d.action}:${d.after}`]));
    expect(dec['High-bar Squat']).toBe('drop:0');
    expect(dec['Comp Conventional Deadlift']).toBe('reduce:3');
    expect(dec['Weighted Pull-up (Strength)']).toBe('reduce:2');
    expect(dec['Linear Row']).toBe('drop:0');
    expect(dec['Hanging Leg Raise']).toBe('drop:0');
    expect(p.totalSets).toBe(12);
  });

  it('확정하면 세트가 옮겨지고 원래 날짜는 보존, 한 번에 되돌릴 수 있다', () => {
    let db = setup();
    db = run(db, commitMerge(db, D.화, D.수, [], makeCtx(D.화)));
    expect(names(db, D.화)).toEqual({});
    const wed = names(db, D.수);
    expect(wed['Comp Conventional Deadlift']).toBe(3);
    expect(wed['High-bar Squat']).toBeUndefined();
    const moved = Object.values(db.plannedSets).find((s) => s.plannedDate === D.수 && s.originalDate === D.화)!;
    expect(moved.inOriginalPlan).toBe(true);
    // 합친 날의 벤치도 과부하·drift 판정에서 빠진다
    const bench = Object.values(db.instances).find((i) => i.originalDate === D.수 && i.exerciseName === 'Comp Paused Bench')!;
    expect(scheduleAltered(db, bench.id)).toBe(true);
    const change = Object.values(db.changes)[0];
    expect(change.type).toBe('merge');
    db = run(db, undoChange(db, change.id, makeCtx(D.화)).patch);
    expect(names(db, D.화)['Comp Conventional Deadlift']).toBe(4);
    expect(names(db, D.수)['High-bar Squat']).toBe(3);
    expect(scheduleAltered(db, bench.id)).toBe(false);
  });

  it('생략된 운동을 되살리면 남은 세트를 모두 유지', () => {
    const db = setup();
    const hb = previewMerge(db, D.화, D.수).decisions.find((d) => d.name === 'High-bar Squat')!;
    expect(hb.restorable).toBe(true);
    const p = previewMerge(db, D.화, D.수, [hb.instanceId]);
    expect(p.decisions.find((d) => d.name === 'High-bar Squat')!.after).toBe(3);
    expect(p.preview.warnings.some((w) => w.code === 'required_reduced')).toBe(false);
  });

  it('하루 20세트 상한(수 → 금)', () => {
    const db = setup();
    const p = previewMerge(db, D.수, D.금);
    expect(p.totalSets).toBeLessThanOrEqual(20);
    expect(p.blocked).toBe(false);
  });

  it('월 → 금: 스쿼트가 들어오면 금요일 힌지 Variation은 빠지고 Larsen은 −1', () => {
    const db = setup();
    const dec = Object.fromEntries(previewMerge(db, D.월, D.금).decisions.map((d) => [d.name, `${d.action}:${d.after}`]));
    expect(dec['Paused Conventional Deadlift']).toBe('drop:0');
    expect(dec['Romanian Deadlift']).toBe('drop:0');
    expect(dec['Comp Low-bar Squat']).toBe('reduce:3');
    expect(dec['Larsen Bench']).toBe('reduce:2');
  });
});
