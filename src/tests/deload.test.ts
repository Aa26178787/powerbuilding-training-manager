// 디로드: 두 트리거(통증 반복, 성과 하락)와 적용·취소
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet } from '../domain/types';
import { activeSession, endSession, evaluateProgression, recordSet, setNextLoad } from '../application/session';
import { suggestForSet } from '../application/recommend';
import { applyDeload, cancelDeload, deloadState } from '../application/deload';
import { DELOAD, detectDeload, e1rmDropTrigger, painTrigger } from '../engine/deload';
import { makeCtx, makeDb, run, START } from './helpers';

const MON = START; const TUE = '2026-12-01'; const NEXT_MON = '2026-12-07';
let N = 0;
const ctxAt = (date: string) => ({ ...makeCtx(date), newId: () => `d${(N += 1)}` });
const setsOf = (db: Db, inst: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === inst).sort((a, b) => a.index - b.index);

describe('트리거', () => {
  it('통증: 같은 운동 최근 두 세션 연속일 때만', () => {
    expect(painTrigger({ a: [{ date: '2026-11-01', pain: true }, { date: '2026-11-08', pain: true }] })).toHaveLength(1);
    expect(painTrigger({ a: [{ date: '2026-11-01', pain: true }, { date: '2026-11-08', pain: false }] })).toHaveLength(0);
    expect(painTrigger({ a: [{ date: '2026-11-08', pain: true }] })).toHaveLength(0);
  });
  it('성과 하락: 메인 2개 이상이 직전 3주 최고치보다 5% 넘게 낮을 때만', () => {
    const lift = (peak: number, latest: number) => [{ date: '2026-11-10', e1rm: peak }, { date: '2026-11-17', e1rm: peak - 1 }, { date: '2026-11-24', e1rm: latest }];
    expect(e1rmDropTrigger({ sq: lift(200, 188), bp: lift(130, 122) }, '2026-11-25')?.lifts).toHaveLength(2);
    expect(e1rmDropTrigger({ sq: lift(200, 188), bp: lift(130, 128) }, '2026-11-25')).toBeNull();
    expect(e1rmDropTrigger({ sq: lift(200, 191), bp: lift(130, 124) }, '2026-11-25')).toBeNull(); // 4.5%는 아님
    // 오래된 하락(2주 넘게 지난 기록)으로는 제안하지 않음
    expect(e1rmDropTrigger({ sq: lift(200, 188), bp: lift(130, 122) }, '2026-12-15')).toBeNull();
  });
  it('지난 디로드 후 3주 이내에는 성과 하락으로 제안하지 않고, 통증은 예외', () => {
    const lift = (p: number, l: number) => [{ date: '2026-11-10', e1rm: p }, { date: '2026-11-24', e1rm: l }];
    const lifts = { sq: lift(200, 188), bp: lift(130, 122) };
    const pain = { dl: [{ date: '2026-11-17', pain: true }, { date: '2026-11-24', pain: true }] };
    expect(detectDeload({ pain: {}, lifts, today: '2026-11-25', lastDeloadEnd: '2026-11-15' })).toHaveLength(0);
    expect(detectDeload({ pain, lifts, today: '2026-11-25', lastDeloadEnd: '2026-11-15' }).map((t) => t.kind)).toEqual(['pain']);
    expect(detectDeload({ pain: {}, lifts, today: '2026-11-25', lastDeloadEnd: '2026-11-01' }).map((t) => t.kind)).toEqual(['e1rm_drop']);
  });
  it('기록 기반: 같은 운동 두 세션 연속 통증 태그 → 제안, 넘기면 같은 근거로 다시 띄우지 않음', () => {
    let db = makeDb([MON, NEXT_MON]);
    for (const date of [MON, NEXT_MON]) {
      const s = setsOf(db, `pb:${date}:mon_sq`)[0];
      db = run(db, recordSet(db, { plannedSetId: s.id, exerciseId: 'comp_squat', date, weight: 140, reps: 5, rpe: 7.5, flags: ['pain'] }, ctxAt(date)));
      db = run(db, endSession(db, activeSession(db)!.id, ctxAt(date)).patch);
    }
    const st = deloadState(db, NEXT_MON);
    expect(st.triggers.map((t) => t.kind)).toEqual(['pain']);
    db = { ...db, settings: { ...db.settings, deload: { dismissedSig: st.sig } } };
    expect(deloadState(db, NEXT_MON).triggers).toEqual([]);
  });
});

