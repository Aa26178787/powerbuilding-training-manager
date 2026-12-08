// V1.9 Backoff 강도 개편: RTS + 비율 상한, Joey식 비교 모델, RPE Drift·피로, 다음 세트 추천, 처방 이력 보존
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet } from '../domain/types';
import { activeSession, endSession, recordSet, skipSets } from '../application/session';
import { suggestForSet } from '../application/recommend';
import { dayView } from '../application/selectors';
import { backoffSessions, policyFor } from '../application/backoffPolicy';
import { backoffSummary, modelComparison, updateBackoffPolicy } from '../application/backoffAnalysis';
import { coefficientEvaluation } from '../application/learning';
import { slotAchievement } from '../application/slots';
import { calculateAchievement } from '../engine/achievement';
import {
  applyBackoffRatioCap, calculateBackoffRPEDrift, calculateJoeyStyleBackoff, calculateRTSBackoffLoad, compareBackoffModels, evaluateBackoffFatigue,
  predictRPEAtLoad, recommendNextBackoffSet, recommendPolicyBackoff,
} from '../engine/backoffPolicy';
import { conservativeE1RM, loadForTarget } from '../engine/e1rm';
import { roundLoad } from '../engine/rounding';
import { makeCtx, makeDb, run, START } from './helpers';

const setsOf = (db: Db, iid: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === iid).sort((a, b) => a.index - b.index);
const base = { targetReps: 5, targetRpe: 6.25, personalCoefficient: 1, step: 2.5 };
const TUE = '2026-12-01'; const WED = '2026-12-02';

const close = (db: Db): Db => {
  const s = activeSession(db);
  return s ? run(db, endSession(db, s.id, makeCtx()).patch) : db;
};
/** 스쿼트 세션: Top → 추천 Backoff로 4세트(RPE 지정) */
const squat = (db0: Db, top: number, topRpe: number, rpes: number[], loads?: number[]) => {
  let db = db0;
  const ctx = makeCtx(START);
  const sets = setsOf(db, `pb:${START}:mon_sq`);
  db = run(db, recordSet(db, { plannedSetId: sets[0].id, exerciseId: 'comp_squat', date: START, weight: top, reps: 5, rpe: topRpe }, ctx));
  const first = suggestForSet(db, sets[1], START);
  rpes.forEach((rpe, i) => {
    db = run(db, recordSet(db, { plannedSetId: sets[i + 1].id, exerciseId: 'comp_squat', date: START, weight: loads?.[i] ?? (first.load as number), reps: 5, rpe }, ctx));
  });
  return { db, first, sets };
};

