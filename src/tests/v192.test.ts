// V1.9.2: 프로그램 개편(68세트), Backoff 표시·과부하, 노력 모드·품질 기반 Progression, 휴식시간, 데이터 보존
import { describe, expect, it } from 'vitest';
import type { Db, PlannedSet, SetQuality, IssueFlag } from '../domain/types';
import { activeSession, chooseOverload, endSession, recordSet, setSeed, skipSets } from '../application/session';
import { suggestForSet } from '../application/recommend';
import { dayView } from '../application/selectors';
import { applyV192, isFreshInstall, migrateV19C, migrateV19D, previewV192, setBenchPractice, transformDaysV192, V192_KEY, V192_NAME } from '../application/migrate';
import { ensureWeeks, versionForWeek } from '../application/plan';
import { applyPatch } from '../application/ctx';
import { assignSlot } from '../application/slots';
import { backoffSessions, withPolicyTarget } from '../application/backoffPolicy';
import { accessorySummary } from '../application/accessoryAnalysis';
import { armDayList, assignArmDay } from '../application/arm';
import { parseArmJson } from '../data-import/armImport';
import { calculateBackoffRPEDrift, evaluateBackoffFatigue } from '../engine/backoffPolicy';
import { decideProgression } from '../engine/progression';
import { effortModeOf, restGuide } from '../domain/effort';
import { DEFAULT_DAYS, V19C_DAYS } from '../domain/defaults';
import { fakeArmJson, makeCtx, makeDb, run, START } from './helpers';

const MON = START; const TUE = '2026-12-01'; const WED = '2026-12-02';
const NEXT = (d: string, n = 7) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
let N = 0;
const ctxAt = (date: string) => ({ ...makeCtx(date), newId: () => `u${(N += 1)}` });
const setsOf = (db: Db, inst: string): PlannedSet[] => Object.values(db.plannedSets).filter((s) => s.instanceId === inst).sort((a, b) => a.index - b.index);
const weekSets = (db: Db, from: string) => Object.values(db.plannedSets).filter((s) => s.track === 'pb' && s.originalDate >= from && s.originalDate <= NEXT(from, 6) && s.status !== 'removed' && !db.instances[s.instanceId]?.practice);
const close = (db: Db, date: string) => { const s = activeSession(db); return s ? run(db, endSession(db, s.id, ctxAt(date)).patch) : db; };

/** 실제 기기처럼: B안 → V19C → V19D(월요일에 변환) → V1.9.2 승인. weeks: 만들 주 */
const upgraded = (pre?: (db: Db) => Db) => {
  let db = makeDb([MON, NEXT(MON)]);
  db = applyPatch(db, migrateV19C(db, ctxAt(MON))!);
  db = applyPatch(db, migrateV19D(db, ctxAt(MON))!);
  db = applyPatch(db, ensureWeeks(db, [MON, NEXT(MON)]));
  if (pre) db = pre(db);
  const before = db;
  db = applyPatch(db, applyV192(db, ctxAt(MON)));
  db = applyPatch(db, ensureWeeks(db, [MON, NEXT(MON)]));
  return { before, db };
};
const rec = (db: Db, inst: string, date: string, rows: { w: number | null; r: number; rpe?: number; q?: SetQuality; flags?: IssueFlag[]; rest?: number }[]) => {
  const sets = setsOf(db, inst).filter((s) => s.status === 'planned');
  rows.forEach((x, i) => { db = run(db, recordSet(db, { plannedSetId: sets[i].id, exerciseId: sets[i].exerciseId, date, weight: x.w, reps: x.r, rpe: x.rpe, ...(x.q ? { quality: x.q } : {}), ...(x.flags ? { flags: x.flags } : {}), ...(x.rest !== undefined ? { restSeconds: x.rest } : {}) }, ctxAt(date))); });
  return db;
};

