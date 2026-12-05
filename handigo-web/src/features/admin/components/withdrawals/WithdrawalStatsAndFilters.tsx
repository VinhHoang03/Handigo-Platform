import { Banknote, ListChecks } from "lucide-react";
import { StatCard } from "../shared/StatCard";
import { TableToolbar } from "@/components/common/dashboard/TableToolbar";
import type { WithdrawalStatus } from "../../types/admin.types";
import { withdrawalFilterOptions } from "./withdrawal-table-columns";

interface WithdrawalStatsAndFiltersProps {
  stats: Array<{ label: string; value: string }>;
  /** Giá trị hiện tại từ `AdminQuery.status` (`string`) — so khớp với `option.value` khi render. */
  statusValue: string;
  onStatusChange: (value: WithdrawalStatus | "") => void;
}

/** Ô thống kê + bộ lọc trạng thái, tách khỏi trang để giữ dưới 200 dòng. */
export function WithdrawalStatsAndFilters({
  stats,
  statusValue,
  onStatusChange,
}: WithdrawalStatsAndFiltersProps) {
  return (
    <>
      <section className="grid gap-3 sm:grid-cols-2">
        {stats.map((item, index) => (
          <StatCard key={item.label} icon={index === 0 ? ListChecks : Banknote} label={item.label} value={item.value} />
        ))}
      </section>

      <TableToolbar
        filters={
          <div className="flex flex-wrap gap-2">
            {withdrawalFilterOptions.map((option) => {
              const active = statusValue === option.value;
              return (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => onStatusChange(option.value)}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    active
                      ? "bg-primary text-on-primary shadow-[0_8px_18px_rgba(53,37,205,0.18)]"
                      : "border border-outline-variant bg-surface text-on-surface-variant hover:bg-surface-container-low hover:text-primary"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        }
      />
    </>
  );
}
