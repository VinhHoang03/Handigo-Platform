import type { LucideIcon } from "lucide-react";
/** Thẻ số liệu nhỏ dùng lại giữa các trang admin (cấu hình hệ thống, khuyến mãi...). */
export function StatCard({
  icon: Icon,
  label,
  value,
  description,
}: {
  icon: LucideIcon;
  label: string;
  value: number | string;
  description?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon aria-hidden="true" size={22} className="block leading-none" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-on-surface-variant">{label}</p>
        <p className="break-words text-headline-md font-bold tabular-nums">{value}</p>
        {description && <p className="text-xs text-on-surface-variant">{description}</p>}
      </div>
    </div>
  );
}
