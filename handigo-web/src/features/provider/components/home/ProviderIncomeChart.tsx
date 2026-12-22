import type { useProviderRevenue } from "./useProviderRevenue";
import { ProviderRevenueChart } from "./ProviderRevenueChart";

export function ProviderIncomeChart({ data }: { data: ReturnType<typeof useProviderRevenue> }) {
  return (
    <ProviderRevenueChart
      revenuePeriod={data.revenuePeriod}
      onPeriodChange={data.setRevenuePeriod}
      revenueWeek={data.revenueWeek}
      onWeekChange={data.setRevenueWeek}
      revenueMonth={data.revenueMonth}
      onMonthChange={data.setRevenueMonth}
      revenueYear={data.revenueYear}
      onYearChange={data.setRevenueYear}
      customRevenueRange={data.customRevenueRange}
      onCustomRangeApply={data.applyCustomRevenueRange}
      isLoadingEarnings={data.isLoadingEarnings}
      earningsError={data.earningsError}
      revenueChart={data.revenueChart}
      revenueTotal={data.revenueTotal}
      grossRevenue={data.grossRevenue}
      revenueLabel={data.revenueRange.label}
    />
  );
}
