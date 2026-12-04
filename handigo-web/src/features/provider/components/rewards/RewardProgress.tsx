import { Circle, CircleCheck, CircleDot, CircleX, Info } from 'lucide-react';
import type { ProviderRewardWeek } from '../../types/providerRewards.types';
import { formatRewardMoney, formatRewardNumber, getRewardHeadline, getRewardNotice, getRewardProgress } from '../../utils/providerRewards';

/** Tiêu điểm, thang mốc và điều kiện của một tuần; dùng chung cho thẻ ở Ví và ngăn chi tiết. */
export function RewardProgress({ week }: { week: ProviderRewardWeek }) {
  const headline = getRewardHeadline(week);
  const notice = getRewardNotice(week);
  const summary = week.summary;
  const next = summary ? getRewardProgress(week.milestones, summary.diamonds).next : undefined;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-2xl font-bold tabular-nums text-on-surface">{headline.title}</p>
        {headline.detail && <p className="mt-1 text-on-surface-variant">{headline.detail}</p>}
      </div>

      {notice && (
        <p className="flex gap-2 rounded-lg bg-surface-container-low p-3 text-sm text-on-surface">
          <Info aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-primary" />
          {notice}
        </p>
      )}

      <ol aria-label="Mốc thưởng cộng dồn theo tuần" className="space-y-1">
        {[...week.milestones].reverse().map((milestone) => {
          const reached = !!summary && summary.diamonds >= milestone.diamonds;
          const isNext = week.status === 'open' && next?.diamonds === milestone.diamonds;
          const Icon = reached ? CircleCheck : isNext ? CircleDot : Circle;
          return (
            <li key={milestone.diamonds} className={`flex items-start gap-3 rounded-lg px-3 py-2 ${isNext ? 'bg-primary/10' : ''}`}>
              <Icon aria-hidden="true" size={20} className={`mt-0.5 shrink-0 ${reached ? 'text-success' : isNext ? 'text-primary' : 'text-on-surface-variant'}`} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold tabular-nums text-on-surface">{formatRewardNumber(milestone.diamonds)} kim cương</p>
                {reached && <p className="text-sm text-success">Đã đạt</p>}
                {isNext && summary && <p className="text-sm text-primary">Bạn đang có {formatRewardNumber(summary.diamonds)}</p>}
              </div>
              <p className="shrink-0 whitespace-nowrap font-semibold tabular-nums text-on-surface">+{formatRewardMoney(milestone.amount)}</p>
            </li>
          );
        })}
      </ol>

      {summary && (
        <div className="border-t border-outline-variant/40 pt-4">
          <h3 className={`font-semibold ${summary.eligible ? 'text-success' : 'text-warning'}`}>
            {summary.eligible ? 'Đủ điều kiện nhận thưởng' : 'Chưa đủ điều kiện nhận thưởng'}
          </h3>
          <ul className="mt-3 space-y-3 text-sm">
            <Condition label="Hoàn thành đơn" target="Cần từ 90%" value={summary.completionRate} unit="%" met={summary.completionMet} />
            <Condition label="Hủy đơn" target="Tối đa 10%" value={summary.cancellationRate} unit="%" met={summary.cancellationMet} />
            <Condition label="Đánh giá" target="Cần từ 4,8 sao" value={summary.averageRating} unit=" sao" met={summary.ratingMet} />
          </ul>
          <p className="mt-4 flex justify-between gap-3 text-on-surface">
            <span>{week.status === 'settled' ? 'Thưởng đã chốt' : 'Thưởng tạm tính'}</span>
            <strong className="tabular-nums">{formatRewardMoney(summary.amount)}</strong>
          </p>
        </div>
      )}
    </div>
  );
}

function Condition({ label, target, value, unit, met }: { label: string; target: string; value: number | null; unit: string; met: boolean }) {
  const Icon = met ? CircleCheck : CircleX;
  return (
    <li className="flex items-start gap-2">
      <Icon aria-hidden="true" size={18} className={`mt-0.5 shrink-0 ${met ? 'text-success' : 'text-warning'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-on-surface">{label}</span>
        <span className="block text-xs text-on-surface-variant">{target}</span>
        <span className="sr-only">{met ? 'Đạt' : 'Chưa đạt'}</span>
      </span>
      <span className={`shrink-0 whitespace-nowrap tabular-nums ${value === null ? 'text-on-surface-variant' : 'font-semibold text-on-surface'}`}>
        {value === null ? 'Chưa có' : `${formatRewardNumber(value)}${unit}`}
      </span>
    </li>
  );
}
