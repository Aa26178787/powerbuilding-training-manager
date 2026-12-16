// 데드리프트 메인을 스모로: 화 Comp Sumo(Backoff 3회), 금 Paused Sumo 3×3·힙 쓰러스트, 오늘부터
import { describe, expect, it } from 'vitest';
import type { Db } from '../domain/types';
import { applyPatch } from '../application/ctx';
import { applyPullupSplit, applySumoMain, applyV192, migrateV19B, migrateV19C, migrateV19D, MIGRATION_SUMO_MAIN } from '../application/migrate';
import { ensureWeeks } from '../application/plan';
import { withPolicyTarget, policyFor } from '../application/backoffPolicy';
import { makeCtx, makeDb } from './helpers';

const setup = (): Db => {
  let db = makeDb(['2026-11-30']);
  for (const m of [migrateV19B, migrateV19C, migrateV19D]) { const x = m(db, makeCtx('2026-11-30')); if (x) db = applyPatch(db, x); }
  db = applyPatch(db, applyV192(db, makeCtx('2026-11-30')));
  db = applyPatch(db, applyPullupSplit(db, makeCtx('2026-12-07')));
  db = applyPatch(db, ensureWeeks(db, ['2026-12-14']));
  db = applyPatch(db, applySumoMain(db, makeCtx('2026-12-16')));
  return applyPatch(db, ensureWeeks(db, ['2026-12-14', '2026-12-21']));
};
const day = (db: Db, date: string) => Object.values(db.instances).filter((i) => i.track === 'pb' && i.originalDate === date).sort((a, b) => a.order - b.order);
const sets = (db: Db, iid: string) => Object.values(db.plannedSets).filter((s) => s.instanceId === iid).sort((a, b) => a.index - b.index);

describe('스모 메인 전환', () => {
  it('지난 화요일(12/15)은 그대로, 다음 화요일부터 Comp Sumo Top 4 + Backoff 3×3', () => {
    const db = setup();
    expect(db.settings.migrations).toContain(MIGRATION_SUMO_MAIN);
    expect(day(db, '2026-12-15').some((i) => i.exerciseId === 'conv_dl')).toBe(true);
    const tue = day(db, '2026-12-22');
    expect(tue.some((i) => i.exerciseId === 'conv_dl')).toBe(false);
    const sumo = tue.find((i) => i.exerciseId === 'comp_sumo')!;
    expect(sets(db, sumo.id).map((s) => `${s.type}:${s.reps}`)).toEqual(['top:4', 'backoff:3', 'backoff:3', 'backoff:3']);
    expect(policyFor(db, sumo.id)?.capRatio).toBe(0.93);
    const later = withPolicyTarget(db, sets(db, sumo.id)[2]);
    expect([later.targetRpe, later.targetRpeMax]).toEqual([6.5, 7.5]);
  });

  it('이번 주 금요일(12/18)부터 Paused Sumo 3×3 @7~7.5, 레그컬 대신 힙 쓰러스트 2×6~8', () => {
    const db = setup();
    const fri = day(db, '2026-12-18');
    const names = fri.map((i) => i.exerciseId);
    expect(names).toContain('paused_sumo');
    expect(names).toContain('hip_thrust');
    expect(names).not.toContain('paused_conv');
    expect(names).not.toContain('leg_curl');
    const ps = fri.find((i) => i.exerciseId === 'paused_sumo')!;
    expect(sets(db, ps.id).map((s) => `${s.reps}@${s.targetRpe}~${s.targetRpeMax}`)).toEqual(['3@7~7.5', '3@7~7.5', '3@7~7.5']);
    expect(db.exercises.paused_sumo.pause?.seconds).toBe(2);
    const ht = fri.find((i) => i.exerciseId === 'hip_thrust')!;
    expect(sets(db, ht.id).map((s) => `${s.repMin}-${s.repMax}`)).toEqual(['6-8', '6-8']);
    // 화요일 레그컬은 유지
    expect(day(db, '2026-12-22').some((i) => i.exerciseId === 'leg_curl')).toBe(true);
  });

  it('한 번만: 다시 적용해도 새 버전을 만들지 않는다', () => {
    const db = setup();
    const p = applySumoMain(db, makeCtx('2026-12-16'));
    expect(p.put?.versions).toBeUndefined();
  });
});
