// 디로드 제안·진행 표시. 적용은 승인할 때만, 언제든 취소할 수 있다
import type { Db, ISODate } from '../domain/types';
import { applyDeload, cancelDeload, deloadState, triggerText } from '../application/deload';
import { DELOAD } from '../engine/deload';
import { fmtDateKo } from '../engine/dates';
import { localizeKg } from '../domain/units';
import { run, toast } from './store';
import { Btn, Chip } from './components';

const SUMMARY = `메인 Top Set @${DELOAD.mainTopRpe}~${DELOAD.mainTopRpeMax}, Backoff·보조 세트 절반 @${DELOAD.accRpe}~${DELOAD.accRpeMax}, 추천 중량 평소의 ${Math.round(DELOAD.loadPct * 100)}%. 운동 횟수와 종목은 그대로`;

export const DeloadCard = ({ db, today, disabled }: { db: Db; today: ISODate; disabled?: boolean }) => {
  const st = deloadState(db, today);
  if (st.active) {
    return (
      <section aria-label="디로드 진행 중" className="-mx-3 mt-1 border-y border-rail px-4 py-3 text-[13px] leading-[1.5]">
        <div className="flex items-center justify-between gap-2">
          <b className="font-semibold">디로드 {fmtDateKo(st.active.from)}~{fmtDateKo(st.active.to)}</b>
          <Chip disabled={disabled} onClick={async () => { const r = await run((d) => cancelDeload(d)); if (r.ok) toast('디로드를 취소했습니다. 아직 안 한 계획은 원래대로 돌아갔습니다'); }}>취소</Chip>
        </div>
        <p className="mt-1 text-dust">{SUMMARY}. 이 기간 기록은 진행 판정에 쓰지 않고, 끝나면 디로드 전 중량으로 돌아갑니다.</p>
      </section>
    );
  }
  if (!st.triggers.length) return null;
  const apply = async () => {
    const r = await run((d, ctx) => applyDeload(d, ctx, st.triggers.map((t) => triggerText(d, t)).join(' / ')));
    if (r.ok) toast('7일 디로드를 적용했습니다');
  };
  const skip = async () => {
    const r = await run((d) => ({ settings: { deload: { ...d.settings.deload, dismissedSig: st.sig } } }));
    if (r.ok) toast('이번 제안은 넘겼습니다. 새 근거가 생기면 다시 알려 드립니다');
  };
  return (
    <section aria-label="디로드 제안" className="-mx-3 mt-1 border-y border-p25/60 bg-p25/5 px-4 py-3 text-[13px] leading-[1.5]">
      <b className="font-semibold">디로드를 권합니다</b>
      <ul className="mt-1 space-y-0.5 text-chalk/85">{st.triggers.map((t, i) => <li key={i}>{localizeKg(triggerText(db, t))}</li>)}</ul>
      <p className="mt-1.5 text-dust">적용하면 남은 7일 동안 {SUMMARY}. ARM은 바뀌지 않습니다.</p>
      <div className="mt-2 flex gap-2">
        <Btn className="flex-1" disabled={disabled} onClick={skip}>이번엔 넘기기</Btn>
        <Btn kind="primary" className="flex-1" disabled={disabled} onClick={apply}>7일 디로드 적용</Btn>
      </div>
    </section>
  );
};
