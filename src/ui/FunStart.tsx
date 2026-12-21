// 순서제 세션 시작: 컨디션 → 메뉴 칸 고르기 → 팔씨름 메뉴 → 시작
import { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import type { Db, ISODate } from '../domain/types';
import { FUN_BACKOFF_CHOICES, FUN_COND, FUN_COND_ORDER, FUN_KIND, FUN_ORDER, FunCond, FunKind, funBackoffOf, funKindLabel } from '../domain/fun';
import { ArmMenuKind, armMenuKinds } from '../domain/armRoutine';
import { armMenuView, funMenuView, nextFunKind, startFunSession, testUsedThisWeek } from '../application/fun';
import { fmtDateKo, diffDays } from '../engine/dates';
import { run, toast } from './store';
import { Badge, Btn, Chip, cx, fmtKg, Sheet } from './components';

const pressed = (on: boolean) => (on ? '!bg-chalk !text-iron' : '');
type ArmPick = { id: string; kind: 'heavy' | 'medium' | 'static' | 'curl' };

export const FunStart = ({ db, date, today, onClose, onDone }: { db: Db; date: ISODate; today: ISODate; onClose: () => void; onDone: () => void }) => {
  const [kind, setKind] = useState<FunKind>(() => nextFunKind(db));
  const [cond, setCond] = useState<FunCond>('norm');
  const [bo, setBo] = useState<[number, number] | null>(null);
  const menu = useMemo(() => funMenuView(db, kind, today), [db, kind, today]);
  const armMenu = useMemo(() => armMenuView(db, today), [db, today]);
  const [picks, setPicks] = useState<Record<string, string | null>>({});
  const [arm, setArm] = useState<ArmPick[] | null>(null);
  const testUsed = testUsedThisWeek(db, date);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [boOpen, setBoOpen] = useState(false);

  const pickOf = (slotId: string): string | null => {
    const key = `${kind}:${slotId}`;
    if (key in picks) return picks[key];
    return menu.find((m) => m.slot.id === slotId)?.items.find((i) => i.rec)?.exerciseId ?? null;
  };
  const defaultArm = (): ArmPick[] => {
    const rec = armMenu.filter((a) => a.rec).slice(0, 2);
    return rec.map((a, i) => ({ id: a.cand.id, kind: (armMenuKinds(a.cand)[0] === 'heavy' ? (i === 0 ? 'heavy' : 'medium') : armMenuKinds(a.cand)[0]) as ArmPick['kind'] }));
  };
  const armSel = arm ?? defaultArm();
  const toggleArm = (id: string, cand: (typeof armMenu)[number]['cand']) => {
    const has = armSel.find((a) => a.id === id);
    if (has) { setArm(armSel.filter((a) => a.id !== id)); return; }
    if (armSel.length >= 2) { toast('팔씨름 메뉴는 2개까지 고릅니다'); return; }
    const k = armMenuKinds(cand)[0];
    setArm([...armSel, { id, kind: (k === 'heavy' ? 'heavy' : k) as ArmPick['kind'] }]);
  };
  const setArmKind = (id: string, k: ArmMenuKind) => setArm(armSel.map((a) => (a.id === id ? { ...a, kind: k } : a)));

  const c = FUN_COND[cond];
  const [sets, reps] = bo && kind !== 'C' ? bo : funBackoffOf(kind, cond);
  const start = async () => {
    setBusy(true);
    const menuPicks: Record<string, string> = {};
    for (const m of menu) { const p = pickOf(m.slot.id); if (p) menuPicks[m.slot.id] = p; }
    const r = await run((d, ctx) => startFunSession(d, ctx, { date, kind, cond, ...(bo && kind !== 'C' ? { backoff: bo } : {}), menu: menuPicks, arm: armSel.map((a) => ({ id: a.id, kind: a.kind })) }));
    setBusy(false);
    if (r.ok) { toast(`${funKindLabel(kind)} 세션을 시작했습니다`); onClose(); onDone(); }
  };

  return (
    <Sheet title={`${fmtDateKo(date)} 세션 시작`} onClose={onClose}
      footer={<Btn kind="primary" className="w-full" disabled={busy} onClick={() => void start()}>{funKindLabel(kind)} 시작 · 싱글 @{c.single} + 백오프 {sets}×{kind === 'C' ? Math.min(3, reps) : reps}</Btn>}>
      <div className="space-y-5 pb-2">
        <section>
          <h3 className="mb-1.5 text-[13px] font-bold text-dust">오늘 세션</h3>
          <div className="flex gap-2">
            {FUN_ORDER.map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                className={cx('press h-12 flex-1 rounded-lg border border-rail text-sm font-bold', kind === k && 'border-chalk bg-chalk text-iron')}>
                {k} {FUN_KIND[k].name}{k === nextFunKind(db) && <span className="ml-1 text-[12px] font-medium opacity-70">다음</span>}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-1.5 text-[13px] font-bold text-dust">오늘 컨디션</h3>
          <div className="grid grid-cols-4 gap-2">
            {FUN_COND_ORDER.map((k) => (
              <button key={k} type="button" aria-pressed={cond === k} disabled={k === 'test' && testUsed} onClick={() => { setCond(k); setBo(null); }}
                className={cx('press h-12 rounded-lg border border-rail text-sm font-bold disabled:opacity-35', cond === k && 'border-chalk bg-chalk text-iron')}>{FUN_COND[k].ko}</button>
            ))}
          </div>
          <p className="mt-2 text-[15px] leading-[1.5]">싱글 <b>@{c.single}</b> · 백오프 <b>{sets}×{kind === 'C' ? Math.min(3, reps) : reps}</b>{testUsed && cond !== 'test' ? <span className="text-dust"> (테스트는 이번 주 사용함)</span> : null}</p>
          {kind !== 'C' && (
            <div className="mt-1">
              <button type="button" className="press hit text-[13px] text-dust underline underline-offset-4" onClick={() => setBoOpen(!boOpen)} aria-expanded={boOpen}>{boOpen ? '백오프 접기' : '백오프 바꾸기'}</button>
              {boOpen && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {FUN_BACKOFF_CHOICES.map(([s2, r2]) => (
                    <Chip key={`${s2}x${r2}`} aria-pressed={sets === s2 && reps === r2} className={pressed(sets === s2 && reps === r2)} onClick={() => setBo([s2, r2])}>{s2}×{r2}</Chip>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {menu.map((m) => {
          const sel = pickOf(m.slot.id);
          const selItem = m.items.find((i) => i.exerciseId === sel);
          const isOpen = open === m.slot.id;
          return (
            <section key={m.slot.id}>
              <h3 className="mb-1.5 text-[13px] font-bold text-dust">{m.slot.name} · {m.slot.style === 'heavy' ? '5~8회 × 3' : '12~20회 × 2'}</h3>
              <div className="flex min-h-14 items-center gap-2 rounded-lg bg-deck px-3">
                <div className="min-w-0 flex-1">
                  <div className={cx('truncate text-[16px] font-semibold', !selItem && 'text-dust')}>{selItem ? selItem.name : '건너뜀'}</div>
                  {selItem?.last && <div className="truncate text-[13px] text-dust">지난번 {selItem.last.weight !== null && selItem.last.weight > 0 ? `${fmtKg(selItem.last.weight)}kg × ` : ''}{selItem.last.reps.join('·')}회</div>}
                  {selItem && !selItem.last && <div className="text-[13px] text-dust">처음 하는 운동</div>}
                </div>
                <Chip aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : m.slot.id)}>{isOpen ? '접기' : '바꾸기'}</Chip>
              </div>
              {isOpen && (
                <div className="mt-1.5 divide-y divide-rail overflow-hidden rounded-lg bg-deck">
                  {m.items.map((it) => {
                    const on = sel === it.exerciseId;
                    return (
                      <button key={it.exerciseId} type="button" aria-pressed={on} onClick={() => { setPicks({ ...picks, [`${kind}:${m.slot.id}`]: it.exerciseId }); setOpen(null); }}
                        className={cx('flex min-h-12 w-full items-center gap-2 px-3 py-1.5 text-left text-sm', on && 'bg-p15/15')}>
                        {it.rec && <Star size={14} className="shrink-0 text-p15" aria-label="추천" />}
                        <span className={cx('min-w-0 flex-1 truncate', on && 'font-semibold')}>{it.name}</span>
                        {it.target && <Badge tone="warn">목표</Badge>}
                        <span className="shrink-0 text-[13px] text-dust">{it.last ? `${diffDays(today, it.last.date)}일 전` : '처음'}</span>
                      </button>
                    );
                  })}
                  <button type="button" className="flex min-h-12 w-full items-center px-3 text-left text-sm text-dust" onClick={() => { setPicks({ ...picks, [`${kind}:${m.slot.id}`]: null }); setOpen(null); }}>이 칸 건너뛰기</button>
                </div>
              )}
            </section>
          );
        })}

        <section>
          <h3 className="mb-1.5 text-[13px] font-bold text-dust">팔씨름 · 2개 ({armSel.length}/2)</h3>
          <div className="divide-y divide-rail overflow-hidden rounded-lg bg-deck">
            {armSel.length === 0 && <div className="flex min-h-14 items-center px-3 text-[15px] text-dust">오늘은 팔씨름 안 함</div>}
            {armSel.map((sel) => {
              const cand = armMenu.find((a) => a.cand.id === sel.id)?.cand;
              if (!cand) return null;
              const kinds = armMenuKinds(cand);
              return (
                <div key={sel.id} className="px-3 py-2">
                  <div className="flex min-h-10 items-center justify-between gap-2"><span className="truncate text-[16px] font-semibold">{cand.name}</span>
                    <Chip onClick={() => setArm(armSel.filter((a) => a.id !== sel.id))}>빼기</Chip></div>
                  {kinds[0] === 'heavy' && (
                    <div className="flex gap-1.5">
                      {(['heavy', 'medium'] as ArmMenuKind[]).map((k) => (
                        <Chip key={k} aria-pressed={sel.kind === k} className={pressed(sel.kind === k)} onClick={() => setArmKind(sel.id, k)}>{k === 'heavy' ? '무겁게 3~5회' : '중간 6~8회'}</Chip>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-1.5"><Chip aria-expanded={open === 'arm'} onClick={() => setOpen(open === 'arm' ? null : 'arm')}>{open === 'arm' ? '접기' : '종목 바꾸기'}</Chip></div>
          {open === 'arm' && (
            <div className="mt-1.5 divide-y divide-rail overflow-hidden rounded-lg bg-deck">
              {armMenu.map(({ cand, rec }) => {
                const on = !!armSel.find((a) => a.id === cand.id);
                return (
                  <button key={cand.id} type="button" aria-pressed={on} onClick={() => toggleArm(cand.id, cand)} className={cx('flex min-h-12 w-full items-center gap-2 px-3 text-left text-sm', on && 'bg-p15/15')}>
                    {rec && <Star size={14} className="shrink-0 text-p15" aria-label="추천" />}
                    <span className={cx('min-w-0 flex-1 truncate', on && 'font-semibold')}>{cand.name}</span>
                    <span aria-hidden className={cx('h-5 w-5 shrink-0 rounded-md border-2', on ? 'border-p15 bg-p15' : 'border-dust/50')} />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
};
