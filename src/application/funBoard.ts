// 순서제 루틴의 도전 요소: 랩 PR 기록판, 주간 미션 3개, 주간 랜덤 챌린지, 배지·레벨. 모두 기록에서 계산한다(따로 저장하지 않음).
import type { Db, ISODate, ISODateTime, PerformedSet } from '../domain/types';
import { addDays, diffDays, weekStart } from '../engine/dates';
import { Ctx } from './ctx';
import { livePerformed } from './recommend';

const real = (p: PerformedSet) => !p.deleted && p.type !== 'warmup' && p.weight !== null && (p.reps ?? 0) >= 1 && !p.assist && !p.flags.length;
const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export interface PrEvent { id: string; exerciseId: string; date: ISODate; weight: number; reps: number; prev: number; kind: 'lap' | 'single' }

/** 한 운동의 기록을 시간순으로 훑어 랩 PR(같은 중량 이상에서 최고 반복) · 싱글 PR(최고 싱글 중량) 사건을 만든다. 첫 기록은 PR로 세지 않는다 */
export const prEventsOf = (db: Db, exerciseId: string): PrEvent[] => {
  const sets = livePerformed(db, (p) => p.exerciseId === exerciseId && real(p));
  const out: PrEvent[] = [];
  let bestSingle = 0;
  sets.forEach((p, i) => {
    const w = p.weight as number;
    const reps = p.reps as number;
    if (i > 0) {
      const prevReps = Math.max(0, ...sets.slice(0, i).filter((q) => (q.weight as number) >= w - 1e-6).map((q) => q.reps as number));
      if (reps > prevReps && prevReps > 0) out.push({ id: `${p.id}:lap`, exerciseId, date: p.sessionDate, weight: w, reps, prev: prevReps, kind: 'lap' });
      if (p.type === 'top' && reps >= 1 && w > bestSingle && bestSingle > 0) out.push({ id: `${p.id}:single`, exerciseId, date: p.sessionDate, weight: w, reps, prev: bestSingle, kind: 'single' });
    }
    if (p.type === 'top' && w > bestSingle) bestSingle = w;
  });
  return out;
};

/** 방금 기록한 세트가 PR인지(기록 직후 알림용) */
export const prOfSet = (db: Db, setId: string): PrEvent | null => {
  const p = db.performed[setId];
  if (!p || !real(p)) return null;
  const ev = prEventsOf(db, p.exerciseId).filter((e) => e.id.startsWith(`${setId}:`));
  return ev.find((e) => e.kind === 'single') ?? ev[0] ?? null;
};