describe('Backoff 시작 중량: RTS + Top Set 대비 비율 상한', () => {
  it('1. Top 130kg×5 @7.5 → 5회 @6.25 RTS 123.1kg, 상한 123.5kg, 최종 122.5kg(내림)', () => {
    const r = recommendPolicyBackoff({ topWeight: 130, topReps: 5, topRpe: 7.5, ...base, capRatio: 0.95 });
    const e = conservativeE1RM(130, 5, 7.5);
    expect(r.rtsRaw).toBeCloseTo(loadForTarget(e, 5, 6.25), 9);
    expect(r.capLoad).toBeCloseTo(123.5, 9);
    expect(r.raw).toBeCloseTo(Math.min(r.rtsRaw, 123.5), 9);
    expect(r.rounded).toBe(122.5);
    // 앱에서도 같은 값
    const { first } = squat(makeDb(), 130, 7.5, []);
    expect(first.load).toBe(122.5);
    expect(first.backoff).toMatchObject({ capRatio: 0.95, targetMin: 6, targetMax: 6.5, policyVersion: 'bo-cap-1.0.0' });
  });
  it('2·3. Squat·Bench 95% 상한: 개인계수가 높아 RTS 값이 상한을 넘으면 상한에서 내림', () => {
    for (const id of ['comp_squat', 'comp_bench']) {
      const r = recommendPolicyBackoff({ topWeight: 130, topReps: 5, topRpe: 7.5, ...base, personalCoefficient: 1.03, capRatio: 0.95 });
      expect(r.personalRaw).toBeGreaterThan(123.5);
      expect(r.capApplied).toBe(true);
      expect(r.rounded).toBe(122.5);
      void id;
    }
    // 벤치 실제 처방(수요일)
    let db = makeDb();
    db = { ...db, exStates: { ...db.exStates, comp_bench: { exerciseId: 'comp_bench', nextLoad: null, failStreak: 0, k: 1.04, updatedAt: '' } } };
    const bp = setsOf(db, `pb:${WED}:wed_bp`);
    db = run(db, recordSet(db, { plannedSetId: bp[0].id, exerciseId: 'comp_bench', date: WED, weight: 100, reps: 5, rpe: 7.5 }, makeCtx(WED)));
    const s = suggestForSet(db, bp[1], WED);
    expect(s.backoff?.capApplied).toBe(true);
    expect(s.load).toBe(95);
  });
  it('4. Conventional 93% 상한: Top 180kg×4 @7.5 → RTS 170.4kg > 167.4kg → 165kg', () => {
    let db = makeDb();
    const dl = setsOf(db, `pb:${TUE}:tue_conv`);
    db = run(db, recordSet(db, { plannedSetId: dl[0].id, exerciseId: 'conv_dl', date: TUE, weight: 180, reps: 4, rpe: 7.5 }, makeCtx(TUE)));
    const s = suggestForSet(db, dl[1], TUE);
    expect(s.backoff).toMatchObject({ capRatio: 0.93, capApplied: true });
    expect(s.backoff!.capLoad).toBeCloseTo(167.4, 9);
    expect(s.load).toBe(165);
    expect(s.backoff!.modelB).toBeNull(); // Conventional의 비교 비율은 검증 전이라 미설정
  });
  it('5. RTS 계산값이 상한보다 낮으면 RTS 결과를 쓴다', () => {
    const r = recommendPolicyBackoff({ topWeight: 130, topReps: 5, topRpe: 9, ...base, capRatio: 0.95 });
    expect(r.capApplied).toBe(false);
    expect(r.raw).toBeCloseTo(r.personalRaw, 9);
    expect(r.rounded).toBe(roundLoad(r.personalRaw, 2.5, 'floor'));
  });
  it('6. 반올림은 마지막 한 번만: 원시값은 소수 그대로, 상한도 반올림 전 값으로 비교', () => {
    const r = calculateRTSBackoffLoad({ topWeight: 131, topReps: 5, topRpe: 7.5, ...base });
    expect(r.rtsRaw % 2.5).not.toBe(0);
    const c = applyBackoffRatioCap(r.personalRaw, 131, 0.95);
    expect(c.capLoad).toBeCloseTo(124.45, 9);
    const p = recommendPolicyBackoff({ topWeight: 131, topReps: 5, topRpe: 7.5, ...base, capRatio: 0.95 });
    expect(p.raw).toBeCloseTo(Math.min(r.personalRaw, 124.45), 9);
    expect(p.rounded).toBe(roundLoad(p.raw, 2.5, 'floor'));
    // lb 단위: 같은 계산 후 5lb 격자에서 내림
    const lbStep = 5 * 0.45359237;
    const q = recommendPolicyBackoff({ topWeight: 130, topReps: 5, topRpe: 7.5, ...base, step: lbStep, capRatio: 0.95 });
    expect(q.rounded).toBeLessThanOrEqual(q.raw);
    expect(Math.abs(q.rounded / lbStep - Math.round(q.rounded / lbStep))).toBeLessThan(1e-6);
  });
  it('정책 끄면 예전 규칙(@7 목표)으로, 디로드·딥스/풀업 Strength는 정책 대상 아님', () => {
    let db = makeDb();
    db = run(db, updateBackoffPolicy(db, { enabled: false }));
    const { first } = squat(db, 150, 8, []);
    expect(first.backoff).toBeUndefined();
    expect(first.load).toBe(142.5);
    const d = makeDb();
    expect(policyFor(d, `pb:${TUE}:tue_pull`)).toBeNull();
    expect(policyFor({ ...d, instances: { ...d.instances, [`pb:${START}:mon_sq`]: { ...d.instances[`pb:${START}:mon_sq`], deload: true } } }, `pb:${START}:mon_sq`)).toBeNull();
    expect(() => updateBackoffPolicy(d, { ratioCap: { conv_dl: 0.95 } })).toThrow(/90~93%/);
    expect(updateBackoffPolicy(d, { ratioCap: { comp_squat: 0.92 } }).settings?.backoffPolicy?.ratioCap.comp_squat).toBe(0.92);
  });
  it('화면에는 Backoff 목표가 @6~6.5로 보이고 저장된 계획은 그대로', () => {
    const db = makeDb();
    const g = dayView(db, START).find((x) => x.instance.id === `pb:${START}:mon_sq`)!;
    expect(g.sets[1]).toMatchObject({ targetRpe: 6, targetRpeMax: 6.5, rpeCap: 8 });
    expect(db.plannedSets[g.sets[1].id]).toMatchObject({ targetRpe: 7 });
    expect(g.sets[0]).toMatchObject({ targetRpe: 7.5, targetRpeMax: 8 });
  });
});

