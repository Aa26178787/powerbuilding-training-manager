// 운동 유형별 강도 기록 방식과 기본 휴식시간(V1.9.2)
import type { Exercise, SetEffortMode, SetQuality } from './types';

export const EFFORT_MODE_KO: Record<SetEffortMode, string> = {
  rpe: 'RPE Mode', accessory_quality: 'Accessory Quality', technique_quality: 'Technique Quality',
};
export const QUALITY_KO: Record<SetQuality, string> = { clean: 'Clean', limit: 'Limit', breakdown: 'Breakdown', unrated: '미평가' };

/** 운동의 강도 기록 방식: 사용자 지정 > Comp·Strength·Variation은 RPE > 코어·맨몸 반복 운동은 기술 품질 > 나머지 보조는 품질 */
export const effortModeOf = (ex: Exercise | undefined): SetEffortMode => {
  if (!ex) return 'rpe';
  if (ex.effortMode) return ex.effortMode;
  if (ex.role === 'accessory') return ex.bodyweightOnly || ex.category === 'core' ? 'technique_quality' : 'accessory_quality';
  return 'rpe';
};
export const isQualityMode = (m: SetEffortMode) => m !== 'rpe';

/** 수행 품질 기록을 보여 주는 운동(Variation은 RPE와 함께, 보조는 기본) */
export const showsQuality = (ex: Exercise | undefined): boolean => !!ex && ex.role !== 'arm' && (ex.role === 'variation' || isQualityMode(effortModeOf(ex)));

/** 기록의 품질(없으면 unrated). 예전 기록을 Clean으로 보지 않는다 */
export const qualityOf = (p: { quality?: SetQuality }): SetQuality => p.quality ?? 'unrated';

const ISOLATION_CHEST = ['pec_deck', 'cable_fly_hl'];
const COMPOUND_PATTERNS = ['row', 'chest_acc', 'pullup', 'dips'];

/** 기본 휴식(초)과 권장 범위. 강제 제한이 아니라 참고값 */
export const restGuide = (ex: Exercise | undefined): { sec: number; range: string } => {
  if (!ex) return { sec: 120, range: '1.5~3분' };
  if (ex.role === 'comp') return ex.pattern === 'bench' ? { sec: 210, range: '3~4분' } : { sec: 240, range: '3~5분' };
  if (ex.role === 'variation') return { sec: 210, range: '3~4분' };
  if (ex.role === 'strength') return { sec: 180, range: '2.5~4분' };
  if (ex.role === 'arm') return { sec: 150, range: '2~3분' };
  if (ex.category === 'core' || ex.bodyweightOnly) return { sec: 120, range: '1.5~3분' };
  if (COMPOUND_PATTERNS.includes(ex.pattern) && !ISOLATION_CHEST.includes(ex.id)) return { sec: 150, range: '2~3분' };
  return { sec: 120, range: '1.5~3분' };
};
export const restOf = (ex: Exercise | undefined): number => ex?.restSec ?? restGuide(ex).sec;
