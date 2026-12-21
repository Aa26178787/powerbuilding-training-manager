import type { Rounding } from '../engine/rounding';
// 도메인 타입 정의 — UI/저장소와 무관한 순수 데이터 구조

export type ISODate = string; // 'YYYY-MM-DD' (설정 시간대 기준 달력 날짜)
export type ISODateTime = string; // ISO 8601 타임스탬프
export type Track = 'pb' | 'arm'; // 파워빌딩 / ARM SYSTEM

export type SetType = 'top' | 'backoff' | 'straight' | 'volume' | 'arm' | 'arm_static';
export type PerformedType = SetType | 'warmup' | 'extra';
export type ProgressionModel = 'top_backoff' | 'straight_linear' | 'double_progression' | 'arm_manual';
export type ExerciseRole = 'comp' | 'strength' | 'variation' | 'accessory' | 'arm';
export type Pattern =
  | 'squat' | 'bench' | 'hinge' | 'ohp' | 'dips' | 'pullup' | 'row'
  | 'chest_acc' | 'delts' | 'quads' | 'hams' | 'core' | 'triceps' | 'biceps' | 'forearms' | 'glutes' | 'adductors' | 'calves' | 'traps' | 'erectors' | 'arm' | 'other';

/** 장비 유형. 같은 이름이라도 장비가 다르면 다른 운동으로 등록해 기록·진행을 따로 둔다 */
export type EquipmentType = 'barbell' | 'dumbbell' | 'machine' | 'plate_loaded' | 'cable' | 'smith' | 'bodyweight' | 'other';

export interface Exercise {
  id: string;
  name: string;
  role: ExerciseRole;
  pattern: Pattern;
  /** 증량 및 반올림 단위(kg) */
  increment: number;
  /** 예전 반올림 설정(무시). 지금은 roundingOverride와 설정의 종류별 정책을 쓴다 */
  rounding: Rounding;
  /** 운동별 반올림 지정. 비우면 설정의 세트 종류별 정책을 따른다 */
  roundingOverride?: 'nearest' | 'floor' | 'ceil';
  /** 사용 가능한 중량 단위(kg). 증량 단위(increment)와 별개. 비우면 increment */
  loadStep?: number;
  /** 이 운동만 다른 무게 단위로(비우면 설정 단위). 저장은 항상 kg */
  unit?: 'kg' | 'lb';
  /** lb 모드 증량·중량 단위(lb). 비우면 kg 값에 맞는 lb 단위(2.5kg → 5lb) */
  incrementLb?: number;
  loadStepLb?: number;
  /** bodyweight_plus: 체중 + 추가 중량(딥스·풀업). weight 필드는 추가 중량만 저장 */
  loadMode: 'external' | 'bodyweight_plus';
  barbell: boolean;
  /** 바벨 운동의 바 무게(kg). 비우면 설정의 바 무게 */
  barWeight?: number;
  /** Variation 시작 중량 산출 기준(Comp 종목과 기본 계수) */
  variationOf?: { compExerciseId: string; kBase: number };
  /** 같은 동작의 다른 처방(예: 딥스 Volume ← 딥스 Strength). 자기 기록이 없을 때만 임시 추정에 쓴다 */
  relatedOf?: { exerciseId: string; kBase: number };
  /** 덤벨 한 손 중량, 머신 스택 표시값, 그 외 총중량 */
  loadUnit?: 'total' | 'per_hand' | 'machine';
  /** 외부 중량 없이 반복수로 진행(Hanging Leg Raise) */
  bodyweightOnly?: boolean;
  /** 근육군별 세트 가중치(주동근 1.0, 보조근 0.5 근사). 없으면 기본표 사용 */
  muscles?: Record<string, number>;
  /** 주동근·보조근(가중치 1.0 / 0.5). 있으면 muscles보다 우선 */
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
  /** 라이브러리 분류(Category). 운동이 들어갈 수 있는 슬롯은 slotIds */
  category?: string;
  slotIds?: string[];
  /** 운동 패턴 집계용 키(슬롯이 없는 고정 운동: squat, bench_press, deadlift 등) */
  movement?: string;
  equipment?: EquipmentType;
  /** 권장 반복수 범위(선택) */
  repRange?: [number, number];
  /** 한쪽씩 하는 운동 */
  unilateral?: boolean;
  /** V1.9 고정 운동(슬롯 교체 대상이 아님) */
  fixed?: boolean;
  /** 정지 변형의 정지 위치·시간(Paused Conventional 등). 사용자가 바꿀 수 있다 */
  pause?: { position: string; seconds: number };
  /** 사용자가 만든 운동 */
  custom?: boolean;
  archived?: boolean;
  /** 강도 기록·진행 방식(비우면 역할로 정함: Comp·Strength·Variation은 RPE, 보조는 품질, 코어는 기술 품질) */
  effortMode?: SetEffortMode;
  /** 기본 휴식시간(초). 비우면 운동 유형별 기본값 */
  restSec?: number;
}