describe('다음 Backoff 세트 추천', () => {
  const next = (rpes: number[], remaining = 4 - rpes.length, history: { perSet: number; n: number } | null = null) =>
    recommendNextBackoffSet({ load: 120, reps: 5, done: rpes.map((rpe) => ({ weight: 120, reps: 5, rpe })), remaining, rpeCap: 8, defaultDrift: 0.5, history, step: 2.5 });
  it('7. 첫 Backoff @6 → 같은 중량 유지', () => {
    const a = next([6]);
    expect(a).toMatchObject({ action: 'keep', load: 120, offerStop: false });
    expect(a.predictedFinal).toBe(7.5);
    expect(a.confidence).toBe('low');
  });
  it('8. @8.5 → 감량 제안과 종료 선택지', () => {
    const a = next([8.5]);
    expect(a.action).toBe('decrease');
    expect(a.load).toBeLessThan(120);
    expect(a.offerStop).toBe(true);
  });
  it('첫 세트 @7만으로는 감량하지 않음(추세 근거 없음, 예상치는 낮은 신뢰도 참고값)', () => {
    expect(next([7], 3)).toMatchObject({ action: 'keep', load: 120, predictedFinal: 8.5, confidence: 'low' });
    // 지난 세션 3회 이상 추세가 있으면 그 기울기로 판단
    expect(next([7], 3, { perSet: 0.5, n: 3 })).toMatchObject({ action: 'decrease', load: 117.5, confidence: 'normal' });
    expect(next([7], 3, { perSet: 0.25, n: 3 })).toMatchObject({ action: 'keep' });
  });
  it('@7 판단 세부', () => {
    expect(next([7], 2)).toMatchObject({ action: 'keep', load: 120 }); // 7 + 1 = 8
    expect(next([6.5, 7], 2)).toMatchObject({ action: 'keep' });
    const d = next([6.5, 7, 7.5], 1, null);
    expect(d.confidence).toBe('normal');
    expect(d.action).toBe('keep'); // 7.5 + 0.5 = 8
    expect(next([6, 7, 8], 1)).toMatchObject({ action: 'decrease', load: 117.5 }); // 8 + 1 = 9 > 8
  });
  it('@5 이하: 유지하되 첫 세트였으면 소폭 증량을 선택지로', () => {
    const a = next([5]);
    expect(a).toMatchObject({ action: 'keep', load: 120, altLoad: 122.5 });
    expect(next([5, 5]).altLoad).toBeUndefined();
  });
  it('앱: Backoff 진행 중 완료율·예상 마지막 RPE·피로 경고 표시', () => {
    const { db, sets } = squat(makeDb(), 130, 7.5, [6, 7, 8.5]);
    const s = suggestForSet(db, sets[4], START);
    expect(s.kind).toBe('next_set');
    expect(s.progress).toMatchObject({ done: 3, total: 4 });
    expect(s.progress!.warnings.join(' ')).toMatch(/@8.5/);
    expect(s.progress!.warnings.join(' ')).toMatch(/\+2.5/);
    expect(s.action).toBe('decrease');
  });
});

