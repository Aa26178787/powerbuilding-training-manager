// 보조·Variation 운동 진행 분석: RPE Drift 대신 중량·정상 수행 반복·품질 지표(V1.9.2)
import type { Db, ISODate, PerformedSet } from '../domain/types';
import { qualityOf } from '../domain/effort';

export interface AccessorySession {
  date: ISODate;
  sets: { weight: number | null; reps?: number; quality: string; rpe?: number; restSeconds: number | null; flags: string[] }[];
  /** 가장 무거운 작업 중량 */
  topWeight: number | null;
  /** Clean·Limit 세트의 반복 합(정상 수행 반복) */
  normalReps: number;
  /** 같은 중량 세트에서 마지막 ÷ 첫 반복(반복 유지 능력). 비교 불가면 null */
  repRetention: number | null;
  normalSets: number;
  breakdownSets: number;
  unratedSets: number;
  /** 반복 상단을 채운 세트 비율 */
  topHitRate: number | null;
  repMax: number | null;
}
export interface AccessorySummary {
  exerciseId: string;
  sessions: AccessorySession[];
  /** 전체 세트 중 Clean·Limit 비율(미평가 제외) */
  normalRate: number | null;
  breakdownCount: number;
  /** 최근 21일 첫 세션 대비 마지막 세션 중량·정상 반복 변화 */
  recent: { days: number; weightChange: number | null; normalRepsChange: number | null; sessions: number } | null;
}

const live = (db: Db, exerciseId: string): PerformedSet[] =>
  Object.values(db.performed).filter((p) => !p.deleted && p.exerciseId === exerciseId && p.type !== 'warmup' && p.type !== 'extra' && !p.assist && p.plannedSetId !== null)
    .sort((a, b) => a.performedAt.localeCompare(b.performedAt));

export const accessorySummary = (db: Db, exerciseId: string): AccessorySummary => {
  const byDate = new Map<ISODate, PerformedSet[]>();
  for (const p of live(db, exerciseId)) byDate.set(p.sessionDate, [...(byDate.get(p.sessionDate) ?? []), p]);
  const sessions: AccessorySession[] = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, ps]) => {
    const plan = ps[0].plannedSetId ? db.plannedSets[ps[0].plannedSetId] : undefined;
    const repMax = plan?.repMax ?? plan?.reps ?? null;
    const q = ps.map(qualityOf);
    const normal = ps.filter((_, i) => q[i] === 'clean' || q[i] === 'limit');
    const w0 = ps[0].weight;
    const same = ps.filter((p) => p.weight === w0 && p.reps !== undefined);
    const weights = ps.map((p) => p.weight).filter((x): x is number => x !== null);
    return {
      date, repMax,
      sets: ps.map((p, i) => ({ weight: p.weight, reps: p.reps, quality: q[i], rpe: p.rpe, restSeconds: p.restSeconds ?? null, flags: p.flags })),
      topWeight: weights.length ? Math.max(...weights) : null,
      normalReps: normal.reduce((n, p) => n + (p.reps ?? 0), 0),
      repRetention: same.length >= 2 && (same[0].reps as number) > 0 ? (same[same.length - 1].reps as number) / (same[0].reps as number) : null,
      normalSets: normal.length, breakdownSets: q.filter((x) => x === 'breakdown').length, unratedSets: q.filter((x) => x === 'unrated').length,
      topHitRate: repMax ? ps.filter((p) => (p.reps ?? 0) >= repMax).length / ps.length : null,
    };
  });
  const rated = sessions.reduce((n, s) => n + s.sets.length - s.unratedSets, 0);
  const normal = sessions.reduce((n, s) => n + s.normalSets, 0);
  const last = sessions[sessions.length - 1];
  let recent: AccessorySummary['recent'] = null;
  if (last) {
    const from = new Date(Date.parse(`${last.date}T00:00:00Z`) - 21 * 86400000).toISOString().slice(0, 10);
    const win = sessions.filter((s) => s.date >= from);
    const first = win[0];
    recent = {
      days: 21, sessions: win.length,
      weightChange: win.length >= 2 && first.topWeight !== null && last.topWeight !== null ? last.topWeight - first.topWeight : null,
      normalRepsChange: win.length >= 2 ? last.normalReps - first.normalReps : null,
    };
  }
  return { exerciseId, sessions, normalRate: rated ? normal / rated : null, breakdownCount: sessions.reduce((n, s) => n + s.breakdownSets, 0), recent };
};
