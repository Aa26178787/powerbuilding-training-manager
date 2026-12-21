// 다른 날과 합치기: 후보(점수 순) → 합친 날 미리보기(생략 항목 되살리기) → 확정. 취소는 일정 변경 이력과 같다
import { useEffect, useMemo, useState } from 'react';
import type { Db, ISODate } from '../domain/types';
import { commitMerge, mergeOptions, previewMerge, undoChange } from '../application/schedule';
import { addDays, fmtDateKo, weekDates, weekStart } from '../engine/dates';
import type { MergeDecision } from '../engine/mergeDay';
import { ensureWeeksFor, run, toast } from './store';
import { Badge, Btn, cx, Empty, Sheet } from './components';


const DecisionRow = ({ d, restored, onToggle }: { d: MergeDecision; restored: boolean; onToggle?: () => void }) => (
  <li className="flex min-h-[44px] items-center gap-2 py-1.5 text-sm">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-1.5">
        <span className="truncate">{d.name}</span>
        {d.side === 'from' && <Badge tone="info">옮겨옴</Badge>}
      </div>
      {d.reason && <div className="text-[13px] leading-[1.4] text-dust">{d.reason}</div>}
    </div>
    <span className="num shrink-0 text-[13px] text-dust">{d.action === 'keep' ? `${d.after}세트` : `${d.before} → ${d.after}세트`}</span>
    {onToggle && (
      <label className="flex h-11 shrink-0 cursor-pointer items-center gap-1.5 text-[13px]">
        <input type="checkbox" className="h-5 w-5 accent-[var(--color-p15)]" checked={restored} onChange={onToggle} aria-label={`${d.name} 되살리기`} />되살리기
      </label>
    )}
  </li>
);

