import { useState } from 'react';
import { Gem } from 'lucide-react';
import { providerRewardsApi } from '../../api/providerRewards.api';
import { useRewardRead, useRewardSync } from '../../hooks/useProviderRewards';
import { formatRewardDay, formatRewardRange, shiftRewardDay } from '../../utils/providerRewards';
import { ProviderRewardDrawer } from './ProviderRewardDrawer';
import { RewardProgress } from './RewardProgress';
import { RewardError, RewardLoading } from './RewardStates';

const readCurrentWeek = () => providerRewardsApi.week();

export function ProviderRewardCard() {
  const version = useRewardSync();
  const { data: week, loading, failed, reload } = useRewardRead(readCurrentWeek, version);
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby="provider-reward-title" className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-5 shadow-sm">
      <div className="mb-4 flex items-start gap-3">
        <Gem aria-hidden="true" size={24} className="mt-0.5 shrink-0 text-primary" />
        <div>
          <h2 id="provider-reward-title" className="text-title-lg font-bold text-on-surface">Thưởng tuần</h2>
          {week && <p className="text-sm tabular-nums text-on-surface-variant">{formatRewardRange(week.weekStart)}</p>}
        </div>
      </div>

      {loading && <RewardLoading />}
      {failed && <RewardError message="Không tải được dữ liệu thưởng tuần." onRetry={reload} />}
      {week && (
        <>
          <RewardProgress week={week} />
          <p className="mt-3 text-sm text-on-surface-variant">
            Chốt lúc 00:00 Thứ Hai, {formatRewardDay(shiftRewardDay(week.weekStart, 7))}.
          </p>
        </>
      )}

      <button type="button" onClick={() => setOpen(true)} className="mt-4 w-full rounded-lg border border-primary px-4 py-2.5 font-semibold text-primary hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        Xem chi tiết thưởng
      </button>

      {open && <ProviderRewardDrawer version={version} onClose={() => setOpen(false)} />}
    </section>
  );
}
