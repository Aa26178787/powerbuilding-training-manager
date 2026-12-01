// 무게 단위: 저장은 항상 kg, 화면 표시·입력·반올림 단위는 설정(kg 또는 lb)을 따른다.
export type WeightUnit = 'kg' | 'lb';
export const LB = 0.45359237; // 1lb = 0.45359237kg(정의값)

let current: WeightUnit = 'kg';
/** 화면 표시 단위(설정이 바뀌면 store가 갱신) */
export const setDisplayUnit = (u: WeightUnit) => { current = u; };
export const displayUnit = (): WeightUnit => current;

export const toUnit = (kg: number, u: WeightUnit = current): number => (u === 'lb' ? kg / LB : kg);
export const fromUnit = (v: number, u: WeightUnit = current): number => (u === 'lb' ? v * LB : v);

/** 표시용 숫자: lb는 0.1, kg는 0.01 단위(변환 오차가 보이지 않게) */
export const dispNum = (kg: number, u: WeightUnit = current): number => {
  const v = toUnit(kg, u);
  return u === 'lb' ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
};

/** 입력값(표시 단위) → kg. lb 입력은 정확한 환산값으로 저장 */
export const parseWeight = (s: string, u: WeightUnit = current): number | null => (s === '' || Number.isNaN(Number(s)) ? null : fromUnit(Number(s), u));
/** kg → 입력칸 문자열(표시 단위) */
export const weightInput = (kg: number | null | undefined, u: WeightUnit = current): string => (kg === null || kg === undefined ? '' : String(dispNum(kg, u)));

/** kg 증량 단위에 맞는 lb 단위(1, 2.5, 5, 10 중 가까운 값). 2.5kg → 5lb, 1.25kg → 2.5lb */
export const lbStepFor = (kgStep: number): number => {
  const lb = kgStep / LB;
  return [1, 2.5, 5, 10].reduce((best, c) => (Math.abs(Math.log(c / lb)) < Math.abs(Math.log(best / lb)) ? c : best), 5);
};

/** 엔진이 만든 문장 속 "123.5kg"을 표시 단위로 바꾼다 */
export const localizeKg = (text: string, u: WeightUnit = current): string =>
  u === 'kg' ? text : text.replace(/([+−-]?)(\d+(?:\.\d+)?)\s?kg/g, (_, sign: string, n: string) => `${sign}${dispNum(Number(n), u)}lb`);

/** lb 원판(한쪽에 끼우는 종류)과 기본 바 무게 */
export const DEFAULT_PLATES_LB = [45, 35, 25, 10, 5, 2.5];
export const DEFAULT_BAR_LB = 45;

/** 운동의 무게 단위: 운동별 지정이 있으면 그것, 없으면 설정 단위 */
export const unitOfEx = (ex: { unit?: WeightUnit } | undefined, settings: { unit: WeightUnit }): WeightUnit => ex?.unit ?? (settings.unit === 'lb' ? 'lb' : 'kg');