describe('프로그램 구조(V1.9.2)', () => {
  const { db } = upgraded();
  const W = NEXT(MON);
  const inst = (id: string) => db.instances[`pb:${id.startsWith('mon') ? W : id.startsWith('tue') ? NEXT(W, 1) : id.startsWith('wed') ? NEXT(W, 2) : id.startsWith('thu') ? NEXT(W, 3) : NEXT(W, 4)}:${id}`];
  it('1. 주간 작업 세트 68(새 버전 이름·변경 메모)', () => {
    expect(weekSets(db, W).length).toBe(68);
    const v = versionForWeek(db, W)!;
    expect(v.name).toBe(V192_NAME);
    expect(v.changeNote).toBe('Larsen / Backoff Volume / RPE & Accessory Quality Update');
    expect(db.settings.programUpdates?.[V192_KEY]?.status).toBe('applied');
    expect(Object.values(db.versions).length).toBe(4); // 이전 버전은 남아 있음
  });
  it('2·3. SnG 제거, Larsen 3×6~8 @7~8 상한 8, Double Progression', () => {
    expect(Object.values(db.instances).filter((i) => i.originalDate >= W && i.exerciseId === 'sng_bench')).toHaveLength(0);
    expect(inst('mon_larsen')).toMatchObject({ exerciseId: 'larsen_bench', model: 'double_progression', required: true });
    expect(inst('mon_larsen').groups[0]).toMatchObject({ count: 3, repMin: 6, repMax: 8, targetRpe: 7, targetRpeMin: 7, targetRpeMax: 8, rpeCap: 8 });
    expect(db.exercises.larsen_bench.increment).toBe(1.25);
  });
  it('4~9. Squat BO 3, Conv BO 3, High-bar 3, Bench BO 4, Military Press 1+2, Paused Conv 3×3~5', () => {
    const bo = (id: string) => inst(id).groups.find((g) => g.type === 'backoff')!.count;
    expect(bo('mon_sq')).toBe(3);
    expect(bo('tue_conv')).toBe(3);
    expect(inst('wed_hsq').groups[0].count).toBe(3);
    expect(bo('wed_bp')).toBe(4);
    expect(inst('thu_ohp').groups.map((g) => [g.type, g.count, g.reps])).toEqual([['top', 1, 6], ['backoff', 2, 6]]);
    expect(inst('fri_pconv').groups[0]).toMatchObject({ count: 3, repMin: 3, repMax: 5, targetRpeMin: 6.5, targetRpeMax: 7.5, rpeCap: 8 });
  });
  it('변환은 사용자가 바꾼 세트 수를 덮어쓰지 않고 알림', () => {
    const days = structuredClone(V19C_DAYS);
    days[0].items[0].groups[1].count = 5;
    const r = transformDaysV192(days);
    expect(r.days[0].items[0].groups[1].count).toBe(5);
    expect(r.skipped.join(' ')).toMatch(/Comp Squat Backoff: 지금 5세트/);
    expect(previewV192(upgraded().before)!).toMatchObject({ before: 73, after: 68 });
  });
});

