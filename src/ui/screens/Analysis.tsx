// 분석: 근육군별 가중 세트, 운동별 추세, 주간 달성률 추이, 피로 신호
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { Exercise, ISODate } from '../../domain/types';
import { DEFAULT_EXERCISES, MUSCLES, musclesOf } from '../../domain/defaults';
import { addDays, addMonths, fmtDateKo, monthEnd, monthStart, weekStart } from '../../engine/dates';
import { calculateAchievement } from '../../engine/achievement';
import { movementVolume, slotAchievement } from '../../application/slots';
import { dispNum, localizeKg, unitOfEx } from '../../domain/units';
import { movementName, slotById } from '../../domain/slots';
import { exerciseTrend, fatigueReport, muscleVolume, weeklyAchievementTrend } from '../../application/analysis';
import { run, toast, todayStr, useApp } from '../store';
import { Btn, Chip, cx, Empty, Row, SectionTitle, Sheet, U } from '../components';
import { LineChart, StackedBars } from '../charts';
import { armRoutineTrends } from '../../application/armRoutine';
import { BACKOFF_LIFTS, backoffSummary, profileEvidence } from '../../application/backoffAnalysis';
import type { ModelMetrics } from '../../engine/backoffPolicy';
import { accessorySummary } from '../../application/accessoryAnalysis';
import { QUALITY_KO } from '../../domain/effort';
import type { SetQuality } from '../../domain/types';

const MUSCLE_KO = Object.fromEntries(MUSCLES);
const md = (d: ISODate) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

