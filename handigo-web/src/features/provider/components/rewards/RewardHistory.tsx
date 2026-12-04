import { useCallback, useState } from 'react';
import { providerRewardsApi } from '../../api/providerRewards.api';
import { useRewardRead } from '../../hooks/useProviderRewards';
import { formatRewardMoney, formatRewardNumber, formatRewardRange } from '../../utils/providerRewards';
import { RewardError, RewardLoading } from './RewardStates';

export function RewardHistory({ version }: { version: number }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const before = cursors.at(-1);
  const read = useCallback(() => providerRewardsApi.history(before), [before]);
  const { data, loading, failed, reload } = useRewardRead(read, version);
  const buttonClass = 'rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/10';

  return (
    <section className="border-t border-outline-variant/40 pt-5">
      <h3 className="text-title-lg font-bold text-on-surface">Lịch sử thưởng</h3>
      <div className="mt-3">
        {loading && <RewardLoading />}
        {failed && <RewardError message="Không tải được lịch sử thưởng." onRetry={reload} />}
        {data && !data.items.length && <p className="text-sm text-on-surface-variant">Chưa có tuần thưởng nào được chốt.</p>}
        {!!data?.items.length && (
          <ul className="divide-y divide-outline-variant/30">
            {data.items.map(({ weekStart, summary }) => (
              <li key={weekStart} className="py-3">
                <p className="font-semibold tabular-nums text-on-surface">{formatRewardRange(weekStart, true)}</p>
                <p className="text-sm text-on-surface-variant">
                  {formatRewardNumber(summary.diamonds)} kim cương · {summary.amount > 0
                    ? `Đã cộng ${formatRewardMoney(summary.amount)} vào ví`
                    : summary.eligible ? 'Chưa đạt mốc' : 'Chưa đủ điều kiện'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex justify-end gap-2">
        {cursors.length > 0 && <button type="button" className={buttonClass} onClick={() => setCursors(cursors.slice(0, -1))}>Trang trước</button>}
        {data?.nextBefore && <button type="button" className={buttonClass} onClick={() => setCursors([...cursors, data.nextBefore!])}>Trang sau</button>}
      </div>
    </section>
  );
}