describe('RPE 표시·초기 중량', () => {
  const { db } = upgraded();
  const W = NEXT(MON);
  it('10. Top @7~8(계산 7.5, 상한 8)', () => {
    expect(db.instances[`pb:${W}:mon_sq`].groups[0]).toMatchObject({ targetRpe: 7.5, targetRpeMin: 7, targetRpeMax: 8, rpeCap: 8 });
  });
  it('11·12. 첫 Backoff @6~6.5, 이후 @6.5~8(Conventional @6.5~7.5), 상한 8은 그대로', () => {
    const sq = dayView(db, W).find((g) => g.instance.id === `pb:${W}:mon_sq`)!;
    expect(sq.sets.map((s) => [s.targetRpe, s.targetRpeMax, s.rpeCap])).toEqual([[7.5, 8, 8], [6, 6.5, 8], [6.5, 8, 8], [6.5, 8, 8]]);
    const dl = setsOf(db, `pb:${NEXT(W, 1)}:tue_conv`).map((s) => withPolicyTarget(db, s));
    expect(dl.slice(1).map((s) => [s.targetRpe, s.targetRpeMax])).toEqual([[6, 6.5], [6.5, 7.5], [6.5, 7.5]]);
  });
  it('13. 머신 고립 운동 첫 중량은 @8 기준(기록·기준 기록이 있을 때), 근거 없으면 만들지 않음', () => {
    const lat = setsOf(db, `pb:${NEXT(W, 1)}:tue_lat`)[0];
    expect(suggestForSet(db, lat, NEXT(W, 1))).toMatchObject({ load: null, needsCalibration: true });
    const d2 = run(db, setSeed(db, 'lateral_machine', { weight: 40, reps: 12, rpe: 8 }, ctxAt(MON)));
    expect(suggestForSet(d2, lat, NEXT(W, 1)).basis).toMatchObject({ targetReps: 12, targetRpe: 8 });
    // 로우(@7~8)는 @7, Variation(Larsen @7~8)도 @7
    const row = setsOf(db, `pb:${NEXT(W, 1)}:tue_row`)[0];
    const d3 = run(db, setSeed(db, 'linear_row', { weight: 60, reps: 10, rpe: 8 }, ctxAt(MON)));
    expect(suggestForSet(d3, row, NEXT(W, 1)).basis?.targetRpe).toBe(7);
  });
  it('노력 모드 기본값과 휴식 가이드', () => {
    const m = (id: string) => effortModeOf(db.exercises[id]);
    expect(['comp_squat', 'comp_bench', 'conv_dl', 'pullup_strength', 'dips_strength', 'ohp', 'larsen_bench', 'highbar_squat', 'paused_conv', 'rdl'].map(m).every((x) => x === 'rpe')).toBe(true);
    expect(['linear_row', 'cs_row', 'incline_machine', 'dips_volume', 'pullup_volume', 'lateral_machine', 'cable_lateral', 'rev_pec_deck', 'leg_curl', 'oh_triceps'].map(m).every((x) => x === 'accessory_quality')).toBe(true);
    expect(m('hlr')).toBe('technique_quality');
    expect(restGuide(db.exercises.comp_squat)).toMatchObject({ sec: 240, range: '3~5분' });
    expect(restGuide(db.exercises.comp_bench).range).toBe('3~4분');
    expect(restGuide(db.exercises.larsen_bench).range).toBe('3~4분');
    expect(restGuide(db.exercises.ohp).range).toBe('2.5~4분');
    expect(restGuide(db.exercises.linear_row).range).toBe('2~3분');
    expect(restGuide(db.exercises.cable_lateral).range).toBe('1.5~3분');
    expect(restGuide(db.exercises.hlr).range).toBe('1.5~3분');
    // 로우·인클라인 머신 마지막 ≤8.5
    expect(db.instances[`pb:${NEXT(W, 1)}:tue_row`].groups[0].rpeCap).toBe(8.5);
    expect(db.instances[`pb:${NEXT(W, 2)}:wed_incline`].groups[0].rpeCap).toBe(8.5);
  });
});