const WeightEditor = ({ ex, onClose }: { ex: Exercise; onClose: () => void }) => {
  const [w, setW] = useState<Record<string, number>>(musclesOf(ex));
  return (
    <Sheet title={`${ex.name} 근육군 가중치`} onClose={onClose} footer={
      <div className="flex gap-2">
        <Btn onClick={async () => {
          const { muscles: _a, primaryMuscles: _b, secondaryMuscles: _c, ...rest } = ex; void _a; void _b; void _c;
          const d = DEFAULT_EXERCISES.find((x) => x.id === ex.id);
          const r = await run(() => ({ put: { exercises: [{ ...rest, ...(d?.primaryMuscles ? { primaryMuscles: d.primaryMuscles, secondaryMuscles: d.secondaryMuscles } : {}) } as Exercise] } }));
          if (r.ok) onClose();
        }}>기본값으로</Btn>
        <Btn kind="primary" className="flex-1" onClick={async () => {
          const m = Object.fromEntries(Object.entries(w).filter(([, v]) => v > 0));
          const r = await run(() => ({ put: { exercises: [{ ...ex, muscles: m, primaryMuscles: Object.keys(m).filter((k) => m[k] >= 1), secondaryMuscles: Object.keys(m).filter((k) => m[k] < 1) }] } }));
          if (r.ok) { toast('가중치를 저장했습니다'); onClose(); }
        }}>저장</Btn>
      </div>}>
      <p className="mb-2 text-[13px] text-dust">주동근 1.0, 주요 보조근 0.5가 기본입니다. 근사치이므로 본인 기준에 맞게 바꿀 수 있습니다.</p>
      <ul className="divide-y divide-rail">
        {MUSCLES.map(([id, name]) => (
          <li key={id} className="flex min-h-[48px] items-center justify-between gap-2 text-sm">
            <span>{name}</span>
            <span className="flex gap-1" role="radiogroup" aria-label={name}>
              {[0, 0.5, 1].map((v) => <button key={v} type="button" role="radio" aria-checked={(w[id] ?? 0) === v} onClick={() => setW({ ...w, [id]: v })} className={`num h-10 w-12 rounded-lg border text-sm ${(w[id] ?? 0) === v ? 'border-p15 bg-p15/15 font-bold' : 'border-rail text-dust'}`}>{v}</button>)}
            </span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
};

export const AnalysisScreen = () => {
  const { db } = useApp();
  const today = todayStr();
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState<ISODate>(today);
  const [exId, setExId] = useState('comp_squat');
  const [editEx, setEditEx] = useState<Exercise | null>(null);
  if (!db) return null;
  const period = mode === 'week' ? { start: weekStart(anchor), end: addDays(weekStart(anchor), 6) } : { start: monthStart(anchor), end: monthEnd(anchor) };
  const vol = muscleVolume(db, period);
  const mv = movementVolume(db, period);
  const slotRows = slotAchievement(db, period).sort((a, b) => (slotById(db, a.slotId)?.name ?? '').localeCompare(slotById(db, b.slotId)?.name ?? ''));
  const trend = exerciseTrend(db, exId);
  const weekly = weeklyAchievementTrend(db, today, 10);
  const fatigue = fatigueReport(db);
  const pbEx = Object.values(db.exercises).filter((e) => e.role !== 'arm');
  const ex = db.exercises[exId];
  const eu = unitOfEx(ex, db.settings);
  // SBD 중심 지표: Comp·Strength 목표 세트만
  const core = new Set(pbEx.filter((e) => e.role === 'comp' || e.role === 'strength').map((e) => e.id));
  const sbd = calculateAchievement({ plannedSets: Object.values(db.plannedSets).filter((s) => core.has(s.exerciseId)), performedDates: [], extraSetCount: 0, period, today, track: 'pb' });
  const label = mode === 'week' ? `${fmtDateKo(period.start)} ~ ${fmtDateKo(period.end)}` : `${period.start.slice(0, 4)}년 ${Number(period.start.slice(5, 7))}월`;
  const shift = (n: number) => setAnchor(mode === 'week' ? addDays(anchor, 7 * n) : addMonths(anchor, n));

  return (
    <div>
      <header><h1 className="text-lg font-extrabold">분석</h1></header>

      {fatigue.length > 0 && (
        <>
          <SectionTitle>기록 기반 피로 신호</SectionTitle>
          <ul className="space-y-1.5">{fatigue.map((f, i) => <li key={i} className="rounded-xl border border-p15/60 p-3 text-sm">{f.message}</li>)}</ul>
          <p className="mt-1 text-[13px] text-dust">최근 3회 기록에서 찾은 검토 신호입니다. 진단이 아니며 자동으로 중량을 바꾸지 않습니다.</p>
        </>
      )}

      <SectionTitle right={
        <div className="flex items-center">
          <Btn kind="quiet" onClick={() => shift(-1)} aria-label="이전 기간"><ChevronLeft size={20} /></Btn>
          <span className="flex items-center gap-2"><span className="num text-[13px] whitespace-nowrap">{label}</span><Chip onClick={() => { setAnchor(today); setMode(mode === 'week' ? 'month' : 'week'); }}>{mode === 'week' ? '월간' : '주간'}</Chip></span>
          <Btn kind="quiet" onClick={() => shift(1)} aria-label="다음 기간"><ChevronRight size={20} /></Btn>
        </div>}>Muscle Group</SectionTitle>
      <div className="rounded-xl bg-steel p-3">
        {vol.length === 0 ? <p className="text-sm text-dust">이 기간에 완료한 세트가 없습니다.</p>
          : <StackedBars names={['직접(주동근)', '간접(보조근 가중)']} rows={vol.map((v) => ({ label: MUSCLE_KO[v.muscle] ?? v.muscle, a: v.direct, b: v.indirect }))} />}
        <p className="mt-3 text-[13px] text-dust">근육군별 가중 유효 세트. 실제로 완료한 세트만 셉니다(계획 외 세트 포함, ARM 제외). 주동근 1.0, 보조근 0.5는 추정 관리 지표입니다.</p>
        <Row label="SBD·Strength 계획 세트">{sbd.original.total ? `${sbd.original.done}/${sbd.original.total}세트 (${sbd.original.pct}%)` : '계획 없음'}</Row>
      </div>

      <SectionTitle>Movement Pattern</SectionTitle>
      <div className="rounded-xl bg-steel p-3">
        {mv.length === 0 ? <p className="text-sm text-dust">이 기간에 완료한 세트가 없습니다.</p> : (
          <ul className="space-y-1.5">
            {mv.map((r) => (
              <li key={r.movement} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-[13px]">
                <span className="truncate">{movementName(db, r.movement)}</span>
                <span className="h-2 rounded-full bg-rail"><span className="block h-2 rounded-full bg-chalk/80" style={{ width: `${(r.sets / Math.max(...mv.map((x) => x.sets))) * 100}%` }} /></span>
                <span className="num-d w-8 text-right text-[15px]">{r.sets}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[13px] text-dust">운동 패턴별 실제 작업 세트 수(가중치 없음). 근육군 유효 세트와 다른 지표라 합치지 않습니다.</p>
      </div>

      {slotRows.length > 0 && (<>
        <SectionTitle>슬롯 달성</SectionTitle>
        <ul className="divide-y divide-rail rounded-xl bg-steel px-3">
          {slotRows.map((r) => (
            <li key={r.slotId} className="flex min-h-11 items-center justify-between gap-2 text-sm">
              <span className="min-w-0"><span className="block truncate">{slotById(db, r.slotId)?.name ?? r.slotId}</span><span className="block truncate text-[13px] text-dust">{r.exercises.map((id) => db.exercises[id]?.name ?? id).join(', ')}</span></span>
              <span className="num-d shrink-0 text-[15px]">{r.done}/{r.planned}</span>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-[13px] text-dust">운동을 바꿔도 슬롯 처방 기준으로 이어서 셉니다.</p>
      </>)}

      <SectionTitle>운동별 추세</SectionTitle>
      <select className="field" value={exId} onChange={(e) => setExId(e.target.value)} aria-label="운동 선택">
        {pbEx.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        {Object.values(db.exercises).filter((e) => e.role === 'arm').map((e) => <option key={e.id} value={e.id}>{e.name} (ARM)</option>)}
      </select>
      <div className="mt-2 rounded-xl bg-steel p-3">
        {trend.load.length === 0 ? <p className="text-sm text-dust">이 운동의 기록이 아직 없습니다.</p> : (
          <>
            {trend.hasE1rm && (
              <>
                <div className="text-sm font-bold">추정 1RM{ex?.loadMode === 'bodyweight_plus' ? ' (체중 포함 부하)' : ''}</div>
                <p className="mb-1 text-[13px] text-dust">세션의 대표 세트 기준. Top Set은 보수적 공식, 그 외는 반복·RPE 역산.</p>
                <LineChart title="추정 1RM 추세" unit={U(eu)} labels={trend.e1rm.map((p) => md(p.date))} hollow={trend.e1rm.map((p) => p.flagged)} series={[{ name: '추정 1RM', color: 'c1', values: trend.e1rm.map((p) => dispNum(p.value, eu)) }]} />
              </>
            )}
            <div className="mt-3 text-sm font-bold">대표 세트 중량{ex?.loadMode === 'bodyweight_plus' ? ' (추가 중량)' : ''}</div>
            <LineChart title="대표 세트 중량 추세" unit={U(eu)} labels={trend.load.map((p) => md(p.date))} hollow={trend.load.map((p) => p.flagged)} series={[{ name: '중량', color: 'c2', values: trend.load.map((p) => dispNum(p.value, eu)) }]} />
            <p className="text-[13px] text-dust">최근: {localizeKg(trend.load[trend.load.length - 1].label, eu)}</p>
          </>
        )}
        {ex && ex.role !== 'arm' && <Btn className="mt-3 w-full" onClick={() => setEditEx(ex)}>이 운동의 근육군 가중치 편집</Btn>}
      </div>

      <BackoffAnalysis />
      <AccessoryAnalysis />
      <ArmRoutineAnalysis />

      <SectionTitle>주간 달성률 추이</SectionTitle>
      <div className="rounded-xl bg-steel p-3">
        {weekly.length === 0 ? <Empty>계획이 있는 주가 아직 없습니다.</Empty> : (
          <LineChart title="주간 달성률 추이" unit="%" labels={weekly.map((w) => md(w.week))} series={[
            { name: '원본 계획', color: 'c1', values: weekly.map((w) => w.original) },
            { name: '조정 계획', color: 'c2', values: weekly.map((w) => w.adjusted) },
          ]} />
        )}
      </div>
      {editEx && <WeightEditor ex={editEx} onClose={() => setEditEx(null)} />}
    </div>
  );
};

const LIFT_KO: Record<string, string> = { comp_squat: 'Squat', comp_bench: 'Bench', conv_dl: 'Conventional', comp_sumo: 'Sumo' };
const LEVEL_KO: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', unknown: 'Unknown' };
const n2 = (v: number | null) => (v === null ? '—' : (Math.round(v * 100) / 100).toString());
const pctTxt = (v: number | null, n: number) => (v === null ? '—' : `${Math.round(v * 100)}% (${n})`);
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Comp SBD Backoff: 첫·마지막 RPE, Drift, 모델 A/B 예측 오차, Backoff/Top 비율, 세트별 기록, 훈련 적응도 */
const BackoffAnalysis = () => {
  const { db } = useApp();
  const [lift, setLift] = useState<string>('comp_squat');
  if (!db) return null;
  const sum = backoffSummary(db, lift);
  const ss = sum.sessions;
  const labels = ss.map((s) => md(s.date));
  const firstRpe = ss.map((s) => s.rows[0]?.rpe ?? null);
  const lastRpe = ss.map((s) => { const r = s.rows.filter((x) => x.rpe !== undefined); return r.length ? (r[r.length - 1].rpe as number) : null; });
  const drift = ss.map((s) => (s.fatigue.drift.comparable ? s.fatigue.drift.drift : null));
  const cmpRows = sum.comparison.rows;
  const errA = cmpRows.map((r) => r1(r.actual - r.predA));
  const errB = cmpRows.map((r) => (r.predB === null ? null : r1(r.actual - r.predB)));
  const ratio = ss.map((s) => (s.ratio === null ? null : r1(s.ratio * 100)));
  const latest = ss[ss.length - 1];
  const ev = profileEvidence(db);
  const self = db.settings.trainingProfile;
  const metricRow = (label: string, f: (m: ModelMetrics) => string) => (
    <tr className="border-t border-rail"><td className="py-1.5 text-dust">{label}</td><td className="py-1.5 text-right">{f(sum.comparison.A)}</td><td className="py-1.5 text-right">{f(sum.comparison.B)}</td></tr>
  );
  return (
    <>
      <SectionTitle>Backoff 분석</SectionTitle>
      <div className="mb-2 flex gap-1.5" role="radiogroup" aria-label="Backoff 분석 운동">
        {BACKOFF_LIFTS.map((id) => <Chip key={id} role="radio" aria-checked={lift === id} className={cx(lift === id && '!bg-chalk !text-iron')} onClick={() => setLift(id)}>{LIFT_KO[id]}</Chip>)}
      </div>
      <div className="rounded-xl bg-steel p-3">
        {ss.length === 0 ? <p className="text-sm text-dust">Top Set 뒤 Backoff 기록이 쌓이면 여기에 보입니다.</p> : (<>
          {sum.review && <p className="mb-2 rounded-lg border border-p15/60 p-2.5 text-[13px]">{sum.review}</p>}
          <div className="text-sm font-bold">첫·마지막 Backoff RPE</div>
          <LineChart title="첫·마지막 Backoff RPE" unit="" labels={labels} series={[{ name: '첫 세트', color: 'c1', values: firstRpe }, { name: '마지막 세트', color: 'c2', values: lastRpe }]} />
          <div className="mt-3 text-sm font-bold">세션별 RPE Drift</div>
          <p className="mb-1 text-[13px] text-dust">같은 중량·반복으로 한 세션만 표시합니다. 중량을 바꾼 세션은 비어 있습니다.</p>
          {drift.some((v) => v !== null) ? <LineChart title="세션별 RPE Drift" unit="" labels={labels} series={[{ name: 'Drift', color: 'c1', values: drift }]} /> : <p className="text-[13px] text-dust">비교 가능한 세션이 아직 없습니다.</p>}
          <div className="mt-3 text-sm font-bold">모델 예측 오차 (실제 − 예측)</div>
          <p className="mb-1 text-[13px] text-dust">실제로 든 첫 Backoff 중량에서 각 모델이 예측한 RPE와 비교합니다. 0보다 크면 실제가 더 힘들었다는 뜻입니다.</p>
          {cmpRows.length ? <LineChart title="모델 예측 오차" unit="" labels={cmpRows.map((r) => md(r.date))} series={[{ name: 'A: RTS 개인화', color: 'c1', values: errA }, ...(errB.some((v) => v !== null) ? [{ name: 'B: 비율', color: 'c2' as const, values: errB }] : [])]} /> : <p className="text-[13px] text-dust">정상 수행한 첫 Backoff 기록이 아직 없습니다.</p>}
          <table className="num mt-2 w-full text-[12.5px]">
            <thead><tr className="text-left text-dust"><th className="py-1 font-normal">지표</th><th className="py-1 text-right font-normal">A: RTS 개인화</th><th className="py-1 text-right font-normal">B: 비율</th></tr></thead>
            <tbody>
              {metricRow('관측 수', (m) => String(m.n))}
              {metricRow('RPE MAE', (m) => n2(m.mae))}
              {metricRow('평균 편향', (m) => n2(m.bias))}
              {metricRow('목표 범위 적중', (m) => pctTxt(m.hitRate, m.hitN))}
              {metricRow('과중량 추천(추정)', (m) => pctTxt(m.overRate, m.overN))}
            </tbody>
          </table>
          <p className="mt-1 text-[13px] leading-[1.5] text-dust">적중률은 그 모델의 추천 중량을 실제로 든 세션만 셉니다. 두 모델이 같은 RTS 변환을 쓰므로 비교가 완전히 독립적이지는 않습니다.</p>
          <div className="mt-3 text-sm font-bold">Backoff ÷ Top 중량</div>
          <LineChart title="Top 대비 첫 Backoff 중량 비율" unit="%" labels={labels} series={[{ name: '첫 Backoff 비율', color: 'c1', values: ratio }]} />
          {latest && (<>
            <div className="mt-3 text-sm font-bold">최근 세션 세트별 ({fmtDateKo(latest.date)})</div>
            <table className="num mt-1 w-full text-[12.5px]">
              <thead><tr className="text-left text-dust"><th className="py-1 font-normal">세트</th><th className="py-1 font-normal">중량×반복</th><th className="py-1 text-right font-normal">RPE</th><th className="py-1 text-right font-normal">간격</th><th className="py-1 text-right font-normal">종료</th></tr></thead>
              <tbody>{latest.rows.map((r) => (
                <tr key={r.setNo} className="border-t border-rail">
                  <td className="py-1">{r.setNo}</td>
                  <td className="py-1">{r.weight === null ? '—' : `${localizeKg(`${r.weight}kg`, unitOfEx(db.exercises[lift], db.settings))}×${r.reps ?? '-'}`}{r.weightChanged ? ' (변경)' : ''}</td>
                  <td className="py-1 text-right">{r.rpe ?? '—'}</td>
                  <td className="py-1 text-right">{r.restSeconds != null ? `${Math.floor(r.restSeconds / 60)}:${String(r.restSeconds % 60).padStart(2, '0')}` : r.restSec === null ? '—' : `≈${Math.floor(r.restSec / 60)}:${String(r.restSec % 60).padStart(2, '0')}`}</td>
                  <td className="py-1 text-right">{r.flags.length ? '태그' : r.endReason}</td>
                </tr>))}</tbody>
            </table>
            <p className="mt-1 text-[13px] text-dust">휴식은 타이머의 '세트 시작'으로 기록한 값입니다. ≈ 표시는 기록 간격(세트 수행 시간 포함, 근사값)입니다.{latest.fatigue.messages.length ? ` ${latest.fatigue.messages.join(' ')}` : ''}</p>
          </>)}
        </>)}
      </div>

      <SectionTitle>훈련 적응도</SectionTitle>
      <ul className="divide-y divide-rail rounded-xl bg-steel px-3">
        {ev.map((e) => (
          <li key={e.key} className="py-2 text-sm">
            <div className="flex items-center justify-between gap-2"><span>{e.label}</span><span className="num shrink-0 text-[13px]">자기평가 {LEVEL_KO[self?.[e.key] ?? 'unknown']}, 기록 {LEVEL_KO[e.data]}</span></div>
            <div className="text-[11.5px] text-dust">{e.note}: {e.value === null ? `기록 부족(${e.n})` : `${n2(e.value)} (${e.n})`}</div>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[13px] text-dust">자기평가는 설정에서 바꿉니다. 둘 다 중량 계산에는 쓰지 않습니다.</p>
    </>
  );
};

/** 팔씨름 루틴 추적 4종목: 팔별 추정 1RM 추세 */
const ArmRoutineAnalysis = () => {
  const { db } = useApp();
  const [i, setI] = useState(0);
  if (!db?.settings.armRoutine) return null;
  const trends = armRoutineTrends(db);
  const t = trends[i] ?? trends[0];
  const eu = unitOfEx(db.exercises[t.exerciseId], db.settings);
  const hasSides = t.points.some((p) => p.L !== null || p.R !== null);
  const last = t.points[t.points.length - 1];
  const first = t.points[0];
  const delta = (k: 'L' | 'R' | 'both') => (first && last && first[k] !== null && last[k] !== null && first !== last ? `${(last[k] as number) - (first[k] as number) >= 0 ? '+' : ''}${dispNum((last[k] as number) - (first[k] as number), eu)}${U(eu)}` : '—');
  return (
    <>
      <SectionTitle>팔씨름 성장</SectionTitle>
      <div className="flex flex-wrap gap-1.5">{trends.map((x, n) => <Chip key={x.ability} aria-pressed={n === i} className={cx(n === i && "border border-p15 bg-p15/15")} onClick={() => setI(n)}>{x.ability}</Chip>)}</div>
      <div className="mt-2 rounded-xl bg-steel p-3">
        <div className="text-sm font-bold">{t.name} · {t.rom}</div>
        {t.points.length === 0 ? <p className="mt-1 text-[13px] text-dust">기록에 RPE를 넣으면 세션마다 추정 1RM을 계산해 보여 줍니다.</p> : (
          <>
            <LineChart title={`${t.ability} 추정 1RM`} unit={U(eu)} labels={t.points.map((p) => md(p.date))} series={hasSides
              ? [{ name: '왼팔', color: 'c1', values: t.points.map((p) => (p.L === null ? null : dispNum(p.L, eu))) }, { name: '오른팔', color: 'c2', values: t.points.map((p) => (p.R === null ? null : dispNum(p.R, eu))) }]
              : [{ name: '추정 1RM', color: 'c1', values: t.points.map((p) => (p.both === null ? null : dispNum(p.both, eu))) }]} />
            <p className="num mt-1 text-[13px] text-dust">첫 기록 대비 {hasSides ? `왼 ${delta('L')}, 오 ${delta('R')}` : delta('both')}. 세션 최고 세트의 보수적 RTS 추정값입니다.</p>
          </>
        )}
      </div>
    </>
  );
};

/** 보조·Variation 운동: 중량과 정상 수행 반복 추세, 품질 지표(RPE Drift를 강제로 쓰지 않음) */
const AccessoryAnalysis = () => {
  const { db } = useApp();
  const ids = db ? [...new Set(Object.values(db.performed).filter((p) => !p.deleted && p.plannedSetId !== null).map((p) => p.exerciseId))]
    .filter((id) => ['accessory', 'variation'].includes(db.exercises[id]?.role ?? '')) : [];
  const [exId, setExId] = useState<string>('');
  if (!db) return null;
  const id = ids.includes(exId) ? exId : ids[0];
  const s = id ? accessorySummary(db, id) : null;
  const eu = id ? unitOfEx(db.exercises[id], db.settings) : 'kg';
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
  const sign = (v: number | null, unit: string) => (v === null ? '—' : `${v > 0 ? '+' : ''}${Math.round(v * 100) / 100}${unit}`);
  return (
    <>
      <SectionTitle>보조 운동 진행</SectionTitle>
      {!s ? <p className="rounded-xl bg-steel p-3 text-sm text-dust">보조·Variation 운동 기록이 쌓이면 중량과 정상 수행 반복 추세를 보여 줍니다.</p> : (
        <>
          <select className="field" value={id} onChange={(e) => setExId(e.target.value)} aria-label="보조 운동 선택">
            {ids.map((x) => <option key={x} value={x}>{db.exercises[x]?.name ?? x}</option>)}
          </select>
          <div className="mt-2 rounded-xl bg-steel p-3">
            <div className="text-sm font-bold">세션 최고 중량</div>
            <LineChart title="보조 운동 세션 최고 중량" unit={U(eu)} labels={s.sessions.map((x) => md(x.date))} series={[{ name: '최고 중량', color: 'c1', values: s.sessions.map((x) => (x.topWeight === null ? null : dispNum(x.topWeight, eu))) }]} />
            <div className="mt-3 text-sm font-bold">정상 수행 반복(Clean·Limit 합)</div>
            <LineChart title="정상 수행 반복 합" unit="회" labels={s.sessions.map((x) => md(x.date))} series={[{ name: '정상 반복', color: 'c2', values: s.sessions.map((x) => x.normalReps) }]} />
            <table className="num mt-2 w-full text-[12.5px]"><tbody>
              <tr className="border-t border-rail"><td className="py-1.5 text-dust">정상 수행 세트 비율(평가한 세트 중)</td><td className="py-1.5 text-right">{pct(s.normalRate)}</td></tr>
              <tr className="border-t border-rail"><td className="py-1.5 text-dust">Breakdown 세트</td><td className="py-1.5 text-right">{s.breakdownCount}</td></tr>
              <tr className="border-t border-rail"><td className="py-1.5 text-dust">최근 세션 반복 상단 달성률</td><td className="py-1.5 text-right">{pct(s.sessions[s.sessions.length - 1].topHitRate)}</td></tr>
              <tr className="border-t border-rail"><td className="py-1.5 text-dust">같은 중량 반복 유지(마지막÷첫 세트)</td><td className="py-1.5 text-right">{pct(s.sessions[s.sessions.length - 1].repRetention)}</td></tr>
              <tr className="border-t border-rail"><td className="py-1.5 text-dust">최근 21일 변화({s.recent?.sessions ?? 0}세션)</td><td className="py-1.5 text-right">{sign(s.recent?.weightChange ?? null, U(eu))}, 정상 반복 {sign(s.recent?.normalRepsChange ?? null, '회')}</td></tr>
            </tbody></table>
            <div className="mt-3 text-sm font-bold">최근 세션 ({fmtDateKo(s.sessions[s.sessions.length - 1].date)})</div>
            <table className="num mt-1 w-full text-[12.5px]">
              <thead><tr className="text-left text-dust"><th className="py-1 font-normal">세트</th><th className="py-1 font-normal">중량×반복</th><th className="py-1 text-right font-normal">품질</th><th className="py-1 text-right font-normal">RPE</th><th className="py-1 text-right font-normal">휴식</th></tr></thead>
              <tbody>{s.sessions[s.sessions.length - 1].sets.map((x, i) => (
                <tr key={i} className="border-t border-rail"><td className="py-1">{i + 1}</td><td className="py-1">{x.weight === null ? '—' : localizeKg(`${x.weight}kg`, eu)}×{x.reps ?? '-'}</td><td className="py-1 text-right">{QUALITY_KO[x.quality as SetQuality]}</td><td className="py-1 text-right">{x.rpe ?? '—'}</td><td className="py-1 text-right">{x.restSeconds == null ? '—' : `${Math.floor(x.restSeconds / 60)}:${String(x.restSeconds % 60).padStart(2, '0')}`}</td></tr>
              ))}</tbody>
            </table>
            <p className="mt-1 text-[13px] text-dust">미평가 세트는 정상 수행으로 세지 않습니다. 휴식은 타이머의 '세트 시작'으로 기록한 값만 보여 줍니다.</p>
          </div>
        </>
      )}
    </>
  );
};