/** 세트 수행 품질. unrated는 평가하지 않은 기록(정상 완료로 보지 않음) */
export type SetQuality = 'clean' | 'limit' | 'breakdown' | 'unrated';
/** rpe: RPE 필수(진행 판정에 사용) / accessory_quality: 반복·품질 중심, RPE 선택 / technique_quality: 자세 유지 중심 */
export type SetEffortMode = 'rpe' | 'accessory_quality' | 'technique_quality';

/** 프로그램 템플릿의 세트 묶음. 표기: count 세트 × reps(또는 repMin~repMax)회 */
export interface SetGroupSpec {
  type: SetType;
  count: number;
  reps?: number;
  repMin?: number;
  repMax?: number;
  seconds?: number;
  targetRpe?: number;
  targetRpeMin?: number;
  targetRpeMax?: number;
  rpeCap: number;
}

export interface PrescriptionTemplate {
  id: string;
  /** 슬롯 처방이면 기본 선택 운동. 실제 운동은 슬롯 배정(settings.slotAssignments)을 따른다 */
  exerciseId: string;
  /** 근비대 보조 슬롯(Upper Chest 등). 없으면 고정 운동 */
  slotId?: string;
  model: ProgressionModel;
  groups: SetGroupSpec[];
  required: boolean;
  /** Double Progression 증량 판정 기준 */
  dpCriterion?: 'all_sets' | 'last_set';
  note?: string;
  /** 기술 연습(진행 판정·계수 학습·다음 중량에 반영하지 않음) */
  practice?: boolean;
  /** 체감 4단계 진행(Top 체감으로 다음 주 Top과 오늘 백오프를 정함) */
  scheme?: 'band';
  /** Myo-reps: 첫 세트가 활성 세트, 나머지는 같은 중량 미니 세트(20초 휴식) */
  myo?: boolean;
}

export interface ProgramDayTemplate {
  /** 1=월 … 7=일 */
  weekday: number;
  label: string;
  items: PrescriptionTemplate[];
}

export interface ProgramVersion {
  id: string;
  name: string;
  version: number;
  createdAt: ISODateTime;
  /** 이 주(월요일)부터 적용 */
  effectiveFrom: ISODate;
  days: ProgramDayTemplate[];
  changeNote?: string;
}

export type WorkoutClose = 'completed' | 'partial' | 'missed' | 'excused' | 'cancelled';

/** 원본 세션(계획 단위). 날짜가 옮겨져도 originalDate는 불변 */
export interface Workout {
  id: string;
  track: Track;
  label: string;
  originalDate: ISODate;
  versionId?: string;
  arm?: { block: string; week: number; day: number; dayIndex: number };
  /** 새 팔씨름 루틴 세션: 3주 파동 주차와 몇 번째 파동인지 */
  armRoutine?: { wave: 1 | 2 | 3; cycle: number };
  /** 순서제 세션(A 스쿼트 · B 벤치 · C 스모)과 그날 컨디션 */
  fun?: { kind: 'A' | 'B' | 'C'; cond: 'good' | 'norm' | 'tired' | 'test' };
  closedAs: WorkoutClose | null;
  closedAt?: ISODateTime;
  rev: number;
}

