// 디로드 트리거(순수 함수). 정기 디로드 없이, 문제가 보일 때만 제안한다.
// 근거: 선수들이 실제로 디로드를 결정한 신호(통증·관절 불편, 성과 정체·하락)와 디로드 방식(세트·중량·RPE 감소, 빈도·종목 유지).
// 수치(5%, 21일, 90%, 절반)는 연구로 정해진 값이 아니라 그 근거를 바탕으로 한 설계값이다.
export const DELOAD_VERSION = 'deload-1.0.0';

export const BAND_DELOAD = { periodicWeeks: 8 } as const;
export interface TopPoint { date: string; held: boolean }

/** 같은 리프트의 최근 두 Top이 모두 유지·감소 판정이면 트리거 */
export const stallTrigger = (byLift: Record<string, TopPoint[]>): DeloadTrigger[] => {
  const out: DeloadTrigger[] = [];
  for (const [exerciseId, pts] of Object.entries(byLift)) {
    const s = [...pts].sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
    if (s.length === 2 && s.every((x) => x.held)) out.push({ kind: 'stall', exerciseId, dates: s.map((x) => x.date) });
  }
  return out;
};

export const DELOAD = {
  /** 성과 하락 기준: 최근 기록이 직전 3주 최고치보다 5% 넘게 낮음 */
  e1rmDropPct: 0.05,
  windowDays: 21,
  /** 최근 기록으로 인정하는 기간(오래된 하락으로 제안하지 않음) */
  freshDays: 14,
  /** 성과 하락이 동시에 보여야 하는 메인 리프트 수 */
  minLifts: 2,
  /** 지난 디로드가 끝난 뒤 이 기간에는 성과 하락으로 제안하지 않음(통증은 예외) */
  cooldownDays: 21,
  /** 디로드 기간 */
  days: 7,
  /** 디로드 주 추천 중량: 평소 추천의 90% */
  loadPct: 0.9,
  /** 디로드 주 세트: 처방 세트의 절반(올림, 최소 1) */
  setFraction: 0.5,
  /** 메인 Top Set 목표 RPE와 상한 */
  mainTopRpe: 6, mainTopRpeMax: 6.5, mainCap: 7,
  /** 보조·Backoff 목표 RPE와 상한 */
  accRpe: 6.5, accRpeMax: 7, accCap: 7,
} as const;

export interface LiftPoint { date: string; e1rm: number }
export interface PainSession { date: string; pain: boolean }

export type DeloadTrigger =
  | { kind: 'pain'; exerciseId: string; dates: string[] }
  /** 체감 4단계 메인 리프트의 Top이 2주 연속 유지·감소(힘듦·한계·반복 실패) */
  | { kind: 'stall'; exerciseId: string; dates: string[] }
  /** 정기: 마지막 디로드(또는 루틴 시작) 뒤 8주 */
  | { kind: 'periodic'; since: string; weeks: number }
  | { kind: 'e1rm_drop'; lifts: { exerciseId: string; latest: number; peak: number; dropPct: number; date: string }[] };

const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

/** 같은 운동의 최근 두 세션 모두에 통증 태그가 있으면 트리거 */
export const painTrigger = (byExercise: Record<string, PainSession[]>): DeloadTrigger[] => {
  const out: DeloadTrigger[] = [];
  for (const [exerciseId, sessions] of Object.entries(byExercise)) {
    const s = [...sessions].sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
    if (s.length === 2 && s.every((x) => x.pain)) out.push({ kind: 'pain', exerciseId, dates: s.map((x) => x.date) });
  }
  return out;
};

/** 메인 리프트 2개 이상에서 최근 Top Set e1RM이 직전 3주 최고치보다 5% 넘게 낮으면 트리거 */
export const e1rmDropTrigger = (byLift: Record<string, LiftPoint[]>, today: string): Extract<DeloadTrigger, { kind: 'e1rm_drop' }> | null => {
  const lifts: { exerciseId: string; latest: number; peak: number; dropPct: number; date: string }[] = [];
  for (const [exerciseId, pts] of Object.entries(byLift)) {
    const s = [...pts].sort((a, b) => a.date.localeCompare(b.date));
    const last = s[s.length - 1];
    if (!last || dayDiff(today, last.date) > DELOAD.freshDays) continue;
    const prior = s.filter((p) => p.date < last.date && dayDiff(last.date, p.date) <= DELOAD.windowDays);
    if (!prior.length) continue;
    const peak = Math.max(...prior.map((p) => p.e1rm));
    const drop = 1 - last.e1rm / peak;
    if (drop > DELOAD.e1rmDropPct + 1e-9) lifts.push({ exerciseId, latest: last.e1rm, peak, dropPct: Math.round(drop * 1000) / 10, date: last.date });
  }
  return lifts.length >= DELOAD.minLifts ? { kind: 'e1rm_drop', lifts } : null;
};

/** 두 트리거를 합친다. 지난 디로드 직후(쿨다운)에는 성과 하락으로 제안하지 않는다 */
export const detectDeload = (i: { pain: Record<string, PainSession[]>; lifts: Record<string, LiftPoint[]>; today: string; lastDeloadEnd?: string | null; tops?: Record<string, TopPoint[]>; bandStart?: string | null }): DeloadTrigger[] => {
  const out = painTrigger(i.pain);
  const cooling = !!i.lastDeloadEnd && dayDiff(i.today, i.lastDeloadEnd) <= DELOAD.cooldownDays;
  const drop = cooling ? null : e1rmDropTrigger(i.lifts, i.today);
  if (drop) out.push(drop);
  if (!cooling && i.tops) {
    // 지난 디로드 뒤의 Top만 본다
    const after = Object.fromEntries(Object.entries(i.tops).map(([k, v]) => [k, v.filter((p) => !i.lastDeloadEnd || p.date > i.lastDeloadEnd)]));
    out.push(...stallTrigger(after));
  }
  const since = [i.bandStart, i.lastDeloadEnd].filter((x): x is string => !!x).sort().pop();
  if (i.bandStart && since && i.today >= since && dayDiff(i.today, since) >= BAND_DELOAD.periodicWeeks * 7) out.push({ kind: 'periodic', since, weeks: Math.floor(dayDiff(i.today, since) / 7) });
  return out;
};

/** 디로드 주 세트 수: 처방의 절반(올림, 최소 1) */
export const deloadSetCount = (n: number): number => Math.max(1, Math.ceil(n * DELOAD.setFraction));
