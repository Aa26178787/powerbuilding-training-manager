// 새 팔씨름 루틴 개요: 이번 주 파동, 요일별 처방, 켜기·끄기
import type { Db, ISODate } from '../domain/types';
import { ARM_ROUTINE_DAY_LABEL, ARM_ROUTINE_ITEMS, WAVE_LABEL } from '../domain/armRoutine';
import { prescriptionText, setArmRoutineActive, waveOf } from '../application/armRoutine';
import { fmtDateKo } from '../engine/dates';
import { ask, run, toast } from './store';
import { Btn, SectionTitle } from './components';

export const ArmRoutinePanel = ({ db, today }: { db: Db; today: ISODate }) => {
  const r = db.settings.armRoutine;
  if (!r) return null;
  const ref = today < r.start ? r.start : today;
  const { wave, cycle } = waveOf(r.start, ref);
  const toggle = async () => {
    if (r.active && !(await ask('팔씨름 루틴을 끕니다. 내일 이후 손대지 않은 루틴 세션은 지우고, 기록은 그대로 둡니다.', '끄기'))) return;
    const res = await run((d, ctx) => setArmRoutineActive(d, !r.active, ctx));
    if (res.ok) toast(r.active ? '팔씨름 루틴을 껐습니다' : '팔씨름 루틴을 켰습니다');
  };
  return (
    <>
      <SectionTitle>팔씨름 루틴</SectionTitle>
      <div className="rounded-xl bg-steel p-3">
        <p className="text-sm">
          {!r.active ? '꺼져 있습니다.' : today < r.start ? `${fmtDateKo(r.start)}부터 시작합니다. 첫 주는 시작 중량을 찾는 보정 주입니다.` : `${cycle}번째 파동 ${WAVE_LABEL[wave - 1]}`}
        </p>
        <p className="mt-1 text-[13px] leading-[1.5] text-dust">파워빌딩 뒤에 합니다. 주종목은 3주마다 반복을 줄이며 중량을 올리고(팔별 추정 1RM × %), 4주차에 새 1RM으로 다시 시작합니다. ARM SYSTEM 자료와 기록은 그대로 남아 있습니다.</p>
        {r.active && (
          <div className="mt-3 space-y-2.5">
            {[1, 2, 3, 4, 5].map((wd) => (
              <div key={wd}>
                <div className="text-[13px] font-bold">{ARM_ROUTINE_DAY_LABEL[wd]}</div>
                <ul className="mt-0.5 space-y-1 text-[13px]">
                  {ARM_ROUTINE_ITEMS.filter((i) => i.weekday === wd).map((i) => (
                    <li key={i.key} className="leading-[1.4]">
                      <span>{db.exercises[i.exerciseId]?.name ?? i.exerciseId}</span>
                      <span className="num block text-[13px] text-dust">{prescriptionText(i, wave)} · {i.rom}{i.execution.length ? `, ${i.execution.join(', ')}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        <Btn kind="quiet" className="mt-3 w-full" onClick={() => void toggle()}>{r.active ? '루틴 끄기' : '루틴 켜기'}</Btn>
      </div>
    </>
  );
};
