// 새 팔씨름 루틴(사용자 설문 기반, ARM SYSTEM 대체). 원본 ARM SYSTEM 자료를 담지 않는다.
// 진행: 주종목은 3주 %1RM 파동(반복을 줄이며 중량 상승), 스태틱은 10초 @8 이하면 증량, 컬은 반복 상단 달성 시 증량.
import type { Exercise, ISODate } from './types';

export const ARM_ROUTINE_VERSION = 'arm-routine-1.0.0';
export const ARM_ROUTINE_START: ISODate = '2026-12-14';
export const MIGRATION_ARM_ROUTINE = 'arm-routine-v1';

/** heavy·medium: 3주 파동 / static: 유지 시간 / curl: 반복 범위 진행 */
export type ArmRoutineKind = 'heavy' | 'medium' | 'static' | 'curl';

export interface ArmRoutineItem {
  key: string;
  exerciseId: string;
  weekday: number;
  sets: number;
  kind: ArmRoutineKind;
  /** heavy·medium: 파동 1~3주 반복수 */
  waveReps?: [number, number, number];
  repMin?: number;
  repMax?: number;
  seconds?: number;
  rom: string;
  execution: string[];
  notes: string[];
  /** 컬처럼 양손을 한 번에 하는 종목 */
  bilateral?: boolean;
  /** 추정 1RM 그래프로 성장을 보는 종목(능력 이름) */
  tracked?: string;
}

/** 파동 주차별 목표 RPE(반복수는 항목의 waveReps) */
export const WAVE_RPE: [number, number, number] = [8, 8, 8.5];
export const WAVE_LABEL = ['1주 (가장 가벼움)', '2주', '3주 (가장 무거움)'];

const ex = (id: string, name: string, increment: number, extra: Partial<Exercise> = {}): Exercise => ({
  id, name, role: 'arm', pattern: 'arm', increment, rounding: 'nearest', loadMode: 'external', barbell: false, ...extra,
});

export const ARM_ROUTINE_EXERCISES: Exercise[] = [
  ex('arm:r_back_pressure', 'Back Pressure (로딩핀·도복띠)', 1.25, { unilateral: true, equipment: 'plate_loaded' }),
  ex('arm:r_static_back_pressure', 'Back Pressure 스태틱 홀드', 1.25, { unilateral: true, equipment: 'plate_loaded' }),
  ex('arm:r_fat_wrist_curl', '팻그립 바벨 리스트 컬', 1.25, { equipment: 'barbell' }),
  ex('arm:r_wrist_curl', '바벨 리스트 컬 (Cupping)', 1.25, { equipment: 'barbell' }),
  ex('arm:r_ez_preacher', 'EZ바 프리처 컬', 2.5, { equipment: 'barbell' }),
  ex('arm:r_pronation', 'Pronation (로딩핀·도복띠)', 1.25, { unilateral: true, equipment: 'plate_loaded' }),
  ex('arm:r_supination', 'Supination (로딩핀·도복띠)', 1.25, { unilateral: true, equipment: 'plate_loaded' }),
  ex('arm:r_hammer', '팻그립 덤벨 해머 컬', 2, { equipment: 'dumbbell', loadUnit: 'per_hand' }),
  ex('arm:r_seated_curl', '시티드 바벨 컬', 2.5, { equipment: 'barbell' }),
  ex('arm:r_side_pressure', 'Side Pressure (케이블·도복띠)', 2.5, { unilateral: true, equipment: 'cable', loadUnit: 'machine' }),
  ex('arm:r_static_side', 'Side Pressure 스태틱 홀드', 2.5, { unilateral: true, equipment: 'cable', loadUnit: 'machine' }),
  ex('arm:r_riser', 'Riser (로딩핀·도복띠)', 1.25, { unilateral: true, equipment: 'plate_loaded' }),
  ex('arm:r_rolling_handle', '롤링 핸들 (악력·손목)', 1.25, { equipment: 'plate_loaded' }),
  ex('arm:r_wrist_roller', '리스트 롤러', 1.25, { equipment: 'other' }),
];

const FIRST = '파워빌딩이 길어졌거나 디로드 주면 이 종목만 하고 나머지는 건너뜁니다';
const HEAVY = ['속도가 눈에 띄게 떨어지면 남은 반복이 있어도 세트를 끝냅니다(대략 @8)'];
const SLOW = ['반복 범위를 채우고 1~2회 남았을 때 끝냅니다'];
const STATIC = ['테이블 각도에서 손목을 말아 넣은 채 5~10초 버팁니다', '10초를 @8 이하로 버티면 다음에 중량을 올립니다'];

