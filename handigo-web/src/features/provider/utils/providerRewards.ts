import type { ProviderRewardMilestone, ProviderRewardWeek } from '../types/providerRewards.types';

const dayMs = 86_400_000;
const vietnamOffsetMs = 7 * 3_600_000;
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export const formatRewardNumber = (value: number) => numberFormat.format(value);
export const formatRewardMoney = (value: number) => `${numberFormat.format(value)} ₫`;

const dateFromKey = (key: string) => new Date(`${key}T00:00:00Z`);
const keyFromDate = (date: Date) => date.toISOString().slice(0, 10);

const mondayOf = (date: Date) =>
  keyFromDate(new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * dayMs));

/** Thứ Hai (YYYY-MM-DD) của tuần chứa thời điểm đã cho, tính theo giờ Việt Nam. */
export const rewardWeekOf = (now: Date) => mondayOf(new Date(now.getTime() + vietnamOffsetMs));

/** Thứ Hai của tuần chứa ngày người dùng chọn (YYYY-MM-DD). */
export const rewardWeekOfDay = (day: string) => mondayOf(dateFromKey(day));

export const shiftRewardDay = (key: string, days: number) =>
  keyFromDate(new Date(dateFromKey(key).getTime() + days * dayMs));

export function formatRewardDay(key: string, withYear = false) {
  const [year, month, day] = key.split('-');
  return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

export const formatRewardRange = (weekStart: string, withYear = false) =>
  `${formatRewardDay(weekStart, withYear)} – ${formatRewardDay(shiftRewardDay(weekStart, 6), withYear)}`;

export function getRewardProgress(milestones: ProviderRewardMilestone[], diamonds: number) {
  const next = milestones.find((milestone) => diamonds < milestone.diamonds);
  return {
    next,
    remaining: next ? next.diamonds - diamonds : 0,
    reached: milestones.filter((milestone) => diamonds >= milestone.diamonds).length,
  };
}

/** Dòng tiêu điểm: còn bao nhiêu kim cương tới mốc tiền. Chỉ dùng chữ "nhận thêm" khi chương trình đang áp dụng. */
export function getRewardHeadline(week: ProviderRewardWeek) {
  if (!week.summary || !week.milestones.length) {
    return { title: 'Chưa có dữ liệu thưởng', detail: '' };
  }
  const { next, remaining } = getRewardProgress(week.milestones, week.summary.diamonds);
  if (!next) {
    return { title: 'Đã đạt mốc cao nhất', detail: `Bạn có ${formatRewardNumber(week.summary.diamonds)} kim cương.` };
  }
  if (week.status !== 'open') {
    return { title: `${formatRewardNumber(week.summary.diamonds)} kim cương`, detail: `Chưa đạt mốc ${next.diamonds}.` };
  }
  return {
    title: `Còn ${formatRewardNumber(remaining)} kim cương`,
    detail: week.programActive
      ? `để nhận thêm +${formatRewardMoney(next.amount)}`
      : `để đạt mốc thưởng ${formatRewardMoney(next.amount)}`,
  };
}

export function getRewardNotice(week: ProviderRewardWeek): string {
  const summary = week.summary;
  if (week.status === 'inactive') return 'Tuần này chưa áp dụng chương trình thưởng.';
  if (week.status === 'pending') return 'Đang chờ chốt thưởng.';
  if (week.status === 'settled') {
    if (summary && summary.amount > 0) return `Đã cộng ${formatRewardMoney(summary.amount)} vào Ví Handigo.`;
    if (summary && !summary.eligible) return 'Tuần này chưa đủ điều kiện nhận thưởng.';
    return 'Tuần này chưa đạt mốc thưởng.';
  }
  if (!week.programActive) return 'Chương trình thưởng chưa áp dụng, tiến độ chỉ để tham khảo.';
  return '';
}