describe('보조 운동 Progression(품질 모드)', () => {
  const dp = (sets: { r: number; rpe?: number; q?: SetQuality; flags?: IssueFlag[] }[], prevFailStreak = 0, mode: 'accessory_quality' | 'rpe' = 'accessory_quality') => decideProgression({
    model: 'double_progression', effortMode: mode, sets: sets.map((x) => ({ weight: 50, reps: x.r, rpe: x.rpe, flags: x.flags ?? [], type: 'volume', quality: x.q })),
    plannedCount: 3, repMin: 8, repMax: 12, rpeCap: 8.5, targetRpeMax: 8, increment: 2.5, prevFailStreak,
  });
  it('14·20. RPE 없이 Clean으로 상단 달성 → 증량', () => {
    expect(dp([{ r: 12, q: 'clean' }, { r: 12, q: 'clean' }, { r: 12, q: 'clean' }])).toMatchObject({ action: 'increase', nextLoad: 52.5 });
  });
  it('15. RPE 모드에서 RPE 누락은 판정 보류(임의값 대체 없음)', () => {
    expect(dp([{ r: 12 }, { r: 12 }, { r: 12 }], 0, 'rpe')).toMatchObject({ action: 'not_counted' });
    let { db } = upgraded();
    const W = NEXT(MON);
    db = rec(db, `pb:${W}:mon_larsen`, W, [{ w: 80, r: 8 }]);
    const p = Object.values(db.performed).find((x) => x.exerciseId === 'larsen_bench')!;
    expect(p.rpe).toBeUndefined();
    expect(p.quality).toBeUndefined();
  });
  it('16·17. Clean 또는 정상 ROM의 Limit이면 증량, 기술 태그가 붙은 Limit은 증량 안 함', () => {
    expect(dp([{ r: 12, q: 'clean' }, { r: 12, q: 'limit' }, { r: 12, q: 'limit', rpe: 8 }]).action).toBe('increase');
    expect(dp([{ r: 12, q: 'clean' }, { r: 12, q: 'limit' }, { r: 12, q: 'limit', flags: ['range_of_motion_changed'] }]).action).toBe('hold');
  });
  it('18. Breakdown 1세트는 유지, 2세트 이상은 실패로 세고 2회 연속이면 감량 선택지', () => {
    expect(dp([{ r: 12, q: 'clean' }, { r: 12, q: 'clean' }, { r: 12, q: 'breakdown' }])).toMatchObject({ action: 'hold', failStreak: 0 });
    expect(dp([{ r: 12, q: 'clean' }, { r: 10, q: 'breakdown' }, { r: 9, q: 'breakdown' }])).toMatchObject({ action: 'hold', failStreak: 1 });
    expect(dp([{ r: 12, q: 'clean' }, { r: 10, q: 'breakdown' }, { r: 9, q: 'breakdown' }], 1).action).toBe('hold_or_reduce');
    expect(dp([{ r: 9, q: 'clean' }, { r: 7, q: 'clean' }, { r: 7, q: 'clean' }]).failStreak).toBe(1); // 하단 미달
  });
  it('19. 미평가 세트가 있으면 상단을 채워도 증량하지 않고 확인을 요청', () => {
    const r = dp([{ r: 12, q: 'clean' }, { r: 12 }, { r: 12, q: 'clean' }]);
    expect(r.action).toBe('hold');
    expect(r.reason).toMatch(/평가하지 않은 세트/);
  });
  it('21. 목표보다 높은 RPE는 증량 보류, 9.5 이상은 점검 표시', () => {
    expect(dp([{ r: 12, q: 'clean' }, { r: 12, q: 'clean' }, { r: 12, q: 'clean', rpe: 9 }])).toMatchObject({ action: 'hold' });
    const x = dp([{ r: 12, q: 'clean' }, { r: 12, q: 'clean' }, { r: 12, q: 'clean', rpe: 9.5 }]);
    expect(x.action).toBe('hold');
    expect(x.notes!.join(' ')).toMatch(/점검/);
  });
  it('앱: 완료(Clean) 기록으로 Linear Row 증량, 보조 분석에 반영', () => {
    let { db } = upgraded();
    const T = NEXT(MON, 8);
    db = rec(db, `pb:${T}:tue_row`, T, [{ w: 60, r: 12, q: 'clean' }, { w: 60, r: 12, q: 'clean' }, { w: 60, r: 12, q: 'limit', rpe: 8.5 }]);
    expect(db.exStates.linear_row).toMatchObject({ nextLoad: 62.5 });
    expect(db.exStates.linear_row.lastDecision?.action).toBe('increase');
    const a = accessorySummary(db, 'linear_row');
    expect(a.sessions[0]).toMatchObject({ topWeight: 60, normalReps: 36, normalSets: 3, breakdownSets: 0, topHitRate: 1, repRetention: 1 });
    expect(a.normalRate).toBe(1);
  });
});

