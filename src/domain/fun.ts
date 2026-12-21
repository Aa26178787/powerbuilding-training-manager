// 순서제 루틴(A 스쿼트 → B 벤치 → C 스모): 요일 없이 순서대로 돈다. 메인은 시합 동작 싱글 + 백오프, 나머지는 메뉴에서 고른다.
import type { Exercise, ISODate } from './types';

export const FUN_START_DEFAULT: ISODate = '2026-12-22';
export const MIGRATION_FUN = 'fun-routine-v1';
export const FUN_ROUTINE_VERSION = 'fun-1.0.0';

export type FunKind = 'A' | 'B' | 'C';
export type FunCond = 'good' | 'norm' | 'tired' | 'test';
export const FUN_ORDER: FunKind[] = ['A', 'B', 'C'];

export const FUN_KIND: Record<FunKind, { name: string; main: string; mainName: string; lower: boolean }> = {
  A: { name: '스쿼트', main: 'comp_squat', mainName: 'Comp Low-bar Squat', lower: true },
  B: { name: '벤치', main: 'comp_bench', mainName: 'Comp Paused Bench', lower: false },
  C: { name: '스모', main: 'comp_sumo', mainName: 'Comp Sumo Deadlift', lower: true },
};

export const FUN_COND_ORDER: FunCond[] = ['good', 'norm', 'tired', 'test'];
/** single: 오늘 싱글 목표 RPE. sb: 스쿼트·벤치 백오프 세트×반복, sumo: 스모 백오프(반복은 3회를 넘기지 않는다) */
export const FUN_COND: Record<FunCond, { ko: string; hint: string; single: number; sb: [number, number]; sumo: [number, number] }> = {
  good: { ko: '좋음', hint: '몸이 가볍고 컨디션이 좋다', single: 8.5, sb: [4, 4], sumo: [3, 3] },
  norm: { ko: '보통', hint: '평소 컨디션', single: 8, sb: [3, 5], sumo: [3, 3] },
  tired: { ko: '피곤', hint: '피곤하거나 회복이 덜 됐다', single: 7, sb: [1, 10], sumo: [2, 3] },
  test: { ko: '테스트', hint: '좋은 날 @9까지 올려 보기(주 1회)', single: 9, sb: [3, 3], sumo: [2, 3] },
};
/** 이번만 바꿀 수 있는 스쿼트·벤치 백오프 조합 */
export const FUN_BACKOFF_CHOICES: [number, number][] = [[3, 3], [4, 4], [4, 5], [3, 5], [2, 8], [1, 10]];
/** 백오프 강도는 @8 고정, 세트 중 한계(@9.5 이상)가 오면 중단을 제안 */
export const FUN_BACKOFF_RPE = 8;

export const funBackoffOf = (kind: FunKind, cond: FunCond): [number, number] => (kind === 'C' ? FUN_COND[cond].sumo : FUN_COND[cond].sb);

export type FunStyle = 'heavy' | 'light';
export interface FunCandidate {
  exerciseId: string;
  /** 약점·목표 종목(추천 점수에 가산) */
  target?: boolean;
  /** 이 종목만 쓰는 반복 범위(예: 정지 스모 3회) */
  reps?: [number, number];
  /** 이 종목만 쓰는 세트 수 */
  sets?: number;
  note?: string;
}
export interface FunSlot { id: string; name: string; style: FunStyle; candidates: FunCandidate[] }

const c = (exerciseId: string, extra: Partial<FunCandidate> = {}): FunCandidate => ({ exerciseId, ...extra });

