import { DashboardShell } from "@/components/common/DashboardShell";
import { useAuthStore } from "@/features/auth/store/auth.store";
import { ProviderHomeHeader } from "../components/home/ProviderHomeHeader";
import { ProviderHomeStats } from "../components/home/ProviderHomeStats";
import { ProviderRevenueChart } from "../components/home/ProviderRevenueChart";
import { ProviderRecentBookings } from "../components/home/ProviderRecentBookings";
import { ProviderTodaySchedule } from "../components/home/ProviderTodaySchedule";
import { useProviderHomeData } from "../components/home/useProviderHomeData";
import { ProviderWorkingAreaSection } from "../components/ProviderWorkingAreaSection";

const ProviderHomePage = () => {
  const user = useAuthStore((state) => state.user);
  const data = useProviderHomeData();

  return (
    <DashboardShell role="PROVIDER">
      <div className="space-y-gutter">
        <ProviderHomeHeader
          fullName={user?.fullName?.trim() || "bạn"}
          activeOrders={data.activeOrders}
        />

        <ProviderHomeStats
          totalOrders={data.totalOrders}
          activeOrders={data.activeOrders}
          monthlyIncome={data.monthlyIncome}
          isLoadingIncome={data.isLoadingIncome}
          incomeError={data.incomeError}
          isLoadingOrders={data.isLoadingSchedule}
          isLoadingActiveOrders={data.isLoadingActiveOrders}
          rating={data.rating}
        />

        <section className="grid grid-cols-1 gap-gutter lg:grid-cols-12">
          <div className="space-y-gutter lg:col-span-8">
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

            <ProviderRecentBookings
              recentOrders={data.recentOrders}
              isLoadingOrders={data.isLoadingOrders}
              ordersError={data.ordersError}
            />
          </div>

          <div className="space-y-gutter lg:col-span-4">
            <ProviderTodaySchedule
              todaySchedule={data.todaySchedule}
              isLoadingSchedule={data.isLoadingSchedule}
              scheduleError={data.scheduleError}
            />
            <ProviderWorkingAreaSection />
          </div>
        </section>
      </div>
    </DashboardShell>
  );
};

export default ProviderHomePage;