export const ARM_ROUTINE_ITEMS: ArmRoutineItem[] = [
  // 월 (약 24분)
  { key: 'mon_bp', exerciseId: 'arm:r_back_pressure', weekday: 1, sets: 4, kind: 'heavy', waveReps: [5, 4, 3], rom: 'Short ROM', execution: ['Explosive Start'], notes: ['테이블에서 쓰는 구간(시작 자세에서 1/3 정도)만 움직입니다', ...HEAVY, FIRST], tracked: 'Back Pressure' },
  { key: 'mon_bp_static', exerciseId: 'arm:r_static_back_pressure', weekday: 1, sets: 2, kind: 'static', seconds: 10, rom: '테이블 각도', execution: ['Max Tension'], notes: STATIC },
  { key: 'mon_fat_wc', exerciseId: 'arm:r_fat_wrist_curl', weekday: 1, sets: 3, kind: 'curl', repMin: 6, repMax: 8, bilateral: true, rom: 'Full ROM', execution: ['Slow Negative 3s'], notes: ['가벼운 신전(손등 쪽 20~30°)에서 최대 컵핑까지. 최대 신전은 하지 않습니다', ...SLOW] },
  { key: 'mon_preacher', exerciseId: 'arm:r_ez_preacher', weekday: 1, sets: 3, kind: 'curl', repMin: 8, repMax: 10, bilateral: true, rom: 'Full ROM', execution: ['No Bounce'], notes: ['하단에서 반동 없이 올립니다', ...SLOW] },
  // 화 (약 12분)
  { key: 'tue_pro', exerciseId: 'arm:r_pronation', weekday: 2, sets: 3, kind: 'medium', waveReps: [8, 7, 6], rom: 'Full ROM', execution: ['Pause 1s'], notes: ['손바닥이 하늘(편하게 돌아가는 지점) → 손등이 하늘. 끝에서 1초 정지', '띠 각도는 중간 지점에서 가장 무겁게', ...SLOW, FIRST] },
  { key: 'tue_sup', exerciseId: 'arm:r_supination', weekday: 2, sets: 3, kind: 'medium', waveReps: [8, 7, 6], rom: 'Full ROM', execution: ['Pause 1s'], notes: ['손등이 하늘 → 손바닥이 하늘(편하게 돌아가는 지점). 끝에서 1초 정지', ...SLOW] },
  // 수 (약 22분)
  { key: 'wed_wc', exerciseId: 'arm:r_wrist_curl', weekday: 3, sets: 4, kind: 'heavy', waveReps: [5, 4, 3], bilateral: true, rom: 'Short ROM', execution: ['Explosive Start', 'Pause 1s'], notes: ['뉴트럴 → 최대 컵핑. 정점에서 1초 정지', ...HEAVY, FIRST], tracked: 'Cupping' },
  { key: 'wed_bp', exerciseId: 'arm:r_back_pressure', weekday: 3, sets: 3, kind: 'medium', waveReps: [8, 7, 6], rom: 'Full ROM', execution: ['Slow Negative 3s'], notes: ['편하게 늘어나는 지점까지 내립니다', ...SLOW] },
  { key: 'wed_hammer', exerciseId: 'arm:r_hammer', weekday: 3, sets: 3, kind: 'curl', repMin: 8, repMax: 10, bilateral: true, rom: 'Full ROM', execution: ['Slow Negative 2s'], notes: ['양손 동시. 중량은 한 손 덤벨 무게', ...SLOW] },
  // 목 (약 12분)
  { key: 'thu_pro', exerciseId: 'arm:r_pronation', weekday: 4, sets: 3, kind: 'heavy', waveReps: [5, 4, 3], rom: 'Short ROM', execution: ['Explosive Start'], notes: ['뉴트럴에서 손바닥 쪽 20~30° → 손등이 비스듬히 하늘(약 45°)', '띠 각도는 뉴트럴 근처에서 가장 무겁게', ...HEAVY, FIRST], tracked: 'Pronation' },
  { key: 'thu_curl', exerciseId: 'arm:r_seated_curl', weekday: 4, sets: 3, kind: 'curl', repMin: 6, repMax: 8, bilateral: true, rom: 'Full ROM', execution: ['Controlled'], notes: ['상체 반동 없이', ...SLOW] },
  // 금 (약 11분)
  { key: 'fri_side', exerciseId: 'arm:r_side_pressure', weekday: 5, sets: 3, kind: 'heavy', waveReps: [6, 5, 5], rom: 'Short ROM', execution: ['Explosive Start'], notes: ['프리처 벤치에 팔꿈치를 고정합니다', ...HEAVY, FIRST], tracked: 'Side Pressure' },
  { key: 'fri_side_static', exerciseId: 'arm:r_static_side', weekday: 5, sets: 2, kind: 'static', seconds: 10, rom: '테이블 각도', execution: ['Max Tension'], notes: STATIC },
  { key: 'fri_riser', exerciseId: 'arm:r_riser', weekday: 5, sets: 2, kind: 'medium', waveReps: [8, 7, 6], rom: 'Full ROM', execution: ['Pause 1s'], notes: ['정점에서 1초 정지', ...SLOW] },
];

