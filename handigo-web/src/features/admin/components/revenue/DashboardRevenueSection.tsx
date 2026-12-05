import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLocation } from "react-router-dom";
import { previousRevenueRange } from "./revenue-period";
import { RevenueOperationsInsights } from "./RevenueOperationsInsights";
import type { RevenueQuery } from "../../types/adminRevenue.types";
import type { AdminProviderAnalytics } from "../../types/adminOperations.types";

export function DashboardRevenueSection({ range, providers, refreshToken }: { range: RevenueQuery; providers?: AdminProviderAnalytics; refreshToken?: unknown }) {
  const { hash } = useLocation();
  const sectionRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(hash === "#admin-revenue");
  const [seenHash, setSeenHash] = useState(hash);
  if (hash !== seenHash) {
    setSeenHash(hash);
    if (hash === "#admin-revenue") setOpen(true);
  }

  useEffect(() => {
    if (hash === "#admin-revenue") sectionRef.current?.scrollIntoView({ block: "start" });
  }, [hash]);

  return (
    <section ref={sectionRef} id="admin-revenue" aria-label="Phân tích doanh thu và dòng tiền" className="min-w-0 scroll-mt-28 space-y-5">
      <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest px-5 py-3 text-left hover:border-primary focus-visible:outline-2 focus-visible:outline-primary">
        <span>
          <span className="block text-title-lg font-bold text-on-surface">Phân tích doanh thu và dòng tiền</span>
          <span className="block text-sm text-on-surface-variant">Doanh thu theo dịch vụ, xếp hạng thợ, cảnh báo và kênh thanh toán</span>
        </span>
        <ChevronDown aria-hidden="true" size={22} className={`shrink-0 text-primary transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <RevenueOperationsInsights refreshToken={refreshToken} range={range} providers={providers} monthly={previousRevenueRange(range).monthly} />}
    </section>
  );
}
