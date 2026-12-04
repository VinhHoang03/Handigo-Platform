import type { NewsStatusFilter } from "./news-status-filter";

interface NewsStatusTabsProps {
  value: NewsStatusFilter;
  onChange: (value: NewsStatusFilter) => void;
  counts: { total: number; published: number; drafts: number };
}

/** Bộ lọc trạng thái kiêm bộ đếm: thay cho thẻ thống kê và ô select cũ. */
export function NewsStatusTabs({ value, onChange, counts }: NewsStatusTabsProps) {
  const tabs: Array<{ value: NewsStatusFilter; label: string; count: number }> = [
    { value: "all", label: "Tất cả", count: counts.total },
    { value: "published", label: "Đã xuất bản", count: counts.published },
    { value: "draft", label: "Bản nháp", count: counts.drafts },
  ];

  return (
    <div role="group" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-2">
      {tabs.map((tab) => {
        const active = value === tab.value;
        return (
          <button
            key={tab.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(tab.value)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 ${
              active
                ? "border-primary bg-primary text-on-primary"
                : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low"
            }`}
          >
            {tab.label}
            <span
              className={`min-w-6 rounded-full px-2 py-0.5 text-center text-xs tabular-nums ${
                active ? "bg-white/20 text-on-primary" : "bg-surface-container-high text-on-surface-variant"
              }`}
            >
              {tab.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
