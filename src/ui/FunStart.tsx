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
      <div className="space-y-6 pb-2">
        <section>
          <h3 className="mb-1.5 text-xs font-bold text-dust">오늘 세션 (다음 순서는 {nextFunKind(db)})</h3>
          <div className="flex gap-2">
            {FUN_ORDER.map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                className={cx('press h-12 flex-1 rounded-lg border border-rail text-sm font-bold', kind === k && 'border-chalk bg-chalk text-iron')}>
                {k} {FUN_KIND[k].name}{k === nextFunKind(db) && <span className="ml-1 text-[11px] font-medium opacity-70">다음</span>}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h3 className="mb-1.5 text-xs font-bold text-dust">오늘 컨디션</h3>
          <div className="grid grid-cols-4 gap-2">
            {FUN_COND_ORDER.map((k) => (
              <button key={k} type="button" aria-pressed={cond === k} disabled={k === 'test' && testUsed} onClick={() => { setCond(k); setBo(null); }}
                className={cx('press h-12 rounded-lg border border-rail text-sm font-bold disabled:opacity-35', cond === k && 'border-chalk bg-chalk text-iron')}>{FUN_COND[k].ko}</button>
            ))}
          </div>
          <p className="mt-2 text-[13px] leading-[1.5] text-dust">{c.hint}. 싱글 1회 @{c.single}, 백오프 {sets}×{kind === 'C' ? Math.min(3, reps) : reps} @8. {testUsed ? '이번 주 테스트 싱글은 이미 썼습니다.' : '테스트는 주 1회만 쓸 수 있습니다.'}</p>
          {kind !== 'C' && (
            <div className="mt-2">
              <div className="mb-1 text-xs text-dust">이번만 백오프 바꾸기</div>
              <div className="flex flex-wrap gap-1.5">
                {FUN_BACKOFF_CHOICES.map(([s, r]) => (
                  <Chip key={`${s}x${r}`} aria-pressed={sets === s && reps === r} className={pressed(sets === s && reps === r)} onClick={() => setBo([s, r])}>{s}×{r}</Chip>
                ))}
              </div>
            </div>
          )}
        </section>

        {menu.map((m) => (
          <section key={m.slot.id}>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-bold text-dust">{m.slot.name} · {m.slot.style === 'heavy' ? '무겁게 5~8회 × 3' : '12~20회 × 2'}</h3>
              <Chip aria-pressed={pickOf(m.slot.id) === null} className={pressed(pickOf(m.slot.id) === null)} onClick={() => setPicks({ ...picks, [`${kind}:${m.slot.id}`]: null })}>건너뛰기</Chip>
            </div>
            <div className="divide-y divide-rail overflow-hidden rounded-lg bg-deck">
              {m.items.map((it) => {
                const on = pickOf(m.slot.id) === it.exerciseId;
                return (
                  <button key={it.exerciseId} type="button" aria-pressed={on} onClick={() => setPicks({ ...picks, [`${kind}:${m.slot.id}`]: it.exerciseId })}
                    className={cx('flex min-h-[52px] w-full items-center gap-2 px-3 py-1.5 text-left text-sm', on && 'bg-p15/15')}>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        {it.rec && <Star size={14} className="shrink-0 text-p15" aria-label="추천" />}
                        <span className={cx('truncate', on && 'font-semibold')}>{it.name}</span>
                        {it.target && <Badge tone="warn">목표</Badge>}
                      </span>
                      <span className="block text-xs leading-[1.4] text-dust">
                        {it.last ? `지난번 ${it.last.weight !== null && it.last.weight > 0 ? `${fmtKg(it.last.weight)}kg × ` : ''}${it.last.reps.join('·')}회 · ${diffDays(today, it.last.date)}일 전` : '처음 해 보는 운동 (시작 중량은 직접 정합니다)'}
                        {it.note ? ` · ${it.note}` : ''}
                      </span>
                    </span>
                    <span aria-hidden className={cx('h-5 w-5 shrink-0 rounded-full border-2', on ? 'border-p15 bg-p15' : 'border-dust/50')} />
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        <section>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-bold text-dust">팔씨름 메뉴 · 2개 고르기 ({armSel.length}/2)</h3>
            {armSel.length > 0 && <Chip onClick={() => setArm([])}>안 하기</Chip>}
          </div>
          <div className="divide-y divide-rail overflow-hidden rounded-lg bg-deck">
            {armMenu.map(({ cand, rec, reason }) => {
              const sel = armSel.find((a) => a.id === cand.id);
              const kinds = armMenuKinds(cand);
              return (
                <div key={cand.id} className={cx('px-3 py-1.5', sel && 'bg-p15/15')}>
                  <button type="button" aria-pressed={!!sel} onClick={() => toggleArm(cand.id, cand)} className="flex min-h-[44px] w-full items-center gap-2 text-left text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">{rec && <Star size={14} className="shrink-0 text-p15" aria-label="추천" />}<span className={cx('truncate', sel && 'font-semibold')}>{cand.name}</span></span>
                      <span className="block text-xs leading-[1.4] text-dust">{reason}{kinds[0] === 'static' ? ' · 2×10초' : kinds[0] === 'curl' ? ` · 3×${cand.repMin}~${cand.repMax}회` : ''}</span>
                    </span>
                    <span aria-hidden className={cx('h-5 w-5 shrink-0 rounded-md border-2', sel ? 'border-p15 bg-p15' : 'border-dust/50')} />
                  </button>
                  {sel && (kinds[0] === 'heavy') && (
                    <div className="flex gap-1.5 pb-1.5">
                      {(['heavy', 'medium'] as ArmMenuKind[]).map((k) => (
                        <Chip key={k} aria-pressed={sel.kind === k} className={pressed(sel.kind === k)} onClick={() => setArmKind(cand.id, k)}>{k === 'heavy' ? '무겁게 3~5회' : '중간 6~8회'}</Chip>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </Sheet>
  );
};