export interface ArmInstanceInfo {
  prescriptionId: string;
  sourcePage: number;
  sourceText: string;
  rom: string | null;
  execution: string[];
  notes: string[];
  loadNote: string | null;
  percent1rm: number | null;
  rpe: number | null;
  rpeRange: [number, number] | null;
  sourceMissing: string[];
  /** 원본 누락값을 사용자가 직접 채웠는지 */
  userFilled?: boolean;
  /** 새 팔씨름 루틴 처방(ARM SYSTEM 원본이 아님) */
  routine?: { key: string; kind: 'heavy' | 'medium' | 'static' | 'curl'; wave: 1 | 2 | 3; cycle: number; tracked?: string };
  /** 양손을 한 번에 하는 종목(좌우 따로 기록하지 않음) */
  bilateral?: boolean;
}

/** 한 세션 안의 한 운동 처방(스냅샷). 이동해도 id 불변 */
export interface PrescriptionInstance {
  id: string;
  workoutId: string;
  track: Track;
  exerciseId: string;
  exerciseName: string;
  /** 슬롯 처방이면 슬롯 id. 운동을 바꿔도 슬롯과 처방(세트·반복·RPE)은 그대로 */
  slotId?: string;
  /** 만든 프로그램 항목 id(항목별 운동 배정에 쓴다) */
  itemId?: string;
  /** 디로드 주 처방(진행 판정·계수 학습에서 제외, 추천 중량 감소) */
  deload?: boolean;
  order: number;
  model: ProgressionModel;
  groups: SetGroupSpec[];
  required: boolean;
  dpCriterion?: 'all_sets' | 'last_set';
  /** 기술 연습 처방 */
  practice?: boolean;
  scheme?: 'band';
  myo?: boolean;
  /** 순서제 세션 항목: main=시합 동작(싱글+백오프), slot=메뉴 칸 */
  fun?: { kind: 'A' | 'B' | 'C'; role: 'main' | 'menu'; slot?: string };
  /** 다른 부위·패턴 슬롯으로 바꾼 경우 원래 프로그램 슬롯 */
  fromSlotId?: string;
  /** 이 세션에서 이 운동을 어떻게 했는지 사용자 메모 */
  note?: string;
  noteAt?: ISODateTime;
  originalDate: ISODate;
  arm?: ArmInstanceInfo;
  rev: number;
}

export type PlannedStatus =
  | 'planned' | 'done' | 'skipped' | 'skipped_by_autoregulation' | 'excused' | 'removed';

export interface PlannedSet {
  id: string;
  instanceId: string;
  workoutId: string;
  track: Track;
  exerciseId: string;
  index: number;
  type: SetType;
  reps?: number;
  repMin?: number;
  repMax?: number;
  seconds?: number;
  targetRpe?: number;
  targetRpeMax?: number;
  rpeCap: number;
  originalDate: ISODate;
  /** 현재 수행 예정일(이동·병합 시 변경) */
  plannedDate: ISODate;
  status: PlannedStatus;
  /** 기간 시작 스냅샷에 있던 세트인지(false = 이후 승인된 추가 세트) */
  inOriginalPlan: boolean;
  statusReason?: string;
  rev: number;
}

export type IssueFlag =
  | 'equipment_failure' | 'grip_slip' | 'j_cup_collision' | 'unusual_shoes'
  | 'range_of_motion_changed' | 'technique_breakdown' | 'pain'
  | 'exceptional_fatigue' | 'merged_session' | 'other';

export type Side = 'L' | 'R' | 'both';

export interface PerformedSet {
  id: string;
  plannedSetId: string | null;
  instanceId: string | null;
  sessionId: string;
  exerciseId: string;
  type: PerformedType;
  /** external: 바벨·기구 중량 / bodyweight_plus: 추가 중량(kg). 미기록 가능 */
  weight: number | null;
  bodyweight?: number;
  reps?: number;
  seconds?: number;
  rpe?: number;
  side: Side | null;
  flags: IssueFlag[];
  note?: string;
  performedAt: ISODateTime;
  /** 귀속 훈련일(세션 시작일 또는 사용자가 선택한 계획일) */
  sessionDate: ISODate;
  recommendationId?: string;
  /** 밴드·어시스트 머신 보조. 외부 추가 중량과 같은 값으로 취급하지 않는다(e1RM·진행 판정 제외) */
  assist?: 'band' | 'machine';
  /** 수행 품질(없으면 unrated: 예전 기록·미평가) */
  quality?: SetQuality;
  /** 기록 당시 운동의 강도 기록 방식 */
  effortMode?: SetEffortMode;
  /** 남은 반복(선택) */
  rir?: number;
  /** 실제 휴식시간(초): 직전 세트 기록부터 '세트 시작'을 누른 때까지. 모르면 비움(추정하지 않음) */
  restSeconds?: number | null;
  deleted?: boolean;
  rev: number;
}