export const MergeFlow = ({ db, from, today, onClose, onDone }: { db: Db; from: ISODate; today: ISODate; onClose: () => void; onDone?: (to: ISODate) => void }) => {
  useEffect(() => { ensureWeeksFor([weekStart(from), addDays(weekStart(from), 4)]); }, [from]);
  const options = useMemo(() => mergeOptions(db, from, today), [db, from, today]);
  const rec = options.find((o) => !o.blocked);
  const [to, setTo] = useState<ISODate | null>(rec?.to ?? options[0]?.to ?? null);
  const [restore, setRestore] = useState<string[]>([]);
  const [ack, setAck] = useState(false);
  useEffect(() => { if (!to && options.length) setTo(rec?.to ?? options[0].to); }, [options.length]);
  const plan = useMemo(() => (to ? previewMerge(db, from, to, restore) : null), [db, from, to, restore.join('|')]);
  const needsAck = !!plan?.preview.warnings.some((w) => w.severity === 'approval');
  const pick = (d: ISODate) => { setTo(d); setRestore([]); setAck(false); };
  const toggle = (id: string) => { setRestore(restore.includes(id) ? restore.filter((x) => x !== id) : [...restore, id]); setAck(false); };

  const confirm = async () => {
    if (!plan || !to) return;
    const r = await run<string>((d, ctx) => {
      const patch = commitMerge(d, from, to, restore, ctx);
      return { patch, result: patch.put?.changes?.[0]?.id ?? '' };
    });
    if (!r.ok) return;
    const changeId = r.result;
    toast(`${fmtDateKo(to)}에 합쳤습니다`, 'info', changeId ? {
      label: '실행 취소',
      run: () => { void run<number>((d, ctx) => { const u = undoChange(d, changeId, ctx); return { patch: u.patch, result: u.keptCount }; }).then((x) => { if (x.ok) toast('합치기를 취소했습니다'); }); },
    } : undefined);
    onClose();
    onDone?.(to);
  };

  const kept = plan?.decisions.filter((d) => d.action !== 'drop') ?? [];
  const order = new Map(plan?.preview.affected[0]?.after.map((g, i) => [g.instanceId, i]) ?? []);
  kept.sort((a, b) => (order.get(a.instanceId) ?? 99) - (order.get(b.instanceId) ?? 99));
  const dropped = plan?.decisions.filter((d) => d.action === 'drop') ?? [];

  return (
    <Sheet
      title={`${fmtDateKo(from)} 운동 합치기`} onClose={onClose}
      footer={<Btn kind="primary" className="w-full" disabled={!plan?.preview.ok || (needsAck && !ack)} onClick={() => void confirm()}>{plan && to ? `${fmtDateKo(to)}에 합치기` : '합칠 날을 고르세요'}</Btn>}
    >
      {options.length === 0 ? (
        <Empty>{weekDates(weekStart(from)).slice(0, 5).some((d) => d !== from && d >= today) ? '옮길 파워빌딩 세트가 없습니다.' : '이번 주에 합칠 수 있는 날이 남아 있지 않습니다. 다음 주로 넘기지 않고 이번 운동은 건너뜁니다.'}</Empty>
      ) : (
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-1 text-[13px] font-bold text-dust">합칠 날 (점수가 낮을수록 손실·회복 부담이 적음)</legend>
            <div className="divide-y divide-rail overflow-hidden rounded-lg bg-deck">
              {options.map((o) => (
                <button key={o.to} type="button" aria-pressed={to === o.to} onClick={() => pick(o.to)}
                  className={cx('flex min-h-[52px] w-full items-center gap-2 px-3 text-left text-sm', to === o.to && 'bg-p15/15')}>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{fmtDateKo(o.to)}</span>
                    <span className="ml-1.5 text-[13px] text-dust">{o.to < from ? '앞당기기' : '미루기'}</span>
                    <span className="num block text-[13px] text-dust">본세트 {o.totalSets} · 약 {o.estMinutes}분 · 점수 {o.score}</span>
                  </span>
                  {o === rec && <Badge tone="ok">추천</Badge>}
                  {o.blocked && <Badge tone="bad">회복 부족</Badge>}
                </button>
              ))}
            </div>
          </fieldset>

          {plan && (
            <div className="rounded-xl bg-deck p-3">
              <div className="text-sm font-bold">{fmtDateKo(plan.to)} 합친 구성</div>
              <ol className="mt-1 divide-y divide-rail">
                {kept.map((d) => <DecisionRow key={d.instanceId} d={d} restored={restore.includes(d.instanceId)} onToggle={d.action === 'reduce' || restore.includes(d.instanceId) ? () => toggle(d.instanceId) : undefined} />)}
              </ol>
              {dropped.length > 0 && (
                <>
                  <div className="mt-3 border-t border-rail pt-2 text-[13px] font-bold text-dust">생략 ({dropped.reduce((n, d) => n + d.before, 0)}세트)</div>
                  <ul className="divide-y divide-rail">
                    {dropped.map((d) => <DecisionRow key={d.instanceId} d={d} restored={false} onToggle={() => toggle(d.instanceId)} />)}
                  </ul>
                </>
              )}
              {plan.penalties.length > 0 && (
                <ul className="mt-3 space-y-1.5 border-t border-rail pt-2">
                  {plan.penalties.map((p) => <li key={p.message} className="flex gap-2 text-sm"><Badge tone={p.points >= 10 ? 'bad' : 'warn'}>{p.points >= 10 ? '회복 부족' : '주의'}</Badge><span>{p.message}</span></li>)}
                </ul>
              )}
              {plan.preview.warnings.filter((w) => w.code !== 'merge_recovery').length > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {plan.preview.warnings.filter((w) => w.code !== 'merge_recovery').map((w, i) => (
                    <li key={i} className="flex gap-2 text-sm"><Badge tone={w.severity === 'approval' ? 'bad' : w.severity === 'warn' ? 'warn' : 'info'}>{w.severity === 'approval' ? '확인' : w.severity === 'warn' ? '주의' : '안내'}</Badge><span>{w.message}</span></li>
                  ))}
                </ul>
              )}
              {needsAck && (
                <label className="mt-3 flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border border-p25/60 px-3 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--color-p25)]" checked={ack} onChange={(e) => setAck(e.target.checked)} />경고를 확인했고 이대로 합칩니다
                </label>
              )}
              <p className="mt-2 text-[13px] leading-[1.5] text-dust">주종목이 2개면 두 번째 주종목은 백오프 1세트를 줄이고, 뒤쪽 백오프 RPE 상한을 0.5 낮춥니다. 첫 백오프가 @7을 넘으면 1세트 더 줄이라고 안내합니다. 원래 날짜는 기록에 남습니다. 합친 날의 백오프는 과부하 판정과 RPE drift 비교에서 빠지고, 중량 진행은 평소대로 반영됩니다. 회복 기준과 점수는 일반 원칙을 숫자로 옮긴 것이라 컨디션을 우선하세요.</p>
            </div>
          )}
        </div>
      )}
    </Sheet>
  );
};
