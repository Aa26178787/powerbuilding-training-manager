// 새 루틴(체감 4단계, 12/17부터): 처방 구성, 백오프·다음 Top 계산, Myo-reps, 디로드 트리거
import { describe, expect, it } from 'vitest';
import type { Db } from '../domain/types';
import { applyPatch } from '../application/ctx';
import { applyBandProgram, applyPullupSplit, applySumoMain, applyV192, migrateV19B, migrateV19C, migrateV19D, MIGRATION_BAND } from '../application/migrate';
import { ensureWeeks } from '../application/plan';
import { recordSet, endSession, activeSession } from '../application/session';
import { suggestForSet } from '../application/recommend';
import { deloadState, applyDeload } from '../application/deload';
import { applyArmRoutine, ensureArmRoutine } from '../application/armRoutine';
import { bandBackoff, bandNextTop, bandNextBackoff } from '../engine/band';
import { rtsPercent } from '../engine/e1rm';
import { makeCtx, makeDb, run } from './helpers';

let N = 0;
const ctxAt = (d: string) => ({ ...makeCtx(d), newId: () => `b${(N += 1)}` });
const setup = (): Db => {
  let db = makeDb(['2026-11-30']);
  for (const m of [migrateV19B, migrateV19C, migrateV19D]) { const x = m(db, makeCtx('2026-11-30')); if (x) db = applyPatch(db, x); }
  db = applyPatch(db, applyV192(db, makeCtx('2026-11-30')));
  db = applyPatch(db, applyPullupSplit(db, makeCtx('2026-12-07')));
  db = applyPatch(db, applyArmRoutine(db, makeCtx('2026-12-12')));
  db = applyPatch(db, ensureWeeks(db, ['2026-12-14']));
  db = applyPatch(db, ensureArmRoutine(db, ['2026-12-14']));
  db = applyPatch(db, applySumoMain(db, makeCtx('2026-12-16')));
  db = applyPatch(db, ensureWeeks(db, ['2026-12-14']));
  db = applyPatch(db, applyBandProgram(db, ctxAt('2026-12-16')));
  db = applyPatch(db, ensureWeeks(db, ['2026-12-14', '2026-12-21']));
  return applyPatch(db, ensureArmRoutine(db, ['2026-12-14', '2026-12-21']));
};
const day = (db: Db, date: string) => Object.values(db.instances).filter((i) => i.track === 'pb' && i.originalDate === date).sort((a, b) => a.order - b.order);
const sets = (db: Db, iid: string) => Object.values(db.plannedSets).filter((s) => s.instanceId === iid).sort((a, b) => a.index - b.index);
const rx = (db: Db, date: string) => day(db, date).map((i) => `${i.exerciseId}:${sets(db, i.id).map((s) => `${s.type[0]}${s.reps}@${s.targetRpe}`).join(',')}`);