export interface Session {
  id: string;
  date: ISODate;
  startedAt: ISODateTime;
  endedAt?: ISODateTime;
  bodyweight?: number;
  status: 'in_progress' | 'ended';
  rev: number;
}

export interface Recommendation {
  id: string;
  kind: 'top_start' | 'backoff' | 'next_set' | 'variation_start' | 'progression' | 'related_start' | 'calibration' | 'arm_percent' | 'bodyweight_only';
  /** 산출 방법과 신뢰도(참고 기록 있음 / 추정치 / 기록 없음) */
  method?: string;
  confidence?: 'record' | 'estimate' | 'none';
  /** 추천과 다른 중량으로 수행했을 때 사용자가 고른 사유(선택) */
  editReason?: string;
  exerciseId: string;
  instanceId?: string;
  plannedSetId?: string;
  algorithmVersion: string;
  inputs: Record<string, unknown>;
  rawLoad: number | null;
  roundedLoad: number | null;
  acceptedLoad?: number | null;
  message: string;
  createdAt: ISODateTime;
}

export type ProgressionAction = 'increase' | 'hold' | 'hold_or_reduce' | 'review' | 'not_counted';

export interface ProgressionDecisionFastTrack {
  applied: boolean;
  /** 보정에 쓴 Top Set 기록. 같은 기록으로 두 번 보정하지 않는다 */
  sourceId: string;
  base: number;
  rtsLoad: number | null;
  cap: number | null;
  raw: number;
  rounded: number;
  rounding: string;
  step: number;
}

export interface ProgressionDecision {
  fastTrack?: ProgressionDecisionFastTrack;
  action: ProgressionAction;
  nextLoad: number | null;
  failStreak: number;
  reason: string;
  /** 2회 연속 미달 시 제시하는 감량 후보(사용자 승인 필요) */
  reduceOptions?: { pct: number; load: number }[];
  decidedAt: ISODateTime;
  instanceId: string;
  /** 이 판정 직전의 연속 미달 횟수(재판정 시 이중 가산 방지) */
  prevFailStreak?: number;
  /** Comp SBD: Backoff 과부하(Top 판정과 별개). streak 2 이상이면 증량/유지 선택지 */
  backoffOverload?: { overload: boolean; reasons: string[]; streak: number; holdLoad: number | null; excluded?: string; chosen?: 'increase' | 'hold' };
  /** 품질·RPE 참고 메모(보조 운동 판정) */
  notes?: string[];
}

export interface FirstSessionSummary {
  date: ISODate;
  recommendedLoad: number | null;
  method: string;
  confidence: 'record' | 'estimate' | 'none';
  baseExerciseId?: string;
  kBase?: number;
  kIndividual?: number;
  actualLoad: number | null;
  modified: boolean;
  sets: { weight: number | null; reps?: number; seconds?: number; rpe?: number }[];
  nextLoad: number | null;
  action: ProgressionAction | null;
}

export interface ExerciseState {
  exerciseId: string;
  /** 다음 세션 추천 작업 중량(Top/Straight/DP 공통) */
  nextLoad: number | null;
  failStreak: number;
  /** 개인 보정계수(P0에서는 1.000 고정, 학습은 P1) */
  k: number;
  /** 첫 실행 시 입력한 기준 기록 */
  seed?: { weight: number; reps: number; rpe: number; bodyweight?: number };
  /** 머신·케이블 장비 정보(같은 이름이라도 기구가 다르면 중량이 다르다) */
  equipment?: { id?: string; unit?: 'kg' | 'lb'; pinStep?: number; note?: string };
  /** 첫 세션 요약: 최초 추천과 실제 수행, 진행 시작 상태 */
  firstSession?: FirstSessionSummary;
  lastDecision?: ProgressionDecision;
  updatedAt: ISODateTime;
}

