// 기록판: 레벨, 이번 주 미션, 주간 챌린지, 랩 PR, 배지
import { useState } from 'react';
import type { Db, ISODate } from '../domain/types';
import { BADGES, allPrEvents, challengeLog, challengeOf, funStats, lapBoard, setChallengeResult, weeklyMissions } from '../application/funBoard';
import { fmtDateKo, weekStart } from '../engine/dates';
import { run, toast } from './store';
import { Badge, Btn, cx, fmtKg, Sheet } from './components';

export const MissionList = ({ db, today }: { db: Db; today: ISODate }) => {
  const start = db.settings.fun?.start ?? today;
  const ms = weeklyMissions(db, today, start);
  return (
    <ul className="space-y-2">
      {ms.map((m) => (
        <li key={m.id} className="flex items-center gap-3 text-sm">
          <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[12px] font-bold', m.done ? 'border-p10 bg-p10 text-iron' : 'border-dust/50 text-dust')} aria-hidden>{m.done ? '✓' : ''}</span>
          <span className="min-w-0 flex-1"><span className={cx(m.done && 'text-dust line-through')}>{m.text}</span></span>
          <span className="num shrink-0 text-[13px] text-dust">{Math.min(m.count, 999)}/{m.target}{m.unit}</span>
        </li>
      ))}
    </ul>
  );
};

export const ChallengeCard = ({ db, today }: { db: Db; today: ISODate }) => {
  const ws = weekStart(today);
  const def = challengeOf(ws);
  const cur = db.settings.fun?.challenges?.[ws];
  const [v, setV] = useState('');
  const past = challengeLog(db).filter((x) => x.id === def.id && x.ws !== ws);
  const best = Math.max(0, ...past.map((x) => x.result as number), cur?.result ?? 0);
  const save = async () => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0 || n > 999) { toast('기록을 확인하세요', 'error'); return; }
    const r = await run((d, ctx) => setChallengeResult(d, ws, Math.round(n), ctx));
    if (r.ok) { setV(''); toast(n > Math.max(0, ...past.map((x) => x.result as number)) && past.length ? '챌린지 기록을 깼습니다' : '챌린지 기록을 저장했습니다'); }
  };
  return (
    <div>
      <div className="text-sm font-semibold">{def.name}</div>
      <p className="mt-0.5 text-[13px] leading-[1.5] text-dust">세션 중 아무 날에, 마지막에 한 번 해 보세요. 이번 주 기록 {cur?.result !== undefined ? `${cur.result}${def.unit}` : '없음'}{best > 0 ? ` · 최고 ${best}${def.unit}` : ''}</p>
      <div className="mt-2 flex items-center gap-2">
        <input className="field num-d min-w-0 flex-1 text-[17px]" type="number" inputMode="numeric" aria-label={`${def.name} 기록 (${def.unit})`} placeholder={`기록 (${def.unit})`} value={v} onChange={(e) => setV(e.target.value)} />
        <Btn onClick={() => void save()} disabled={!v}>저장</Btn>
      </div>
    </div>
  );
};

export const FunBoard = ({ db, today, onClose }: { db: Db; today: ISODate; onClose: () => void }) => {
  const st = funStats(db, today);
  const prs = allPrEvents(db).slice(0, 12);
  const board = lapBoard(db).filter((b) => b.laps.length);
  return (
    <Sheet title="기록판" onClose={onClose}>
      <div className="space-y-6 pb-2">
        <section className="flex items-end justify-between gap-3">
          <div><div className="num-d text-[40px] leading-none font-bold">Lv.{st.level}</div><div className="mt-1 text-[13px] text-dust">다음 레벨까지 {st.toNext}점 · PR {st.prCount}개 · 미션 {st.missionsDone}개 · 챌린지 {st.challenges}번</div></div>
          <div className="text-right text-[13px] text-dust">끝낸 세션 {st.sessions}번<br />메뉴 {st.menuCount}종</div>
        </section>
        <section><h3 className="mb-2 text-[13px] font-bold text-dust">이번 주 미션</h3><MissionList db={db} today={today} /></section>
        <section><h3 className="mb-2 text-[13px] font-bold text-dust">이번 주 챌린지</h3><ChallengeCard db={db} today={today} /></section>
        <section>
          <h3 className="mb-2 text-[13px] font-bold text-dust">최근 PR</h3>
          {prs.length === 0 ? <p className="text-sm text-dust">같은 운동을 두 번 이상 하면 PR이 쌓입니다.</p> : (
            <ul className="divide-y divide-rail">
              {prs.map((e) => (
                <li key={e.id} className="flex min-h-11 items-center gap-2 py-1.5 text-sm">
                  <Badge tone={e.kind === 'single' ? 'warn' : 'ok'}>{e.kind === 'single' ? '싱글 PR' : '랩 PR'}</Badge>
                  <span className="min-w-0 flex-1 truncate">{db.exercises[e.exerciseId]?.name ?? e.exerciseId}</span>
                  <span className="num shrink-0 text-[13px] text-dust">{fmtKg(e.weight)}kg × {e.reps}{e.kind === 'lap' ? ` (전 ${e.prev})` : ''} · {fmtDateKo(e.date)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h3 className="mb-2 text-[13px] font-bold text-dust">운동별 기록판</h3>
          <ul className="divide-y divide-rail">
            {board.map((b) => (
              <li key={b.exerciseId} className="py-1.5 text-sm">
                <div className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate font-semibold">{b.name}</span>{b.bestSingle !== null && <span className="num shrink-0 text-[13px] text-dust">싱글 최고 {fmtKg(b.bestSingle)}kg</span>}</div>
                <div className="num text-[13px] text-dust">{b.laps.map((l) => `${fmtKg(l.weight)}kg × ${l.reps}`).join(' · ')}</div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3 className="mb-2 text-[13px] font-bold text-dust">배지</h3>
          <ul className="grid grid-cols-2 gap-2">
            {st.badges.map(({ def, earned }) => (
              <li key={def.id} className={cx('rounded-lg border p-2.5 text-sm', earned ? 'border-p15 bg-p15/10' : 'border-rail text-dust')}>
                <div className="font-semibold">{def.name}</div><div className="text-[13px] leading-[1.4]">{earned ? '달성' : def.hint}</div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-dust">전체 {BADGES.length}개 중 {st.badges.filter((b) => b.earned).length}개 달성</p>
        </section>
      </div>
    </Sheet>
  );
};