export const allPrEvents = (db: Db): PrEvent[] => {
  const ids = new Set(Object.values(db.performed).filter((p) => !p.deleted && real(p)).map((p) => p.exerciseId));
  return [...ids].filter((id) => !id.startsWith('arm:')).flatMap((id) => prEventsOf(db, id)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
};

/** 운동별 현재 랩 기록: 최고 싱글 중량과 중량별 최고 반복 */
export const lapBoard = (db: Db): { exerciseId: string; name: string; bestSingle: number | null; laps: { weight: number; reps: number; date: ISODate }[] }[] => {
  const byEx = new Map<string, PerformedSet[]>();
  for (const p of livePerformed(db, real)) if (!p.exerciseId.startsWith('arm:')) byEx.set(p.exerciseId, [...(byEx.get(p.exerciseId) ?? []), p]);
  return [...byEx.entries()].map(([exerciseId, sets]) => {
    const tops = sets.filter((p) => p.type === 'top');
    const weights = [...new Set(sets.map((p) => p.weight as number))].sort((a, b) => b - a);
    const laps = weights.slice(0, 3).map((w) => {
      const best = sets.filter((p) => eq(p.weight as number, w)).sort((a, b) => (b.reps as number) - (a.reps as number))[0];
      return { weight: w, reps: best.reps as number, date: best.sessionDate };
    });
    return { exerciseId, name: db.exercises[exerciseId]?.name ?? exerciseId, bestSingle: tops.length ? Math.max(...tops.map((p) => p.weight as number)) : null, laps };
  }).sort((a, b) => a.name.localeCompare(b.name));
};

/** 추천 점수용: 마지막 세션의 반복이 그 중량의 랩 최고에 한 번 이내로 가까운가 */
export const nearLapPr = (db: Db, exerciseId: string): boolean => {
  const sets = livePerformed(db, (p) => p.exerciseId === exerciseId && real(p));
  if (sets.length < 2) return false;
  const lastDate = sets[sets.length - 1].sessionDate;
  const last = sets.filter((p) => p.sessionDate === lastDate);
  const top = last.sort((a, b) => (b.weight as number) - (a.weight as number))[0];
  const best = Math.max(...sets.filter((p) => (p.weight as number) >= (top.weight as number) - 1e-6).map((p) => p.reps as number));
  return (top.reps as number) >= best - 1 && (top.reps as number) < best + 1 && sets.some((p) => p.sessionDate < lastDate);
};

// ───────── 주간 미션 ─────────

export interface Mission { id: string; text: string; target: number; count: number; unit: string; done: boolean }

const WEEK0: ISODate = '2026-01-05';
export const weekIndex = (ws: ISODate): number => Math.round(diffDays(ws, WEEK0) / 7);

const inWeek = (d: ISODate, ws: ISODate) => d >= ws && d <= addDays(ws, 6);
const funMainSet = (db: Db, p: PerformedSet) => !!p.instanceId && db.instances[p.instanceId]?.fun?.role === 'main';
const isPullEx = (id: string) => id === 'pullup_strength' || id === 'pullup_volume' || id === 'pullup_bw' || id === 'weighted_chinup';
const isDipEx = (id: string) => id === 'dips_strength' || id === 'dips_volume';
const armOf = (db: Db, ws: ISODate, exId: string) => new Set(livePerformed(db, (p) => p.exerciseId === exId && inWeek(p.sessionDate, ws) && p.type !== 'warmup' && p.plannedSetId !== null).map((p) => p.sessionDate)).size;

const countFor = (db: Db, ws: ISODate, id: string): number => {
  const perf = livePerformed(db, (p) => inWeek(p.sessionDate, ws) && p.type !== 'warmup');
  if (id === 'singles') return perf.filter((p) => p.type === 'top' && funMainSet(db, p) && (p.reps ?? 0) >= 1 && (p.rpe ?? 0) >= 8).length;
  if (id === 'pull') return perf.filter((p) => isPullEx(p.exerciseId)).reduce((n, p) => n + (p.reps ?? 0), 0);
  if (id === 'dips') return perf.filter((p) => isDipEx(p.exerciseId) && p.plannedSetId !== null).length;
  if (id === 'sessions') return new Set(perf.filter((p) => funMainSet(db, p)).map((p) => p.sessionDate)).size;
  if (id === 'menu_new') {
    const before = new Set(livePerformed(db, (p) => p.sessionDate < ws && p.type !== 'warmup').map((p) => p.exerciseId));
    return new Set(perf.filter((p) => !before.has(p.exerciseId) && !p.exerciseId.startsWith('arm:') && !!p.instanceId && db.instances[p.instanceId]?.fun?.role === 'menu').map((p) => p.exerciseId)).size;
  }
  if (id === 'arm_bp') return armOf(db, ws, 'arm:r_back_pressure');
  if (id === 'arm_cup') return armOf(db, ws, 'arm:r_wrist_curl');
  return 0;
};

interface MissionDef { id: string; text: (n: number) => string; base: number; max: number; unit: string; scale: boolean }
const DEFS: Record<string, MissionDef> = {
  singles: { id: 'singles', text: (n) => `싱글 @8 이상 ${n}번`, base: 3, max: 5, unit: '번', scale: false },
  pull: { id: 'pull', text: (n) => `풀업·친업 합계 ${n}회`, base: 30, max: 60, unit: '회', scale: true },
  dips: { id: 'dips', text: (n) => `딥스 ${n}세트`, base: 6, max: 12, unit: '세트', scale: true },
  sessions: { id: 'sessions', text: (n) => `세션 ${n}번 끝내기`, base: 4, max: 5, unit: '번', scale: false },
  menu_new: { id: 'menu_new', text: (n) => `처음 해 보는 메뉴 ${n}개`, base: 2, max: 4, unit: '개', scale: false },
  arm_bp: { id: 'arm_bp', text: (n) => `Back Pressure ${n}번`, base: 2, max: 3, unit: '번', scale: false },
  arm_cup: { id: 'arm_cup', text: (n) => `Cupping ${n}번`, base: 2, max: 3, unit: '번', scale: false },
};
const ROTATE_B = ['pull', 'dips', 'menu_new', 'sessions'];
const ROTATE_C = ['arm_bp', 'arm_cup'];

const missionIds = (ws: ISODate): string[] => {
  const i = weekIndex(ws);
  return ['singles', ROTATE_B[((i % ROTATE_B.length) + ROTATE_B.length) % ROTATE_B.length], ROTATE_C[((i % 2) + 2) % 2]];
};

/** 이번 주 미션 3개. 앞선 주에 미션을 모두 채운 횟수(최대 3주)만큼 목표를 20%씩 올린다 */
export const weeklyMissions = (db: Db, ws0: ISODate, start: ISODate): Mission[] => {
  const ws = weekStart(ws0);
  let streak = 0;
  for (let k = 1; k <= 3; k += 1) {
    const prev = addDays(ws, -7 * k);
    if (prev < weekStart(start)) break;
    const ids = missionIds(prev);
    if (ids.every((id) => countFor(db, prev, id) >= DEFS[id].base)) streak += 1; else break;
  }
  return missionIds(ws).map((id) => {
    const d = DEFS[id];
    const target = d.scale ? Math.min(d.max, Math.round(d.base * (1 + 0.2 * streak))) : Math.min(d.max, d.base + (streak >= 2 && d.id !== 'sessions' ? 1 : 0));
    const count = countFor(db, ws, id);
    return { id, text: d.text(target), target, count, unit: d.unit, done: count >= target };
  });
};

export const missionHistory = (db: Db, start: ISODate, today: ISODate): { ws: ISODate; done: number }[] => {
  const out: { ws: ISODate; done: number }[] = [];
  for (let ws = weekStart(start); ws <= weekStart(today); ws = addDays(ws, 7)) out.push({ ws, done: weeklyMissions(db, ws, start).filter((m) => m.done).length });
  return out;
};

// ───────── 주간 랜덤 챌린지 ─────────

export interface ChallengeDef { id: string; name: string; unit: string }
export const CHALLENGES: ChallengeDef[] = [
  { id: 'dips_bw', name: '맨몸 딥스 최대 반복', unit: '회' },
  { id: 'pullup_bw', name: '맨몸 풀업 최대 반복', unit: '회' },
  { id: 'ab_wheel', name: '앱 휠 연속 최대 반복', unit: '회' },
  { id: 'kb_swing', name: '케틀벨 스윙 1분 반복', unit: '회' },
];
/** 주마다 하나, 같은 주에는 항상 같은 챌린지(기록에서 정해지므로 저장하지 않는다) */
export const challengeOf = (ws: ISODate): ChallengeDef => {
  const i = weekIndex(weekStart(ws));
  return CHALLENGES[((i * 7 + 3) % CHALLENGES.length + CHALLENGES.length) % CHALLENGES.length];
};
export const challengeLog = (db: Db) => Object.entries(db.settings.fun?.challenges ?? {}).map(([ws, v]) => ({ ws, ...v })).filter((x) => x.result !== undefined).sort((a, b) => b.ws.localeCompare(a.ws));
export const setChallengeResult = (db: Db, ws: ISODate, result: number, ctx: Ctx) => {
  const def = challengeOf(ws);
  const fun = db.settings.fun;
  const challenges: NonNullable<NonNullable<typeof fun>['challenges']> = { ...(fun?.challenges ?? {}), [weekStart(ws)]: { id: def.id, result, at: ctx.now as ISODateTime } };
  return { settings: { fun: { ...(fun as NonNullable<typeof fun>), challenges } } };
};

// ───────── 배지 · 레벨 ─────────

export interface BadgeDef { id: string; name: string; hint: string }
export const BADGES: BadgeDef[] = [
  { id: 'first_single_pr', name: '첫 싱글 PR', hint: '메인 싱글 최고 중량을 처음 넘기기' },
  { id: 'first_lap_pr', name: '첫 랩 PR', hint: '같은 중량에서 반복 기록을 처음 깨기' },
  { id: 'mission_streak4', name: '미션 4주 연속', hint: '4주 연속 미션 3개 모두 달성' },
  { id: 'menu20', name: '메뉴 20종', hint: '서로 다른 메뉴 운동 20종 경험' },
  { id: 'dips50', name: '딥스 +50kg', hint: '추가 중량 50kg 이상으로 딥스 1회 이상' },
  { id: 'sessions30', name: '30세션', hint: '순서제 세션 30번 끝내기' },
];

export interface FunStats { points: number; level: number; toNext: number; prCount: number; missionsDone: number; challenges: number; sessions: number; badges: { def: BadgeDef; earned: boolean }[]; menuCount: number }

export const funStats = (db: Db, today: ISODate): FunStats => {
  const fun = db.settings.fun;
  const start = fun?.start ?? today;
  const prs = allPrEvents(db);
  const hist = missionHistory(db, start, addDays(weekStart(today), -7));
  const missionsDone = hist.reduce((n, h) => n + h.done, 0);
  const sessions = new Set(livePerformed(db, (p) => funMainSet(db, p) && p.type !== 'warmup').map((p) => p.sessionDate)).size;
  const challenges = Object.values(fun?.challenges ?? {}).filter((c) => c.result !== undefined).length;
  const menuEx = new Set(livePerformed(db, (p) => !!p.instanceId && db.instances[p.instanceId]?.fun?.role === 'menu').map((p) => p.exerciseId));
  const dips50 = livePerformed(db, (p) => isDipEx(p.exerciseId) && (p.weight ?? 0) >= 50 && (p.reps ?? 0) >= 1).length > 0;
  let run = 0; let best = 0;
  for (const h of hist) { run = h.done === 3 ? run + 1 : 0; best = Math.max(best, run); }
  const earned: Record<string, boolean> = {
    first_single_pr: prs.some((e) => e.kind === 'single'), first_lap_pr: prs.some((e) => e.kind === 'lap'),
    mission_streak4: best >= 4, menu20: menuEx.size >= 20, dips50, sessions30: sessions >= 30,
  };
  const points = prs.length + missionsDone * 3 + challenges * 2 + Math.floor(sessions / 5);
  const level = 1 + Math.floor(points / 10);
  return { points, level, toNext: 10 - (points % 10), prCount: prs.length, missionsDone, challenges, sessions, menuCount: menuEx.size, badges: BADGES.map((def) => ({ def, earned: !!earned[def.id] })) };
};