export type ChangeType =
  | 'move' | 'swap' | 'merge' | 'split' | 'defer' | 'excuse' | 'skip'
  | 'remove_duplicate' | 'reduce_sets' | 'add_sets' | 'arm_assign' | 'reorder';

export type ChangeReason =
  | 'gym_closed' | 'unavoidable_personal' | 'travel' | 'health_issue' | 'user_choice' | 'other';

export interface ScheduleWarning {
  code: string;
  severity: 'info' | 'warn' | 'approval';
  message: string;
  date?: ISODate;
}

export interface SetPatch {
  id: string;
  before: Partial<Pick<PlannedSet, 'plannedDate' | 'status' | 'statusReason'>>;
  after: Partial<Pick<PlannedSet, 'plannedDate' | 'status' | 'statusReason'>>;
}

export interface ScheduleChange {
  id: string;
  type: ChangeType;
  reason: ChangeReason;
  note?: string;
  createdAt: ISODateTime;
  approvedAt: ISODateTime;
  setPatches: SetPatch[];
  /** 이 변경으로 새로 만든 세트(추가 세트). 취소 시 removed 처리 */
  createdSetIds: string[];
  orderPatches: { instanceId: string; before: number; after: number }[];
  warnings: ScheduleWarning[];
  summary: string;
  undoneAt?: ISODateTime;
}

/** 개인화 계수 관측 기록. k 자체는 저장하지 않고 이 기록들을 시간순으로 다시 계산해 얻는다 */
export interface CoefficientRecord {
  id: string;
  exerciseId: string;
  kind: 'observation' | 'manual' | 'reset';
  at: ISODateTime;
  sessionDate?: ISODate;
  instanceId?: string;
  /** 기준 e1RM(Top Set 보수적 e1RM, 또는 Comp e1RM × k_base) */
  refE1rm?: number;
  /** 관측 세트(첫 Backoff 또는 Variation 대표 세트). 추가 중량 운동은 체중 포함 부하 */
  obsLoad?: number;
  obsReps?: number;
  obsRpe?: number;
  rpeCap?: number;
  /** 자동 판정: 비정상 조건이면 false(학습 제외 후보) */
  autoValid?: boolean;
  excludedReason?: string;
  /** 사용자가 직접 포함/제외를 지정 */
  override?: 'include' | 'exclude' | null;
  /** kind=manual일 때 사용자가 지정한 계수 */
  manualK?: number;
  /** 관측 당시 첫 Backoff 목표 RPE와 적용 정책 버전(정책이 바뀐 관측을 구분) */
  targetRpe?: number;
  policyVersion?: string | null;
}

export interface ArmPrescription {
  id: string;
  block: string;
  week: number;
  day: number;
  order: number;
  source_page: number;
  prescription_source: string;
  exercise: string;
  exercise_key: string;
  load_note: string | null;
  rom: string | null;
  execution: string[];
  notes: string[];
  is_static: boolean;
  sets: number | null;
  reps: number | null;
  duration_seconds: number | null;
  percent_1rm: number | null;
  rpe: number | null;
  rpe_range: [number, number] | null;
  source_missing: string[];
  filtered_from_integrated_program: boolean;
  verification_status: string;
}

export interface ArmVideoCategory { id: string; title: string; source_page: number }

export interface ArmData {
  schemaVersion: string;
  importedAt: ISODateTime;
  blockOrder: string[];
  guidelines: Record<string, unknown>;
  videoLibrary: ArmVideoCategory[];
  exercises: ArmPrescription[];
}

/** 사용자가 원본 페이지를 보고 교정한 값. OCR 원문은 덮어쓰지 않는다 */
export interface ArmOverride {
  id: string;
  sets?: number | null;
  reps?: number | null;
  duration_seconds?: number | null;
  rpe?: number | null;
  verifiedBy: string;
  verifiedAt: ISODateTime;
  sourcePage: number;
  note?: string;
}

export interface ArmVideoLink { id: string; url: string; updatedAt: ISODateTime }

export interface AuditEvent {
  id: string;
  at: ISODateTime;
  entity: string;
  entityId: string;
  op: 'create' | 'update' | 'delete' | 'restore';
  prev?: unknown;
  next?: unknown;
}

