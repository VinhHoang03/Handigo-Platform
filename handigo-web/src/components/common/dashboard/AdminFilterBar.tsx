import { useId, useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

interface AdminFilterBarProps {
  label?: string;
  search: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  activeCount: number;
  children: ReactNode;
  fieldsClassName?: string;
}

export function AdminFilterBar({
  label = "Tìm kiếm và bộ lọc",
  search, actions, footer, activeCount, children,
  fieldsClassName = "sm:grid-cols-2 lg:grid-cols-3",
}: AdminFilterBarProps) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();

  return (
    <section aria-label={label} className="application-filters min-w-0 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest">
      <div className="flex flex-wrap items-end gap-2 p-3 sm:gap-3">
        <div className="min-w-0 flex-[1_1_12rem]">{search}</div>
        <button type="button" aria-expanded={expanded} aria-controls={panelId}
          onClick={() => setExpanded((current) => !current)}
          className="group inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-outline-variant px-3 text-sm font-semibold text-on-surface hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary aria-expanded:border-primary/40 aria-expanded:bg-primary/8 aria-expanded:text-primary">
          <SlidersHorizontal size={16} aria-hidden="true" />
          Bộ lọc
          {activeCount > 0 && (
            <span aria-label={`${activeCount} bộ lọc đang áp dụng`} className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary/10 px-1 text-xs font-bold tabular-nums text-primary">
              {activeCount}
            </span>
          )}
          <ChevronDown size={15} aria-hidden="true" className="group-aria-expanded:rotate-180" />
        </button>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div id={panelId} hidden={!expanded}>
        <div className={`grid min-w-0 gap-3 border-t border-outline-variant/40 bg-surface-container-low/50 p-3 sm:p-4 ${fieldsClassName}`}>
          {children}
        </div>
      </div>
      {footer && <div className="border-t border-outline-variant/40 px-3 py-2.5">{footer}</div>}
    </section>
  );
}