describe('RPE Drift·피로 누적', () => {
  it('9. 같은 중량 4세트 6 → 6.5 → 7 → 7.5: Drift +1.5', () => {
    const d = calculateBackoffRPEDrift([6, 6.5, 7, 7.5].map((rpe) => ({ weight: 120, reps: 5, rpe })));
    expect(d).toMatchObject({ comparable: true, drift: 1.5, perSet: 0.5 });
    const f = evaluateBackoffFatigue([6, 6.5, 7, 7.5].map((rpe) => ({ weight: 120, reps: 5, rpe })), { lastRpeMax: 8, driftWarn: 2, streak: 2 });
    expect(f.level).toBe('normal');
    const h = evaluateBackoffFatigue([6, 7, 7.5, 8].map((rpe) => ({ weight: 120, reps: 5, rpe })), { lastRpeMax: 8, driftWarn: 2, streak: 2 });
    expect(h).toMatchObject({ highDrift: true, overCap: false, level: 'watch' });
  });
  it('10. 중량이 바뀌면 단순 Drift를 내지 않고 부하 보정값만', () => {
    const d = calculateBackoffRPEDrift([{ weight: 120, reps: 5, rpe: 7 }, { weight: 117.5, reps: 5, rpe: 7 }, { weight: 117.5, reps: 5, rpe: 7.5 }]);
    expect(d.comparable).toBe(false);
    expect(d.drift).toBeNull();
    expect(d.e1rmChangePct).toBeLessThan(0);
    expect(calculateBackoffRPEDrift([{ weight: 120, reps: 5, rpe: 7 }]).comparable).toBe(false);
  });
  it('연속 Drift 경고는 검토 메시지만(자동 디로드·세트 삭제 없음), 조기 종료는 종료 사유로 남음', () => {
    const db0 = makeDb();
    const { db } = squat(db0, 130, 7.5, [6, 7, 8]);
    const sets = setsOf(db, `pb:${START}:mon_sq`);
    const after = run(db, skipSets(db, [sets[4].id], true, '사용자 승인 조기 종료', makeCtx()));
    const ss = backoffSessions(after, 'comp_squat');
    expect(ss[0].fatigue.highDrift).toBe(true);
    expect(ss[0].rows.map((r) => r.endReason)).toEqual(['완료', '완료', '완료', '조기 종료']);
    expect(ss[0].rows[0].restSec).not.toBeNull();
    const sum = backoffSummary(after, 'comp_squat');
    expect(sum.streak).toBe(1);
    expect(sum.review).toBeNull(); // 기본 2회 연속부터
    expect(Object.values(after.plannedSets).filter((s) => s.status === 'removed').length).toBe(0);
  });
});

