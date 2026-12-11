// 중량 풀업: 화 3×3 @7~8, 금 4×5 @6.5~7.5(선형 증량), 오늘부터 적용
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet } from '../domain/types';
import { activeSession, endSession, recordSet } from '../application/session';
import { suggestForSet } from '../application/recommend';
import { applyPullupSplit, applyV192, MIGRATION_PULLUP_SPLIT, migrateV19C, migrateV19D } from '../application/migrate';
import { ensureWeeks, versionForWeek } from '../application/plan';
import { applyPatch } from '../application/ctx';
import { decideProgression } from '../engine/progression';
import { effortModeOf } from '../domain/effort';
import { makeCtx, makeDb, run, START } from './helpers';

const TUE = '2026-12-01'; const FRI = '2026-12-04'; const NTUE = '2026-12-08'; const NFRI = '2026-12-11';
let N = 0;
const ctxAt = (d: string) => ({ ...makeCtx(d), newId: () => `q${(N += 1)}` });
const setsOf = (db: Db, iid: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === iid).sort((a, b) => a.index - b.index);
const rec = (db: Db, iid: string, date: string, rows: { w: number; r: number; rpe: number }[]) => {
  const sets = setsOf(db, iid).filter((s) => s.status === 'planned');
  rows.forEach((x, i) => { db = run(db, recordSet(db, { plannedSetId: sets[i].id, exerciseId: sets[i].exerciseId, date, weight: x.w, reps: x.r, rpe: x.rpe }, ctxAt(date))); });
  return db;
};
const close = (db: Db, date: string) => { const s = activeSession(db); return s ? run(db, endSession(db, s.id, ctxAt(date)).patch) : db; };
/** 기기 상태 재현: V19C·V19D·V1.9.2를 거친 뒤 화요일(12/1) 풀업 Strength를 기록, today에 풀업 변경 */
const device = (today: string, before?: (db: Db) => Db) => {
  let db = makeDb([START, NTUE]);
  db = applyPatch(db, migrateV19C(db, ctxAt(START))!);
  db = applyPatch(db, migrateV19D(db, ctxAt(START))!);
  db = applyPatch(db, ensureWeeks(db, [START, NTUE]));
  db = applyPatch(db, applyV192(db, ctxAt(START)));
  db = applyPatch(db, ensureWeeks(db, [START, NTUE]));
  db = rec(db, `pb:${TUE}:tue_pull`, TUE, [{ w: 30, r: 5, rpe: 7.5 }, { w: 25, r: 5, rpe: 7 }, { w: 25, r: 5, rpe: 7 }]);
  db = close(db, TUE);
  if (before) db = before(db);
  const pre = db;
  db = applyPatch(db, applyPullupSplit(db, ctxAt(today)));
  db = applyPatch(db, ensureWeeks(db, [START, NTUE]));
  return { pre, db };
};