export const ARM_ROUTINE_DAY_LABEL: Record<number, string> = { 1: '월', 2: '화', 3: '수', 4: '목', 5: '금' };

/** 휴식(같은 팔 기준): 고중량 2분, 스태틱 1분 30초, 그 외 1분. 양손 컬은 1분 30초 */
export const armRoutineRest = (item: Pick<ArmRoutineItem, 'kind' | 'bilateral'>): number =>
  item.kind === 'heavy' ? 120 : item.kind === 'static' || item.bilateral ? 90 : 60;

// ───────── 순서제 메뉴: 세션마다 2개를 골라 "무겁게(3~5회)" 또는 "중간(6~8회)"으로 한다 ─────────
export type ArmMenuKind = 'heavy' | 'medium';
export interface ArmMenuCandidate {
  id: string;
  exerciseId: string;
  name: string;
  /** heavy·medium: 고를 수 있는 강도. static·curl: 고정 처방 */
  fixed?: 'static' | 'curl';
  tracked?: string;
  bilateral?: boolean;
  repMin?: number;
  repMax?: number;
  /** 같은 종목의 기록을 이어 쓰기 위한 가동범위(강도별) */
  rom?: { heavy: string; medium: string };
  execution?: { heavy: string[]; medium: string[] };
  notes: string[];
  /** 주간 미션과 연결되는 이름 */
  mission?: string;
}

const ROM_PAIR = { heavy: 'Short ROM', medium: 'Full ROM' };
const EXEC_PAIR = { heavy: ['Explosive Start'], medium: ['Slow Negative 3s'] };

