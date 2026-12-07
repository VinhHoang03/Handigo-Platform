import { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { providerRewardsApi } from '../../api/providerRewards.api';
import { useRewardRead } from '../../hooks/useProviderRewards';
import { formatRewardRange, rewardWeekOf, rewardWeekOfDay, shiftRewardDay } from '../../utils/providerRewards';
import { RewardHistory } from './RewardHistory';
import { RewardPolicy } from './RewardPolicy';
import { RewardProgress } from './RewardProgress';
import { RewardError, RewardLoading } from './RewardStates';

const controlClass = 'rounded-lg border border-outline-variant bg-surface-container-lowest focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40';

export function ProviderRewardDrawer({ version, onClose }: { version: number; onClose: () => void }) {
  const currentWeek = rewardWeekOf(new Date());
  const [selected, setSelected] = useState<string>();
  const weekStart = selected ?? currentWeek;
  const read = useCallback(() => providerRewardsApi.week(selected), [selected]);
  const { data: week, loading, failed, reload } = useRewardRead(read, version);
  const select = (next: string) => setSelected(next >= currentWeek ? undefined : next);

  return (
    <Modal open title="Chi tiết thưởng tuần" onClose={onClose} placement="side" size="sm">
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Tuần trước" onClick={() => select(shiftRewardDay(weekStart, -7))} className={`${controlClass} grid h-10 w-10 shrink-0 place-items-center`}>
              <ChevronLeft aria-hidden="true" size={20} />
            </button>
            <p aria-live="polite" className="flex-1 text-center font-semibold tabular-nums text-on-surface">{formatRewardRange(weekStart, true)}</p>
            <button type="button" aria-label="Tuần sau" disabled={!selected} onClick={() => select(shiftRewardDay(weekStart, 7))} className={`${controlClass} grid h-10 w-10 shrink-0 place-items-center`}>
              <ChevronRight aria-hidden="true" size={20} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-on-surface-variant">
              Chọn ngày
              <input type="date" min="2020-01-06" max={shiftRewardDay(currentWeek, 6)} value={weekStart} onChange={(event) => event.target.value && select(rewardWeekOfDay(event.target.value))} className={`${controlClass} px-3 py-2 text-on-surface`} />
            </label>
            <button type="button" disabled={!selected} onClick={() => setSelected(undefined)} className={`${controlClass} px-3 py-2 text-sm font-semibold text-primary`}>
              Về tuần này
            </button>
          </div>
        </div>

        {loading && <RewardLoading />}
        {failed && <RewardError message="Không tải được dữ liệu thưởng tuần." onRetry={reload} />}
        {week && <RewardProgress week={week} />}

        <RewardHistory version={version} />
        <RewardPolicy />
      </div>
    </Modal>
  );
}