export interface Settings {
  timezone: string;
  /** 표시·입력·반올림 단위. 저장은 항상 kg */
  unit: 'kg' | 'lb';
  /** lb 모드의 바 무게(lb), 원판 종류(lb), 보유 수량 */
  barWeightLb?: number;
  platesLb?: number[];
  plateStockLb?: { kg: number; pairs: number | null }[];
  bodyweight: number | null;
  barWeight: number;
  /** 보유 원판(kg, 한쪽에 끼울 수 있는 종류) */
  plates: number[];
  /** 세트 종류별 반올림 정책(Top·Backoff·최초·Fast-track·감량·세트 중 증량) */
  roundingPolicy?: Partial<Record<'top' | 'backoff' | 'start' | 'fast_track' | 'reduce' | 'next_set', 'nearest' | 'floor' | 'ceil'>>;
  /** Fast-track 상한: 지난 작업 중량 대비 최대 증량 비율 */
  fastTrackMaxPct?: number;
  /** ARM 운동별 기준 1RM(kg). PDF %1RM 처방을 계산할 때만 쓴다 */
  armOneRm?: Record<string, number>;
  /** 대회 날짜. 홈에 남은 날을 보여 준다 */
  meetDate?: ISODate | null;
  /** 종류별 보유 쌍 수. 없으면 plates의 종류를 제한 없이 쓴다 */
  plateStock?: { kg: number; pairs: number | null }[];
  /** 프로그램 시작 주(월요일). 이 주부터 주간 계획을 생성 */
  programStart: ISODate | null;
  onboardingDone: boolean;
  armMode: 3 | 2;
  armWeekdays3: number[];
  armWeekdays2: number[];
  armSideMode: 'separate' | 'both';
  /** 다음에 배정할 ARM Day의 순번(0부터, 전체 108일 기준) */
  armCursor: number;
  /** 체감 4단계 새 루틴 시작일(정기 디로드 계산 기준) */
  bandStart?: ISODate;
  /** 순서제 루틴: 시작일부터 요일 없이 A→B→C 순서로 돈다. 주간 챌린지 기록과 테스트 싱글을 쓴 주 */
  fun?: { start: ISODate; active: boolean; version: string; testWeeks?: ISODate[]; challenges?: Record<string, { id: string; result?: number; at?: ISODateTime }> };
  /** 새 팔씨름 루틴(ARM SYSTEM 대체): 시작일부터 월~금 자동 생성 */
  armRoutine?: { start: ISODate; active: boolean; version: string };
  lastBackupAt: ISODateTime | null;
  backupReminderDays: number;
  theme: 'dark' | 'light' | 'system';
  /** 세션 진행 중 화면 꺼짐 방지(지원 브라우저만) */
  keepAwake: boolean;
  /** 세트 완료 시 진동 피드백(지원 기기만) */
  haptics: boolean;
  /** 세트 완료 후 휴식 타이머 표시 */
  restTimer: boolean;
  /** 저장된 계수 관측이 계산된 e1RM 공식 버전(바뀌면 관측을 다시 계산) */
  formulaVersion?: string;
  /** 개인화 계수 자동 학습(끄면 관측만 기록하고 k는 그대로) */
  emaEnabled: boolean;
  /** Backoff 세트 간 예상 RPE 상승폭(다음 세트 상한 초과 예측용, 조정 가능) */
  rpeDriftPerSet: number;
  /** P1 EMA 설정(초기 설계값) */
  ema: { lambdaStrength: number; lambdaVariation: number; clampPct: number };
  /** 슬롯별 현재 선택 운동(그 슬롯 항목이 모두 같은 운동일 때만 적용) */
  slotAssignments?: Record<string, ExerciseAssignment>;
  /** 프로그램 항목별 선택 운동(항목 id 기준). 같은 슬롯을 여러 항목·종목으로 나눌 때 쓴다 */
  itemAssignments?: Record<string, ExerciseAssignment & { itemId: string }>;
  /** 사용자가 만든 슬롯 */
  customSlots?: TrainingSlot[];
  /** 즐겨찾기 운동 id */
  favorites?: string[];
  /** 한 번만 실행하는 데이터 변환 기록 */
  migrations?: string[];
  /** 디로드: 지금 적용 중인 기간(되돌리기용 원본 포함), 지난 기간, 넘긴 제안 */
  deload?: DeloadSettings;
  /** Comp SBD Backoff 강도 정책(켜고 끌 수 있음). 없으면 기본값 */
  backoffPolicy?: BackoffPolicySettings;
  /** 훈련 적응도 자기평가(계산계수에 곱하지 않음, 기록과 비교용) */
  trainingProfile?: TrainingProfile;
  /** 프로그램 업데이트 승인 기록(V1.9.2 등) */
  programUpdates?: Record<string, { status: 'applied' | 'dismissed'; at: ISODateTime; versionId?: string; changes?: string[] }>;
}