describe('메인 SBD Backoff 과부하(Top 판정과 별개)', () => {
  const squatDay = (db: Db, date: string, top: { w: number; rpe: number }, bo: { r: number; rpe: number; flags?: IssueFlag[] }[]) => {
    const iid = `pb:${date}:mon_sq`;
    db = applyPatch(db, ensureWeeks(db, [date]));
    db = rec(db, iid, date, [{ w: top.w, r: 5, rpe: top.rpe }]);
    const load = suggestForSet(db, setsOf(db, iid)[1], date).load as number;
    db = rec(db, iid, date, bo.map((b) => ({ w: load, r: b.r, rpe: b.rpe, flags: b.flags })));
    return close(db, date);
  };
  it('22. 정상(Case A): 증량, 과부하 없음 / 단발 과부하(Case B): Top 증량은 그대로, 다음 Backoff 조정 제안', () => {
    let { db } = upgraded();
    const W = NEXT(MON);
    db = squatDay(db, W, { w: 140, rpe: 7.5 }, [{ r: 5, rpe: 6.5 }, { r: 5, rpe: 7 }, { r: 5, rpe: 7.5 }]);
    expect(db.exStates.comp_squat.lastDecision).toMatchObject({ action: 'increase', backoffOverload: { overload: false } });
    db = squatDay(db, NEXT(W, 7), { w: 142.5, rpe: 7.5 }, [{ r: 5, rpe: 7 }, { r: 5, rpe: 8 }, { r: 5, rpe: 8.5 }]);
    const d = db.exStates.comp_squat.lastDecision!;
    expect(d.action).toBe('increase');
    expect(d.nextLoad).toBe(145);
    expect(d.backoffOverload).toMatchObject({ overload: true, streak: 1, holdLoad: null });
    expect(d.reason).toMatch(/Backoff 과부하가 있었습니다/);
  });
  it('23. 2회 연속(Case C): 증량/유지 선택지, 유지 선택 시 Top 그대로(자동 감량 없음)', () => {
    let { db } = upgraded();
    const W = NEXT(MON);
    db = squatDay(db, W, { w: 140, rpe: 7.5 }, [{ r: 5, rpe: 7 }, { r: 4, rpe: 8 }, { r: 5, rpe: 8 }]);
    db = squatDay(db, NEXT(W, 7), { w: 142.5, rpe: 7.5 }, [{ r: 5, rpe: 7.5 }, { r: 5, rpe: 8 }, { r: 5, rpe: 8.5 }]);
    const d = db.exStates.comp_squat.lastDecision!;
    expect(d.backoffOverload).toMatchObject({ overload: true, streak: 2, holdLoad: 142.5 });
    db = applyPatch(db, ensureWeeks(db, [NEXT(W, 14)]));
    const s = suggestForSet(db, setsOf(db, `pb:${NEXT(W, 14)}:mon_sq`)[0], NEXT(W, 14));
    expect(s.choice).toMatchObject({ increase: 145, hold: 142.5 });
    db = run(db, chooseOverload(db, 'comp_squat', 'hold', ctxAt(NEXT(W, 14))));
    expect(db.exStates.comp_squat.nextLoad).toBe(142.5);
    expect(suggestForSet(db, setsOf(db, `pb:${NEXT(W, 14)}:mon_sq`)[0], NEXT(W, 14)).choice).toBeUndefined();
  });
  it('통증·장비 문제는 과부하로 세지 않음, Top 실패(Case D)는 기존 실패 규칙', () => {
    let { db } = upgraded();
    const W = NEXT(MON);
    db = squatDay(db, W, { w: 140, rpe: 7.5 }, [{ r: 5, rpe: 7 }, { r: 3, rpe: 9, flags: ['pain'] }, { r: 5, rpe: 7 }]);
    expect(db.exStates.comp_squat.lastDecision?.backoffOverload).toMatchObject({ overload: false, excluded: expect.stringMatching(/통증/) });
    db = squatDay(db, NEXT(W, 7), { w: 142.5, rpe: 7.5 }, [{ r: 3, rpe: 8, flags: ['equipment_failure'] }, { r: 5, rpe: 7 }, { r: 5, rpe: 7 }]);
    expect(db.exStates.comp_squat.lastDecision?.backoffOverload?.overload).toBe(false);
    db = squatDay(db, NEXT(W, 14), { w: 145, rpe: 8.5 }, [{ r: 5, rpe: 7 }, { r: 5, rpe: 7 }, { r: 5, rpe: 7 }]);
    expect(db.exStates.comp_squat.lastDecision).toMatchObject({ action: 'hold', failStreak: 1 });
  });
});