export const FUN_SLOTS: Record<FunKind, FunSlot[]> = {
  A: [
    { id: 'a_lower', name: '하체 변형', style: 'heavy', candidates: [c('front_squat'), c('zercher'), c('bss_db', { note: '다리당 반복. 중량은 덤벨 한 개 무게' }), c('walking_lunge', { note: '다리당 반복. 중량은 덤벨 한 개 무게' })] },
    { id: 'a_pull', name: '당기기', style: 'heavy', candidates: [c('weighted_chinup', { target: true }), c('pendlay_row'), c('yates_row'), c('lat_pulldown'), c('db_row_1arm', { note: '팔당 반복' }), c('seated_cable_row')] },
    { id: 'a_finish', name: '마무리', style: 'light', candidates: [c('leg_ext'), c('ab_wheel'), c('shrug'), c('cable_crunch')] },
  ],
  B: [
    { id: 'b_press', name: '프레스', style: 'heavy', candidates: [c('dips_strength', { target: true, note: '정지 딥스는 하단에서 1초 정지' }), c('incline_bb'), c('push_press'), c('db_bench'), c('db_shoulder_press'), c('arnold_press')] },
    { id: 'b_back', name: '등', style: 'heavy', candidates: [c('lat_pulldown_single', { note: '팔당 반복' }), c('tbar_row'), c('cable_pullover'), c('lat_pulldown_wide'), c('lat_pulldown_under'), c('seated_cable_row')] },
    { id: 'b_finish', name: '마무리', style: 'light', candidates: [c('oh_triceps'), c('upright_row'), c('face_pull'), c('pushdown'), c('rear_delt_fly')] },
  ],
  C: [
    { id: 'c_hinge', name: '힌지', style: 'heavy', candidates: [c('rdl'), c('good_morning'), c('paused_sumo', { target: true, reps: [3, 3], note: '락아웃 보강. 무릎 바로 위에서 2초 정지, 3회가 기준' }), c('sldl'), c('weighted_back_ext', { target: true })] },
    { id: 'c_pull', name: '강한 당기기', style: 'heavy', candidates: [c('pullup_volume', { target: true }), c('croc_row', { note: '팔당 반복. 스트랩 사용' }), c('dips_volume', { target: true }), c('bb_row', { note: '허리 부담이 겹치니 후보에만 두고 추천에서는 뺍니다' }), c('landmine_press')] },
    { id: 'c_finish', name: '마무리', style: 'light', candidates: [c('weighted_situp'), c('farmer_carry', { note: '20m를 1회로 셉니다' }), c('shrug'), c('ab_wheel'), c('cable_crunch')] },
  ],
};

/** 추천에서 뺄 후보(후보로는 계속 보인다) */
export const FUN_NO_RECOMMEND = ['bb_row'];

const ex = (id: string, name: string, pattern: Exercise['pattern'], increment: number, opts: Partial<Exercise> = {}): Exercise => ({
  id, name, role: 'accessory', pattern, increment, rounding: 'down', loadMode: 'external', barbell: false, effortMode: 'accessory_quality', ...opts,
});
const BB = { barbell: true, equipment: 'barbell' as const };
const DB_ = { loadUnit: 'per_hand' as const, equipment: 'dumbbell' as const };
const C = { loadUnit: 'machine' as const, equipment: 'cable' as const };
const mus = (primaryMuscles: string[], secondaryMuscles: string[] = []) => ({ primaryMuscles, secondaryMuscles });