export type ToleranceLevel = 'low' | 'medium' | 'high' | 'unknown';
export interface TrainingProfile { volume: ToleranceLevel; intensity: ToleranceLevel; technical: ToleranceLevel }
export interface BackoffPolicySettings {
  enabled: boolean;
  /** 첫 Backoff 계산용 목표 RPE(화면은 6~6.5) */
  targetRpe: number;
  /** 운동별 Top Set 대비 Backoff 시작 중량 상한 */
  ratioCap: Record<string, number>;
  /** Model B(Joey식) 비교 비율. null = 미설정 */
  joeyRatio: Record<string, number | null>;
  fatigue: { lastRpeMax: number; driftWarn: number; streak: number };
}

export interface DeloadPeriod { from: ISODate; to: ISODate; appliedAt: ISODateTime; reason: string }
export interface DeloadSettings {
  active?: DeloadPeriod & { before: { plannedSets: PlannedSet[]; instances: PrescriptionInstance[] } };
  history?: DeloadPeriod[];
  /** 넘긴 제안의 서명(같은 근거로 다시 띄우지 않음) */
  dismissedSig?: string;
}

/** 근육군 묶음(Chest, Back, Delts …) */
export interface ExerciseCategory { id: string; name: string; order: number }
/** 운동 슬롯: 훈련 목적(부위·패턴). 처방은 프로그램 항목(SlotPrescription)이 가진다 */
export interface TrainingSlot { id: string; name: string; categoryId: string; group?: string; description: string; custom?: boolean }
/** 슬롯 처방 = 슬롯이 지정된 프로그램 항목 */
export type SlotPrescription = PrescriptionTemplate & { slotId: string };
/** 슬롯에 지금 배정된 실제 운동 */
export interface ExerciseAssignment { slotId: string; exerciseId: string; since: ISODateTime }
/** 운동별 진행 상태(작업 중량·연속 실패·계수). 운동 id마다 독립 */
export type ExerciseProgression = ExerciseState;
/** 운동별 근육 가중치(주동근 1.0, 보조근 0.5) */
export interface ExerciseMuscleWeight { exerciseId: string; muscle: string; weight: number; role: 'primary' | 'secondary' }
/** 운동의 장비 조건 */
export interface Equipment { type: EquipmentType; loadStep?: number; loadUnit?: 'total' | 'per_hand' | 'machine'; detail?: ExerciseState['equipment'] }

export interface Db {
  settings: Settings;
  exercises: Record<string, Exercise>;
  versions: Record<string, ProgramVersion>;
  workouts: Record<string, Workout>;
  instances: Record<string, PrescriptionInstance>;
  plannedSets: Record<string, PlannedSet>;
  performed: Record<string, PerformedSet>;
  sessions: Record<string, Session>;
  recs: Record<string, Recommendation>;
  changes: Record<string, ScheduleChange>;
  exStates: Record<string, ExerciseState>;
  coeffs: Record<string, CoefficientRecord>;
  armOverrides: Record<string, ArmOverride>;
  armLinks: Record<string, ArmVideoLink>;
  audit: Record<string, AuditEvent>;
  arm: ArmData | null;
}

export type CollectionName = Exclude<keyof Db, 'settings' | 'arm'>;

/** 유스케이스가 반환하는 변경 묶음. 저장소가 한 트랜잭션으로 반영한다 */
export interface Patch {
  put?: { [K in CollectionName]?: Db[K][string][] };
  del?: { [K in CollectionName]?: string[] };
  settings?: Partial<Settings>;
  arm?: ArmData | null;
}