describe('새 루틴 적용', () => {
  it('오늘(12/16 수)은 그대로, 내일(목)부터 새 처방', () => {
    const db = setup();
    expect(db.settings.migrations).toContain(MIGRATION_BAND);
    expect(db.settings.bandStart).toBe('2026-12-17');
    expect(day(db, '2026-12-16').map((i) => i.exerciseId)).toContain('highbar_squat');
    expect(rx(db, '2026-12-17')).toEqual([
      'dips_strength:t3@8,b6@7.5,b6@7.5', 'ohp:t5@8,b8@7.5,b8@7.5', 'lat_pulldown:v10@9,v10@9',
      'rear_delt_fly:v15@9,v5@9,v5@9,v5@9', 'ez_skull:s10@9,s10@9',
    ]);
    expect(day(db, '2026-12-18').map((i) => i.exerciseId)).toEqual(['paused_sumo', 'rdl', 'weighted_back_ext', 'pullup_volume', 'seated_cable_row']);
  });
  it('다음 주: 월 스쿼트 Top 3 + 3×5, 화 스모 Top 2 + 3×3 @7, 수 벤치 Top 3 + 4×5', () => {
    const db = setup();
    expect(rx(db, '2026-12-21')[0]).toBe('comp_squat:t3@8,b5@7.5,b5@7.5,b5@7.5');
    expect(rx(db, '2026-12-22')[0]).toBe('comp_sumo:t2@8,b3@7,b3@7,b3@7');
    expect(rx(db, '2026-12-23')[0]).toBe('comp_bench:t3@8,b5@7.5,b5@7.5,b5@7.5,b5@7.5');
    expect(day(db, '2026-12-21').map((i) => i.exerciseId)).toEqual(['comp_squat', 'close_grip_bench', 'dips_volume', 'bss_db']);
    expect(day(db, '2026-12-23').map((i) => i.exerciseId)).toEqual(['comp_bench', 'pause_squat', 'incline_db', 'db_lateral']);
  });
  it('팔씨름 앞으로 세션도 단일 목표(@8, 컬 @9)로 다시 생성', () => {
    const db = setup();
    const arm = Object.values(db.instances).filter((i) => i.track === 'arm' && i.originalDate === '2026-12-21');
    expect(arm.every((i) => i.arm!.rpeRange === null)).toBe(true);
    const curl = arm.find((i) => i.arm!.routine!.kind === 'curl')!;
    expect(sets(db, curl.id)[0].targetRpe).toBe(9);
  });
});

describe('체감 4단계 계산', () => {
  it('백오프: Top 3회 적당(@8) → 5회 @7.5는 Top의 약 92%', () => {
    const b = bandBackoff({ topWeight: 140, topReps: 3, topRpe: 8, reps: 5, targetRpe: 7.5, step: 2.5 });
    expect(b.ratio).toBeCloseTo(rtsPercent(7.5) / rtsPercent(5), 3);
    expect(b.ratio).toBeGreaterThan(0.9); expect(b.ratio).toBeLessThan(0.94);
    expect(b.load % 2.5).toBe(0);
    const easy = bandBackoff({ topWeight: 140, topReps: 3, topRpe: 7.5, reps: 5, targetRpe: 7.5, step: 2.5 });
    const hard = bandBackoff({ topWeight: 140, topReps: 3, topRpe: 8.5, reps: 5, targetRpe: 7.5, step: 2.5 });
    expect(easy.load).toBeGreaterThan(b.load); expect(hard.load).toBeLessThan(b.load);
  });
  it('다음 주 Top: 쉬움 +5, 적당 +2.5, 힘듦 유지, 한계·반복 미달 −2.5% (벤치는 +2.5/+1.25)', () => {
    const t = (rpe: number, reps = 3, pattern = 'squat') => bandNextTop({ weight: 140, reps, targetReps: 3, rpe, big: pattern === 'squat' ? 5 : 2.5, small: pattern === 'squat' ? 2.5 : 1.25, step: 2.5 }).nextLoad;
    expect([t(7.5), t(8), t(8.5), t(9.5), t(8, 2)]).toEqual([145, 142.5, 140, 135, 135]);
    expect(t(7.5, 3, 'bench')).toBe(142.5);
  });
  it('백오프 사이: 힘듦 두 번이면 끝내기, 한계면 5% 낮추기', () => {
    expect(bandNextBackoff({ load: 130, rpes: [8.5, 8.5], remaining: 1, step: 2.5 }).offerStop).toBe(true);
    expect(bandNextBackoff({ load: 130, rpes: [9.5], remaining: 2, step: 2.5 }).load).toBe(122.5);
    expect(bandNextBackoff({ load: 130, rpes: [8], remaining: 2, step: 2.5 })).toMatchObject({ load: 130, offerStop: false });
  });
  it('세션 흐름: Top 기록 → 백오프 추천, 세션 종료 후 다음 주 Top', () => {
    let db = setup();
    const sq = day(db, '2026-12-21').find((i) => i.exerciseId === 'comp_squat')!;
    const ss = sets(db, sq.id);
    db = run(db, recordSet(db, { plannedSetId: ss[0].id, exerciseId: 'comp_squat', date: '2026-12-21', weight: 140, reps: 3, rpe: 8 }, ctxAt('2026-12-21')));
    const bo = suggestForSet(db, ss[1], '2026-12-21');
    expect(bo.load).toBe(bandBackoff({ topWeight: 140, topReps: 3, topRpe: 8, reps: 5, targetRpe: 7.5, step: 2.5 }).load);
    expect(bo.message).toContain('적당');
    db = run(db, recordSet(db, { plannedSetId: ss[1].id, exerciseId: 'comp_squat', date: '2026-12-21', weight: bo.load!, reps: 5, rpe: 8 }, ctxAt('2026-12-21')));
    const s = activeSession(db)!;
    db = run(db, endSession(db, s.id, ctxAt('2026-12-21')).patch);
    expect(db.exStates.comp_squat.nextLoad).toBe(142.5);
  });
  it('Myo-reps: 미니 세트는 같은 중량, 활성 세트 15회면 증량', () => {
    let db = setup();
    const lc = day(db, '2026-12-22').find((i) => i.exerciseId === 'lying_leg_curl')!;
    expect(lc.myo).toBe(true);
    const ss = sets(db, lc.id);
    db = run(db, recordSet(db, { plannedSetId: ss[0].id, exerciseId: 'lying_leg_curl', date: '2026-12-22', weight: 40, reps: 15, quality: 'clean' }, ctxAt('2026-12-22')));
    expect(suggestForSet(db, ss[1], '2026-12-22')).toMatchObject({ load: 40, action: 'keep' });
    for (const x of ss.slice(1)) db = run(db, recordSet(db, { plannedSetId: x.id, exerciseId: 'lying_leg_curl', date: '2026-12-22', weight: 40, reps: 5, quality: 'clean' }, ctxAt('2026-12-22')));
    db = run(db, endSession(db, activeSession(db)!.id, ctxAt('2026-12-22')).patch);
    expect(db.exStates.lying_leg_curl.nextLoad).toBe(42.5);
  });
});