describe('적용·취소', () => {
  it('7일간: Top @6~6.5(상한 7), Backoff·보조는 절반 @6.5~7(상한 7), 빈도·종목 유지, ARM 제외', () => {
    let db = makeDb([MON, NEXT_MON]);
    db = run(db, applyDeload(db, ctxAt(MON), '테스트'));
    expect(db.settings.deload?.active).toMatchObject({ from: MON, to: '2026-12-06' });
    const sq = setsOf(db, `pb:${MON}:mon_sq`);
    expect(sq[0]).toMatchObject({ type: 'top', targetRpe: 6, targetRpeMax: 6.5, rpeCap: 7, status: 'planned' });
    expect(sq.slice(1).map((s) => s.status)).toEqual(['planned', 'planned', 'removed', 'removed']);
    expect(sq[1]).toMatchObject({ targetRpe: 6.5, rpeCap: 7 });
    expect(setsOf(db, `pb:${MON}:mon_row`).map((s) => s.status)).toEqual(['planned', 'planned', 'planned', 'removed', 'removed']); // 5 → 3
    expect(setsOf(db, `pb:${MON}:mon_dipsv`).map((s) => s.status)).toEqual(['planned', 'removed']); // 2 → 1
    // 디로드 기간 밖은 그대로
    expect(setsOf(db, `pb:${NEXT_MON}:mon_sq`).every((s) => s.status === 'planned' && s.rpeCap === 8)).toBe(true);
    expect(db.instances[`pb:${MON}:mon_sq`].deload).toBe(true);
    expect(() => applyDeload(db, ctxAt(MON), '두 번')).toThrow(/이미/);
  });
  it('추천 중량은 평소의 90%, 진행 판정·다음 중량은 디로드 전 그대로', () => {
    let db = makeDb([MON, NEXT_MON]);
    db = run(db, setNextLoad(db, 'comp_squat', 150, '테스트', ctxAt(MON)));
    db = run(db, applyDeload(db, ctxAt(MON), '테스트'));
    const top = setsOf(db, `pb:${MON}:mon_sq`)[0];
    const s = suggestForSet(db, top, MON);
    expect(s.load).toBe(135);
    db = run(db, recordSet(db, { plannedSetId: top.id, exerciseId: 'comp_squat', date: MON, weight: 135, reps: 5, rpe: 6 }, ctxAt(MON)));
    expect(evaluateProgression(db, `pb:${MON}:mon_sq`, ctxAt(MON))).toEqual({});
    db = run(db, endSession(db, activeSession(db)!.id, ctxAt(MON)).patch);
    expect(db.exStates.comp_squat.nextLoad).toBe(150);
    expect(suggestForSet(db, setsOf(db, `pb:${NEXT_MON}:mon_sq`)[0], NEXT_MON).load).toBe(150);
  });
  it('취소: 아직 안 한 처방은 원래대로, 이미 한 세트는 그대로', () => {
    let db = makeDb([MON]);
    const orig = setsOf(db, `pb:${TUE}:tue_conv`);
    db = run(db, applyDeload(db, ctxAt(MON), '테스트'));
    const top = setsOf(db, `pb:${MON}:mon_sq`)[0];
    db = run(db, recordSet(db, { plannedSetId: top.id, exerciseId: 'comp_squat', date: MON, weight: 120, reps: 5, rpe: 6 }, ctxAt(MON)));
    db = run(db, cancelDeload(db));
    expect(db.settings.deload?.active).toBeUndefined();
    expect(setsOf(db, `pb:${TUE}:tue_conv`).map((s) => [s.status, s.rpeCap])).toEqual(orig.map((s) => [s.status, s.rpeCap]));
    expect(db.instances[`pb:${TUE}:tue_conv`].deload).toBeFalsy();
    expect(db.instances[`pb:${MON}:mon_sq`].deload).toBe(true);
  });
  it('설계값', () => {
    expect(DELOAD).toMatchObject({ e1rmDropPct: 0.05, windowDays: 21, cooldownDays: 21, days: 7, loadPct: 0.9, setFraction: 0.5 });
  });
});