describe('Model A(RTS) / Model B(Joey식) 비교', () => {
  it('11. 첫 Backoff 기록 때 두 모델의 추천·예측을 따로 저장', () => {
    const { db } = squat(makeDb(), 130, 7.5, [6.5]);
    const rec = Object.values(db.recs).find((r) => r.kind === 'backoff')!;
    const inp = rec.inputs as { policy: { version: string }; modelA: { rounded: number; capRatio: number }; modelB: { ratio: number; rounded: number }; comparison: { predA: number; predB: number; recA: number; recB: number } };
    expect(inp.policy.version).toBe('bo-cap-1.0.0');
    expect(inp.modelA).toMatchObject({ rounded: 122.5, capRatio: 0.95 });
    expect(inp.modelB).toMatchObject({ ratio: 0.92, rounded: 117.5 });
    expect(inp.comparison).toMatchObject({ recA: 122.5, recB: 117.5 });
    expect(inp.comparison.predA).toBeCloseTo(predictRPEAtLoad(conservativeE1RM(130, 5, 7.5), 1, 122.5, 5), 9);
    expect(inp.comparison.predB).not.toBeCloseTo(inp.comparison.predA, 3);
  });
  it('12. 실제로 들지 않은 Model B 중량은 관측으로 쓰지 않음(적중률은 따른 세션만)', () => {
    const { db } = squat(makeDb(), 130, 7.5, [6.5]);
    const { result } = modelComparison(db, 'comp_squat');
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ actual: 6.5, recA: 122.5, recB: 117.5, followedA: true, followedB: false });
    expect(result.A).toMatchObject({ n: 1, hitN: 1, hitRate: 1 });
    expect(result.B.n).toBe(1); // 실제 수행 중량(122.5)에서의 예측 오차만
    expect(result.B).toMatchObject({ hitN: 0, hitRate: null });
    // 직접 엔진: 수행 중량은 항상 실제 load
    const c = compareBackoffModels([{ id: 'x', date: START, topWeight: 130, topReps: 5, topRpe: 7.5, kPrev: 1, load: 117.5, reps: 5, rpe: 6, targetRpe: 6.25, targetMin: 6, targetMax: 6.5, recA: 122.5, ratioB: 0.92, step: 2.5 }]);
    expect(c.rows[0]).toMatchObject({ followedA: false, followedB: true });
    expect(c.A.hitN).toBe(0);
    expect(c.B).toMatchObject({ hitN: 1, hitRate: 1 });
    expect(calculateJoeyStyleBackoff(130, null, 2.5)).toBeNull();
  });
  it('13. 개인계수(EMA)는 실제 첫 Backoff로만 계산: 비율 상한 설정을 바꿔도 k는 같다', () => {
    const run2 = (cap: number) => {
      let db = makeDb();
      db = run(db, updateBackoffPolicy(db, { ratioCap: { comp_squat: cap } }));
      db = { ...db, exStates: { ...db.exStates, comp_squat: { exerciseId: 'comp_squat', nextLoad: null, failStreak: 0, k: 1.05, updatedAt: '' } } };
      const r = squat(db, 130, 7.5, [6.5], [120]);
      return { k: coefficientEvaluation(r.db, 'comp_squat').k, first: r.first };
    };
    const a = run2(0.95); const b = run2(0.92);
    expect(a.first.load).not.toBe(b.first.load); // 상한은 추천만 바꾼다
    expect(a.k).toBeCloseTo(b.k, 12);
    expect(a.first.backoff!.personalRaw).toBeCloseTo(b.first.backoff!.personalRaw, 12);
  });
  it('14. 지난 세션의 처방 이력 보존: 설정을 바꿔도 이미 기록한 세션은 당시 정책을 따른다', () => {
    const { db } = squat(makeDb(), 130, 7.5, [6.5]);
    const iid = `pb:${START}:mon_sq`;
    const off = run(db, updateBackoffPolicy(db, { enabled: false, ratioCap: { comp_squat: 0.92 } }));
    expect(policyFor(off, iid)).toMatchObject({ capRatio: 0.95, locked: true });
    const rec = Object.values(off.recs).find((r) => r.kind === 'backoff')!;
    expect(rec.roundedLoad).toBe(122.5);
    // 정책 이전에 기록한 세션(스냅샷 없음)은 예전 규칙으로 남는다
    const old = { ...off, recs: Object.fromEntries(Object.entries(off.recs).map(([k, r]) => [k, r.kind === 'backoff' ? { ...r, inputs: {} } : r])) };
    expect(policyFor(run(old, updateBackoffPolicy(old, { enabled: true })), iid)).toBeNull();
    const g = dayView(old, START).find((x) => x.instance.id === iid)!;
    expect(g.sets[1]).toMatchObject({ targetRpe: 7 });
  });
});

describe('15. 회귀: 슬롯·달성률·세션 기록', () => {
  it('정책 적용 후에도 달성률·슬롯 집계와 진행 판정이 동작', () => {
    let { db } = squat(makeDb(), 130, 7.5, [6, 6.5, 7, 7.5]);
    db = close(db);
    expect(db.exStates.comp_squat.lastDecision?.action).toBe('increase');
    const week = { start: START, end: '2026-12-06' };
    const a = calculateAchievement({ plannedSets: Object.values(db.plannedSets).filter((s) => s.track === 'pb'), performedDates: [], extraSetCount: 0, period: week, today: START, track: 'pb' });
    expect(a.original.done).toBe(5);
    expect(Array.isArray(slotAchievement(db, week))).toBe(true);
  });
});