/** 메뉴에서 새로 쓰는 운동. 처음 고를 때 같은 계열 기록이 없으면 시작 중량을 직접 정한다 */
export const FUN_NEW_EXERCISES: Exercise[] = [
  ex('front_squat', 'Front Squat', 'squat', 2.5, { ...BB, category: 'legs', variationOf: { compExerciseId: 'comp_squat', kBase: 0.7 }, ...mus(['quads', 'glutes'], ['erectors', 'upper_back']) }),
  ex('zercher', 'Zercher Squat', 'squat', 2.5, { ...BB, category: 'legs', variationOf: { compExerciseId: 'comp_squat', kBase: 0.6 }, ...mus(['quads', 'glutes'], ['erectors', 'upper_back', 'biceps']) }),
  ex('walking_lunge', 'Walking Lunge (DB)', 'quads', 2, { ...DB_, unilateral: true, category: 'legs', ...mus(['quads', 'glutes'], ['adductors', 'hams']) }),
  ex('weighted_chinup', 'Weighted Chin-up', 'pullup', 1.25, { loadMode: 'bodyweight_plus', equipment: 'bodyweight', category: 'back', relatedOf: { exerciseId: 'pullup_strength', kBase: 1.05 }, ...mus(['lats', 'biceps'], ['upper_back']) }),
  ex('pendlay_row', 'Pendlay Row', 'row', 2.5, { ...BB, category: 'back', ...mus(['upper_back', 'lats'], ['rear_delt', 'biceps', 'erectors']) }),
  ex('yates_row', 'Yates Row', 'row', 2.5, { ...BB, category: 'back', ...mus(['upper_back', 'lats'], ['rear_delt', 'biceps', 'erectors']) }),
  ex('bb_row', 'Barbell Row', 'row', 2.5, { ...BB, category: 'back', ...mus(['upper_back', 'lats'], ['rear_delt', 'biceps', 'erectors']) }),
  ex('croc_row', 'Croc Row', 'row', 2, { ...DB_, unilateral: true, category: 'back', ...mus(['upper_back', 'lats'], ['rear_delt', 'biceps', 'forearms']) }),
  ex('tbar_row', 'T-bar Row', 'row', 2.5, { equipment: 'plate_loaded', category: 'back', ...mus(['upper_back', 'lats'], ['rear_delt', 'biceps']) }),
  ex('lat_pulldown_single', 'Single-arm Lat Pulldown', 'pullup', 1.25, { ...C, unilateral: true, category: 'back', ...mus(['lats'], ['biceps', 'upper_back']) }),
  ex('lat_pulldown_wide', 'Wide-grip Lat Pulldown', 'pullup', 2.5, { ...C, category: 'back', ...mus(['lats'], ['biceps', 'upper_back']) }),
  ex('lat_pulldown_under', 'Underhand Lat Pulldown', 'pullup', 2.5, { ...C, category: 'back', ...mus(['lats', 'biceps'], ['upper_back']) }),
  ex('cable_pullover', 'Cable Pullover', 'pullup', 1.25, { ...C, category: 'back', ...mus(['lats'], ['triceps']) }),
  ex('incline_bb', 'Incline Barbell Press', 'chest_acc', 1.25, { ...BB, category: 'chest', variationOf: { compExerciseId: 'comp_bench', kBase: 0.78 }, ...mus(['chest', 'front_delt'], ['triceps']) }),
  ex('push_press', 'Push Press', 'ohp', 1.25, { ...BB, category: 'delts', ...mus(['front_delt'], ['triceps', 'side_delt']) }),
  ex('db_shoulder_press', 'DB Shoulder Press', 'ohp', 2, { ...DB_, category: 'delts', ...mus(['front_delt', 'side_delt'], ['triceps']) }),
  ex('arnold_press', 'Arnold Press', 'ohp', 2, { ...DB_, category: 'delts', ...mus(['front_delt', 'side_delt'], ['triceps']) }),
  ex('landmine_press', 'Landmine Press', 'ohp', 1.25, { equipment: 'other', category: 'delts', ...mus(['front_delt', 'chest'], ['triceps']) }),
  ex('upright_row', 'Upright Row', 'delts', 2.5, { ...BB, category: 'delts', ...mus(['side_delt', 'traps'], ['biceps']) }),
  ex('face_pull', 'Face Pull', 'delts', 1.25, { ...C, category: 'delts', ...mus(['rear_delt'], ['upper_back']) }),
  ex('shrug', 'Barbell Shrug', 'traps', 2.5, { ...BB, category: 'back', ...mus(['traps']) }),
  ex('ab_wheel', 'Ab Wheel Rollout', 'core', 1, { bodyweightOnly: true, equipment: 'bodyweight', category: 'core', ...mus(['abs']) }),
  ex('weighted_situp', 'Weighted Sit-up', 'core', 2.5, { equipment: 'other', category: 'core', ...mus(['abs']) }),
  ex('farmer_carry', "Farmer's Carry (DB)", 'core', 2, { ...DB_, category: 'core', ...mus(['forearms', 'traps'], ['abs', 'erectors']) }),
  ex('good_morning', 'Good Morning', 'hinge', 2.5, { ...BB, category: 'legs', variationOf: { compExerciseId: 'comp_sumo', kBase: 0.4 }, ...mus(['erectors', 'glutes'], ['hams']) }),
  ex('sldl', 'Stiff-leg Deadlift', 'hinge', 2.5, { ...BB, category: 'legs', variationOf: { compExerciseId: 'comp_sumo', kBase: 0.6 }, ...mus(['hams', 'erectors'], ['glutes']) }),
];

export const funKindLabel = (k: FunKind) => `${k} · ${FUN_KIND[k].name}`;
