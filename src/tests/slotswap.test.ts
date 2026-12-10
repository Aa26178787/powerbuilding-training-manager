// 보조 운동을 다른 슬롯(부위·패턴) 운동으로 바꾸기, 세션 운동 메모
import { describe, expect, it } from 'vitest';
import type { Db } from '../domain/types';
import { recordSet } from '../application/session';
import { assignItem, exerciseNotes, movementVolume, setInstanceNote, slotAchievement, swapInstanceExercise } from '../application/slots';
import { dropUntouchedFuture, ensureWeeks } from '../application/plan';
import { applyPatch } from '../application/ctx';
import { makeCtx, makeDb, run, START } from './helpers';

const TUE = '2026-12-01'; const NEXT_TUE = '2026-12-08';
let N = 0;
const ctx = (d = START) => ({ ...makeCtx(d), newId: () => `s${(N += 1)}` });
const ROW = (d: string) => `pb:${d}:tue_row`;
const setsOf = (db: Db, iid: string) => Object.values(db.plannedSets).filter((s) => s.instanceId === iid).sort((a, b) => a.index - b.index);

describe('다른 슬롯 운동으로 바꾸기', () => {
  it('Horizontal Pull 자리에 Lat Pulldown(Vertical Pull): 오늘 처방만, 원래 슬롯을 남기고 집계는 새 슬롯', () => {
    let db = makeDb([START]);
    expect(db.instances[ROW(TUE)].slotId).toBe('horizontal_pull');
    db = run(db, swapInstanceExercise(db, ROW(TUE), 'lat_pulldown', ctx(), 'vertical_pull'));
    expect(db.instances[ROW(TUE)]).toMatchObject({ exerciseId: 'lat_pulldown', slotId: 'vertical_pull', fromSlotId: 'horizontal_pull' });
    expect(setsOf(db, ROW(TUE)).every((s) => s.exerciseId === 'lat_pulldown')).toBe(true);
    const s = setsOf(db, ROW(TUE))[0];
    db = run(db, recordSet(db, { plannedSetId: s.id, exerciseId: 'lat_pulldown', date: TUE, weight: 50, reps: 10, quality: 'clean' }, ctx(TUE)));
    const week = { start: START, end: '2026-12-06' };
    expect(movementVolume(db, week).find((m) => m.movement === 'vertical_pull')?.sets).toBe(1);
    expect(slotAchievement(db, week).find((r) => r.slotId === 'vertical_pull')?.done).toBe(1);
    // 원래 운동의 진행 상태와 섞이지 않음
    expect(db.exStates.linear_row).toBeUndefined();
  });
  it('앞으로도 적용: 항목 배정에 슬롯까지 저장하고 다음 주 처방이 새 슬롯으로 생성, 원래 슬롯으로 되돌리면 표시가 사라짐', () => {
    let db = makeDb([START]);
    db = run(db, assignItem(db, 'tue_row', 'lat_pulldown', ctx(), { fromDate: '2026-12-02', slotId: 'vertical_pull' }));
    expect(db.settings.itemAssignments?.tue_row).toMatchObject({ exerciseId: 'lat_pulldown', slotId: 'vertical_pull' });
    expect(db.instances[ROW(TUE)].exerciseId).toBe('linear_row'); // 적용 시작 전 날짜는 그대로
    db = applyPatch(db, ensureWeeks(db, ['2026-12-07']));
    expect(db.instances[ROW(NEXT_TUE)]).toMatchObject({ exerciseId: 'lat_pulldown', slotId: 'vertical_pull', fromSlotId: 'horizontal_pull' });
    db = run(db, assignItem(db, 'tue_row', 'linear_row', ctx(), { fromDate: '2026-12-02', slotId: 'horizontal_pull' }));
    expect(db.settings.itemAssignments?.tue_row.slotId).toBe('');
    expect(db.instances[ROW(NEXT_TUE)]).toMatchObject({ exerciseId: 'linear_row', slotId: 'horizontal_pull' });
    expect(db.instances[ROW(NEXT_TUE)].fromSlotId).toBeUndefined();
  });
  it('세트를 시작한 뒤 바꾸면 남은 세트만 새 슬롯 처방으로 나뉨', () => {
    let db = makeDb([START]);
    const s = setsOf(db, ROW(TUE));
    db = run(db, recordSet(db, { plannedSetId: s[0].id, exerciseId: 'linear_row', date: TUE, weight: 60, reps: 10, quality: 'clean' }, ctx(TUE)));
    db = run(db, setInstanceNote(db, ROW(TUE), '1세트 후 허리 불편', ctx(TUE)));
    db = run(db, swapInstanceExercise(db, ROW(TUE), 'pullup_bw', ctx(TUE), 'vertical_pull'));
    expect(db.instances[ROW(TUE)]).toMatchObject({ exerciseId: 'linear_row', slotId: 'horizontal_pull', note: '1세트 후 허리 불편' });
    expect(db.instances[`${ROW(TUE)}~1`]).toMatchObject({ exerciseId: 'pullup_bw', slotId: 'vertical_pull', fromSlotId: 'horizontal_pull' });
    expect(db.instances[`${ROW(TUE)}~1`].note).toBeUndefined();
    expect(() => swapInstanceExercise(db, ROW(TUE), 'lat_pulldown', ctx(), 'nope')).toThrow(/슬롯/);
  });
});

describe('세션 운동 메모', () => {
  it('저장·수정·삭제, 운동별 메모 목록, 진행 판정과 무관', () => {
    let db = makeDb([START]);
    db = run(db, setInstanceNote(db, ROW(TUE), '  Lat pulldown 대신 넓은 그립 로우  ', ctx(TUE)));
    expect(db.instances[ROW(TUE)]).toMatchObject({ note: 'Lat pulldown 대신 넓은 그립 로우', noteAt: expect.any(String) });
    expect(exerciseNotes(db, 'linear_row')).toEqual([expect.objectContaining({ date: TUE, note: 'Lat pulldown 대신 넓은 그립 로우' })]);
    db = run(db, setInstanceNote(db, ROW(TUE), '', ctx(TUE)));
    expect(db.instances[ROW(TUE)].note).toBeUndefined();
    expect(setInstanceNote(db, ROW(TUE), 'x'.repeat(800), ctx(TUE)).put!.instances![0].note).toHaveLength(500);
  });
  it('메모를 남긴 미래 세션은 프로그램 변경 때 지워지지 않음', () => {
    let db = makeDb([START]);
    db = run(db, setInstanceNote(db, ROW(TUE), '이날은 케이블 로우로 할 예정', ctx()));
    const del = dropUntouchedFuture(db, START).del!;
    expect(del.workouts).not.toContain(`pb:${TUE}`);
    expect(del.workouts).toContain('pb:2026-12-02');
  });
});