export const ARM_MENU: ArmMenuCandidate[] = [
  { id: 'bp', exerciseId: 'arm:r_back_pressure', name: 'Back Pressure', tracked: 'Back Pressure', mission: 'bp', rom: ROM_PAIR, execution: EXEC_PAIR, notes: ['무겁게는 테이블에서 쓰는 구간(시작 자세에서 1/3 정도)만, 중간은 편하게 늘어나는 지점까지 움직입니다'] },
  { id: 'bp_static', exerciseId: 'arm:r_static_back_pressure', name: 'Back Pressure 스태틱 홀드', fixed: 'static', notes: STATIC },
  { id: 'cupping', exerciseId: 'arm:r_wrist_curl', name: 'Cupping (바벨 리스트 컬)', tracked: 'Cupping', mission: 'cupping', bilateral: true, rom: ROM_PAIR, execution: { heavy: ['Explosive Start', 'Pause 1s'], medium: ['Slow Negative 3s'] }, notes: ['뉴트럴 → 최대 컵핑. 가벼운 신전(손등 쪽 20~30°)까지만, 최대 신전은 하지 않습니다'] },
  { id: 'fat_wc', exerciseId: 'arm:r_fat_wrist_curl', name: '팻그립 바벨 리스트 컬', fixed: 'curl', bilateral: true, repMin: 6, repMax: 8, notes: ['가벼운 신전에서 최대 컵핑까지', ...SLOW] },
  { id: 'pron', exerciseId: 'arm:r_pronation', name: 'Pronation', tracked: 'Pronation', rom: ROM_PAIR, execution: { heavy: ['Explosive Start'], medium: ['Pause 1s'] }, notes: ['무겁게: 뉴트럴에서 손바닥 쪽 20~30° → 손등이 비스듬히 하늘(약 45°). 중간: 손바닥이 하늘 → 손등이 하늘, 끝에서 1초 정지'] },
  { id: 'sup', exerciseId: 'arm:r_supination', name: 'Supination', rom: ROM_PAIR, execution: { heavy: ['Explosive Start'], medium: ['Pause 1s'] }, notes: ['손등이 하늘 → 손바닥이 하늘(편하게 돌아가는 지점). 끝에서 1초 정지'] },
  { id: 'side', exerciseId: 'arm:r_side_pressure', name: 'Side Pressure', tracked: 'Side Pressure', rom: ROM_PAIR, execution: EXEC_PAIR, notes: ['프리처 벤치에 팔꿈치를 고정합니다'] },
  { id: 'side_static', exerciseId: 'arm:r_static_side', name: 'Side Pressure 스태틱 홀드', fixed: 'static', notes: STATIC },
  { id: 'riser', exerciseId: 'arm:r_riser', name: 'Riser', rom: ROM_PAIR, execution: { heavy: ['Explosive Start'], medium: ['Pause 1s'] }, notes: ['정점에서 1초 정지'] },
  { id: 'preacher', exerciseId: 'arm:r_ez_preacher', name: 'EZ바 프리처 컬', fixed: 'curl', bilateral: true, repMin: 8, repMax: 10, notes: ['하단에서 반동 없이 올립니다', ...SLOW] },
  { id: 'hammer', exerciseId: 'arm:r_hammer', name: '팻그립 해머 컬', fixed: 'curl', bilateral: true, repMin: 8, repMax: 10, notes: ['양손 동시. 중량은 한 손 덤벨 무게', ...SLOW] },
  { id: 'seated_curl', exerciseId: 'arm:r_seated_curl', name: '시티드 바벨 컬', fixed: 'curl', bilateral: true, repMin: 6, repMax: 8, notes: ['상체 반동 없이', ...SLOW] },
  { id: 'rolling', exerciseId: 'arm:r_rolling_handle', name: '롤링 핸들', fixed: 'curl', bilateral: true, repMin: 8, repMax: 12, notes: ['손목과 손가락으로 핸들을 굴려 올립니다. 팔꿈치는 고정', ...SLOW] },
  { id: 'wrist_roller', exerciseId: 'arm:r_wrist_roller', name: '리스트 롤러', fixed: 'curl', bilateral: true, repMin: 2, repMax: 3, notes: ['끈을 끝까지 감고 내리면 1회입니다', '끝까지 가면 한 세트 끝'] },
];

export const armMenuKinds = (c: ArmMenuCandidate): (ArmMenuKind | 'static' | 'curl')[] => (c.fixed ? [c.fixed] : ['heavy', 'medium']);
export const armMenuKey = (id: string, kind: ArmRoutineKind) => `menu:${id}:${kind}`;
export const armMenuCandidate = (id: string): ArmMenuCandidate | undefined => ARM_MENU.find((m) => m.id === id);

export const armMenuItem = (cand: ArmMenuCandidate, kind: ArmRoutineKind): ArmRoutineItem => ({
  key: armMenuKey(cand.id, kind), exerciseId: cand.exerciseId, weekday: 0,
  sets: kind === 'static' ? 2 : 3, kind,
  ...(kind === 'heavy' ? { waveReps: [5, 4, 3] as [number, number, number] } : kind === 'medium' ? { waveReps: [8, 7, 6] as [number, number, number] } : {}),
  ...(kind === 'static' ? { seconds: 10 } : {}),
  ...(kind === 'curl' ? { repMin: cand.repMin, repMax: cand.repMax } : {}),
  rom: kind === 'heavy' || kind === 'medium' ? cand.rom![kind] : kind === 'static' ? '테이블 각도' : 'Full ROM',
  execution: kind === 'heavy' || kind === 'medium' ? [...cand.execution![kind]] : kind === 'static' ? ['Max Tension'] : ['Controlled'],
  notes: [...cand.notes, ...(kind === 'heavy' ? HEAVY : [])], ...(cand.bilateral ? { bilateral: true } : {}), ...(cand.tracked && kind === 'heavy' ? { tracked: cand.tracked } : {}),
});

export const armRoutineItem = (key: string): ArmRoutineItem | undefined => {
  const hit = ARM_ROUTINE_ITEMS.find((i) => i.key === key);
  if (hit) return hit;
  const m = /^menu:([a-z_]+):(heavy|medium|static|curl)$/.exec(key);
  const cand = m ? armMenuCandidate(m[1]) : undefined;
  return cand && m ? armMenuItem(cand, m[2] as ArmRoutineKind) : undefined;
};
