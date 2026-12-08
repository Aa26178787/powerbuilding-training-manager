// V1.9.2 프로그램 업데이트 승인 카드. 적용 전에는 아무것도 바뀌지 않는다
import { useState } from 'react';
import type { Db } from '../domain/types';
import { applyV192, dismissV192, previewV192, V192_KEY } from '../application/migrate';
import { run, toast } from './store';
import { Btn, Chip, Reveal } from './components';

export const ProgramUpdateCard = ({ db, disabled, force }: { db: Db; disabled?: boolean; force?: boolean }) => {
  const [open, setOpen] = useState(false);
  const st = db.settings.programUpdates?.[V192_KEY];
  if (st?.status === 'applied' || (st?.status === 'dismissed' && !force)) return null;
  const pv = previewV192(db);
  if (!pv || !pv.changes.length) return null;
  const apply = async () => {
    const r = await run((d, ctx) => applyV192(d, ctx));
    if (r.ok) toast('V1.9.2를 적용했습니다. 오늘 이후 아직 시작하지 않은 세션부터 바뀝니다');
  };
  return (
    <section aria-label="프로그램 업데이트" className="-mx-3 mt-1 border-y border-p15/60 bg-p15/5 px-4 py-3 text-[13px] leading-[1.5]">
      <div className="flex items-center justify-between gap-2">
        <b className="font-semibold">V1.9.2 프로그램 업데이트</b>
        <span className="num text-dust">주 {pv.before} → {pv.after}세트</span>
      </div>
      <p className="mt-1 text-dust">Larsen Bench로 교체하고 Backoff·High-bar 볼륨을 줄입니다. 보조 운동은 반복수와 수행 품질(Clean·Limit·Breakdown)로 진행합니다.</p>
      <Chip className="mt-1.5" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '접기' : '바뀌는 것 보기'}</Chip>
      {open && (<Reveal>
        <ul className="mt-2 list-disc space-y-0.5 pl-4 text-chalk/85">
          {pv.changes.map((c) => <li key={c}>{c}</li>)}
          {pv.skipped.map((c) => <li key={c} className="text-dust">유지: {c}</li>)}
        </ul>
        <p className="mt-1.5 text-dust">이전 버전은 그대로 남습니다. 지난 세션, 이미 기록한 세션, 옮긴 세션은 바뀌지 않고 Stop-and-go 기록·계수도 Larsen과 섞이지 않습니다.</p>
      </Reveal>)}
      <div className="mt-2 flex gap-2">
        {!force && <Btn className="flex-1" disabled={disabled} onClick={async () => { const r = await run((d, ctx) => dismissV192(d, ctx)); if (r.ok) toast('나중에 설정에서 적용할 수 있습니다'); }}>나중에</Btn>}
        <Btn kind="primary" className="flex-1" disabled={disabled} onClick={apply}>오늘부터 적용</Btn>
      </div>
    </section>
  );
};