describe('데이터 보존', () => {
  it('24·25·26·27. SnG 기록·진행·계수 보존, Larsen은 독립(본종목 e1RM 추정만), 지난 세션 불변', () => {
    const { before, db } = upgraded((d) => {
      d = rec(d, `pb:${MON}:mon_sq`, MON, [{ w: 140, r: 5, rpe: 7.5 }]);
      d = rec(d, `pb:${MON}:mon_sng`, MON, [{ w: 90, r: 10, rpe: 7.5 }, { w: 90, r: 10, rpe: 7.5 }, { w: 90, r: 10, rpe: 7.5 }, { w: 90, r: 10, rpe: 7.5 }, { w: 90, r: 10, rpe: 7.5 }]);
      d = close(d, MON);
      return { ...d, exStates: { ...d.exStates, comp_squat: { ...d.exStates.comp_squat, k: 0.97 } } };
    });
    expect(Object.values(db.performed).filter((p) => p.exerciseId === 'sng_bench')).toEqual(Object.values(before.performed).filter((p) => p.exerciseId === 'sng_bench'));
    expect(db.exStates.sng_bench).toEqual(before.exStates.sng_bench);
    expect(db.exStates.sng_bench.nextLoad).toBe(91.25);
    expect(db.exStates.larsen_bench).toBeUndefined();
    expect(db.exStates.comp_squat.k).toBe(0.97);
    expect(db.coeffs).toEqual(before.coeffs);
    // 지난 월요일 세션(기록 있음)은 그대로 SnG
    expect(db.instances[`pb:${MON}:mon_sng`]).toEqual(before.instances[`pb:${MON}:mon_sng`]);
    expect(db.instances[`pb:${MON}:mon_larsen`]).toBeUndefined();
    const W = NEXT(MON);
    const s = suggestForSet(db, setsOf(db, `pb:${W}:mon_larsen`)[0], W);
    expect(s.kind).not.toBe('progression');
    expect(s.basis?.baseExercise).not.toBe('Stop-and-go Bench');
  });
  it('28. 진행 중 세션(오늘 기록 시작)은 기존 처방 유지, 손대지 않은 날만 새 처방', () => {
    let db = makeDb([MON, NEXT(MON)]);
    db = applyPatch(db, migrateV19C(db, ctxAt(MON))!);
    db = applyPatch(db, migrateV19D(db, ctxAt(MON))!);
    db = applyPatch(db, ensureWeeks(db, [MON, NEXT(MON)]));
    db = rec(db, `pb:${MON}:mon_sq`, MON, [{ w: 140, r: 5, rpe: 7.5 }]);
    db = applyPatch(db, applyV192(db, ctxAt(MON)));
    db = applyPatch(db, ensureWeeks(db, [MON, NEXT(MON)]));
    expect(setsOf(db, `pb:${MON}:mon_sq`).filter((s) => s.type === 'backoff')).toHaveLength(4);
    expect(db.instances[`pb:${MON}:mon_sng`]).toBeDefined();
    expect(setsOf(db, `pb:${TUE}:tue_conv`).filter((s) => s.type === 'backoff')).toHaveLength(3);
    expect(() => applyV192(db, ctxAt(MON))).toThrow(/이미 적용/);
  });
  it('29. 슬롯 운동 교체 시 기록·진행 분리', () => {
    let { db } = upgraded();
    const T = NEXT(MON, 8);
    db = rec(db, `pb:${T}:tue_row`, T, [{ w: 60, r: 12, q: 'clean' }, { w: 60, r: 12, q: 'clean' }, { w: 60, r: 12, q: 'clean' }]);
    db = close(db, T);
    db = run(db, assignSlot(db, 'horizontal_pull', 'seated_cable_row', ctxAt(T)));
    expect(db.exStates.seated_cable_row).toBeUndefined();
    expect(db.exStates.linear_row.nextLoad).toBe(62.5);
  });
  it('30. ARM SYSTEM: 업데이트 후에도 배정·처방 그대로', () => {
    const { db } = upgraded();
    const r = parseArmJson(fakeArmJson(), '2026-11-13T00:00:00Z');
    let a = { ...db, arm: r.data! } as Db;
    a = run(a, assignArmDay(a, 0, WED, ctxAt(MON)));
    expect(setsOf(a, 'arm:0:a-w01-d1-e01')[0]).toMatchObject({ reps: 6, targetRpe: 9.5, rpeCap: 10, track: 'arm' });
    expect(a.settings.armCursor).toBe(1);
    expect(armDayList(a.arm!).length).toBe(2);
    expect(effortModeOf(a.exercises['arm:test_curl'])).toBe('rpe');
  });
  it('새 설치 판단, 나중에 → 설정에서 적용, 기술 연습은 진행 판정 없이 따로', () => {
    const fresh = makeDb([MON]);
    expect(isFreshInstall(fresh)).toBe(true);
    let { db } = upgraded();
    const W = NEXT(MON);
    db = applyPatch(db, setBenchPractice(db, true, ctxAt(MON)));
    db = applyPatch(db, ensureWeeks(db, [W]));
    const tech = db.instances[`pb:${W}:mon_bench_tech`];
    expect(tech).toMatchObject({ exerciseId: 'comp_bench', practice: true });
    const order = Object.values(db.instances).filter((i) => i.originalDate === W).sort((a, b) => a.order - b.order).map((i) => i.itemId);
    expect(order.slice(0, 3)).toEqual(['mon_sq', 'mon_bench_tech', 'mon_larsen']);
    expect(weekSets(db, W).length).toBe(68); // 기본 세트 수에 넣지 않음
    db = { ...db, exStates: { ...db.exStates, comp_bench: { exerciseId: 'comp_bench', nextLoad: 110, failStreak: 0, k: 1, updatedAt: '' } } };
    db = rec(db, tech.id, W, [{ w: 80, r: 3, rpe: 5.5 }, { w: 80, r: 3, rpe: 5.5 }]);
    expect(db.exStates.comp_bench.nextLoad).toBe(110);
    expect(DEFAULT_DAYS.length).toBe(5);
  });
});