describe('디로드', () => {
  it('Top이 2주 연속 힘듦 이상이면 제안', () => {
    let db = setup();
    for (const d of ['2026-12-21', '2026-12-28']) {
      db = applyPatch(db, ensureWeeks(db, [d]));
      const sq = day(db, d).find((i) => i.exerciseId === 'comp_squat')!;
      db = run(db, recordSet(db, { plannedSetId: sets(db, sq.id)[0].id, exerciseId: 'comp_squat', date: d, weight: 140, reps: 3, rpe: 8.5 }, ctxAt(d)));
      db = run(db, endSession(db, activeSession(db)!.id, ctxAt(d)).patch);
    }
    expect(deloadState(db, '2026-12-29').triggers.some((t) => t.kind === 'stall')).toBe(true);
  });
  it('8주가 지나면 정기 디로드 제안, 디로드 주에는 Top 없이 백오프 절반', () => {
    let db = setup();
    expect(deloadState(db, '2027-02-11').triggers.some((t) => t.kind === 'periodic')).toBe(true);
    expect(deloadState(db, '2027-02-10').triggers.some((t) => t.kind === 'periodic')).toBe(false);
    db = run(db, applyDeload(db, ctxAt('2026-12-21'), '테스트'));
    const sq = day(db, '2026-12-21').find((i) => i.exerciseId === 'comp_squat')!;
    const ss = sets(db, sq.id);
    expect(ss.filter((s) => s.status === 'planned').map((s) => s.type)).toEqual(['backoff', 'backoff']);
    const sug = suggestForSet(db, ss.find((s) => s.status === 'planned')!, '2026-12-21');
    expect(sug.message).toContain('디로드');
  });
});