describe('오늘(금)부터 적용', () => {
  it('오늘 금요일 세션이 아직 손대지 않았으면 새 처방 4×5로 다시 생성, 다음 주 화요일은 3×3', () => {
    const { pre, db } = device(FRI);
    expect(pre.exStates.pullup_strength.nextLoad).toBe(31.25);
    const fri = db.instances[`pb:${FRI}:fri_pullv`];
    expect(fri).toMatchObject({ model: 'straight_linear' });
    expect(setsOf(db, fri.id).map((s) => [s.type, s.reps, s.targetRpe, s.targetRpeMax, s.rpeCap])).toEqual(Array(4).fill(['straight', 5, 7, 7.5, 8]));
    expect(setsOf(db, `pb:${NTUE}:tue_pull`).map((s) => [s.type, s.reps, s.targetRpe, s.targetRpeMax, s.rpeCap])).toEqual(Array(3).fill(['straight', 3, 7.5, 8, 8]));
    expect(db.instances[`pb:${NFRI}:fri_pullv`].groups[0]).toMatchObject({ count: 4, reps: 5 });
    // 지난 화요일 기록·처방은 그대로
    expect(db.instances[`pb:${TUE}:tue_pull`].model).toBe('top_backoff');
    expect(Object.values(db.performed).filter((p) => p.exerciseId === 'pullup_strength')).toHaveLength(3);
    // 이전 버전 보존, 새 버전 메모
    expect(versionForWeek(db, NTUE)!.changeNote).toMatch(/화 3×3/);
    expect(Object.values(db.versions).length).toBe(Object.values(pre.versions).length + 1);
    expect(db.settings.migrations).toContain(MIGRATION_PULLUP_SPLIT);
    expect(effortModeOf(db.exercises.pullup_volume)).toBe('rpe');
  });
  it('오늘 세션을 이미 시작했어도 풀업을 안 했으면 풀업 처방만 바뀌고, 이미 한 풀업은 그대로', () => {
    const started = device(FRI, (d) => rec(d, `pb:${FRI}:fri_pconv`, FRI, [{ w: 140, r: 5, rpe: 7 }]));
    expect(started.db.workouts[`pb:${FRI}`]).toBeDefined();
    expect(setsOf(started.db, `pb:${FRI}:fri_pconv`)[0].status).toBe('done');
    const pull = setsOf(started.db, `pb:${FRI}:fri_pullv`);
    expect(pull.map((s) => s.reps)).toEqual([5, 5, 5, 5]);
    expect(pull.every((s) => s.id.includes(':p'))).toBe(true);
    const did = device(FRI, (d) => rec(d, `pb:${FRI}:fri_pullv`, FRI, [{ w: 10, r: 10, rpe: 7.5 }]));
    expect(setsOf(did.db, `pb:${FRI}:fri_pullv`).map((s) => s.repMax)).toEqual([12, 12, 12]);
  });
  it('반복 구성이 바뀌어 예전 다음 중량은 비우고 첫 세트는 e1RM에서 다시 계산', () => {
    const { db } = device(FRI);
    expect(db.exStates.pullup_strength.nextLoad).toBeNull();
    const s = suggestForSet(db, setsOf(db, `pb:${NTUE}:tue_pull`)[0], NTUE);
    expect(s.basis).toMatchObject({ targetReps: 3, targetRpe: 7 });
    expect(s.load).toBeGreaterThan(30);
    const f = suggestForSet(db, setsOf(db, `pb:${FRI}:fri_pullv`)[0], FRI);
    expect(f.basis).toMatchObject({ targetReps: 5, targetRpe: 6.5 });
    expect(f.load).toBeLessThan(30);
  });
});

describe('선형 증량 판정', () => {
  const straight = (rpes: number[], reps = 5, targetRpeMax = 7.5, prevFailStreak = 0) => decideProgression({
    model: 'straight_linear', sets: rpes.map((rpe) => ({ weight: 30, reps, rpe, flags: [], type: 'straight' })),
    plannedCount: rpes.length, targetReps: 5, rpeCap: 8, targetRpeMax, increment: 1.25, prevFailStreak, effortMode: 'rpe',
  });
  it('금 4×5: 목표 상단 7.5 이하면 +1.25, 7.5~8은 실패가 아니라 유지, 8 초과나 반복 미달은 실패', () => {
    expect(straight([6.5, 7, 7, 7.5])).toMatchObject({ action: 'increase', nextLoad: 31.25 });
    expect(straight([7, 7.5, 7.5, 8], 5, 7.5, 1)).toMatchObject({ action: 'hold', failStreak: 1 });
    expect(straight([7, 7.5, 8, 8.5]).failStreak).toBe(1);
    expect(straight([7, 7, 7, 7], 4).failStreak).toBe(1);
  });
  it('화 3×3: 상단 8까지 증량', () => {
    const r = decideProgression({ model: 'straight_linear', sets: [7, 7.5, 8].map((rpe) => ({ weight: 35, reps: 3, rpe, flags: [], type: 'straight' })), plannedCount: 3, targetReps: 3, rpeCap: 8, targetRpeMax: 8, increment: 1.25, prevFailStreak: 0 });
    expect(r).toMatchObject({ action: 'increase', nextLoad: 36.25 });
  });
  it('앱: 금요일 4×5를 기록하면 다음 금요일 중량이 정해짐', () => {
    let { db } = device(FRI);
    db = rec(db, `pb:${FRI}:fri_pullv`, FRI, [{ w: 20, r: 5, rpe: 6.5 }, { w: 20, r: 5, rpe: 7 }, { w: 20, r: 5, rpe: 7 }, { w: 20, r: 5, rpe: 7.5 }]);
    expect(db.exStates.pullup_volume).toMatchObject({ nextLoad: 21.25 });
    expect(db.exStates.pullup_strength.nextLoad).toBeNull(); // 화요일과 따로
  });
});