describe('휴식시간·피로', () => {
  it('31·32. 실제 휴식은 기록한 값만 저장, 누락은 비워 둠(추정 안 함)', () => {
    let { db } = upgraded();
    const W = NEXT(MON);
    db = rec(db, `pb:${W}:mon_sq`, W, [{ w: 140, r: 5, rpe: 7.5 }]);
    const load = suggestForSet(db, setsOf(db, `pb:${W}:mon_sq`)[1], W).load as number;
    db = rec(db, `pb:${W}:mon_sq`, W, [{ w: load, r: 5, rpe: 6.5, rest: 240 }, { w: load, r: 5, rpe: 7 }, { w: load, r: 5, rpe: 7.5, rest: 230 }]);
    const rows = backoffSessions(db, 'comp_squat')[0].rows;
    expect(rows.map((r) => r.restSeconds)).toEqual([240, null, 230]);
    expect(() => recordSet(db, { plannedSetId: null, instanceId: `pb:${W}:mon_sq`, exerciseId: 'comp_squat', date: W, type: 'extra', weight: 60, reps: 5, restSeconds: -3 }, ctxAt(W))).toThrow(/휴식/);
  });
  it('33·34. 같은 중량·반복·비슷한 휴식이면 Drift, 중량 변경·휴식 불균형이면 단순 비교 안 함', () => {
    const same = calculateBackoffRPEDrift([6, 6.5, 7].map((rpe) => ({ weight: 120, reps: 5, rpe, restSeconds: 240 })));
    expect(same).toMatchObject({ comparable: true, drift: 1, restUneven: false });
    expect(calculateBackoffRPEDrift([{ weight: 120, reps: 5, rpe: 7 }, { weight: 117.5, reps: 5, rpe: 7 }]).comparable).toBe(false);
    const uneven = calculateBackoffRPEDrift([{ weight: 120, reps: 5, rpe: 6, restSeconds: 240 }, { weight: 120, reps: 5, rpe: 7.5, restSeconds: 90 }]);
    expect(uneven).toMatchObject({ comparable: false, restUneven: true, restShortened: true, drift: 1.5 });
  });
  it('35. 휴식이 짧아진 경우 피로 경고에 함께 표시', () => {
    const f = evaluateBackoffFatigue([{ weight: 120, reps: 5, rpe: 6, restSeconds: 240 }, { weight: 120, reps: 5, rpe: 8.5, restSeconds: 100 }], { lastRpeMax: 8, driftWarn: 2, streak: 2 });
    expect(f.messages.join(' ')).toMatch(/휴식이 앞 세트보다 크게 짧아/);
    expect(f.overCap).toBe(true);
  });
  it('조기 종료(피로)도 과부하 사유로', () => {
    let { db } = upgraded();
    const W = NEXT(MON);
    db = rec(db, `pb:${W}:mon_sq`, W, [{ w: 140, r: 5, rpe: 7.5 }]);
    const load = suggestForSet(db, setsOf(db, `pb:${W}:mon_sq`)[1], W).load as number;
    db = rec(db, `pb:${W}:mon_sq`, W, [{ w: load, r: 5, rpe: 7 }, { w: load, r: 5, rpe: 8 }]);
    db = run(db, skipSets(db, [setsOf(db, `pb:${W}:mon_sq`)[3].id], true, '사용자 승인 조기 종료', ctxAt(W)));
    expect(db.exStates.comp_squat.lastDecision?.backoffOverload).toMatchObject({ overload: true, reasons: ['피로로 남은 Backoff 조기 종료'] });
  });
});
