import { readableText } from "./assessmentPresentation";
import { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Pagination } from "@/components/common/Pagination";
import { adminAI } from "./adminAI.api";
import { assessmentTitle, statusLabels, type Assessment, type Feature, type Policy } from "./adminAI.types";
import { AssessmentResult } from "./AssessmentResult";

export function AutomaticReviewResults({ feature, onOpenSource }: { feature: Feature; onOpenSource?(): void }) {
  const [items, setItems] = useState<Assessment[]>([]);
  const [policies, setPolicies] = useState<Partial<Record<string, Policy>>>({});
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const statusId = useId();
  useEffect(() => {
    let active = true;
    const load = () => {
      void adminAI.list(feature, page, status).then(result => {
        if (active) { setItems(result.items); setPages(result.totalPages); setError(""); }
      }).catch(() => { if (active) setError("Không tải được kết quả. Vui lòng thử lại."); })
        .finally(() => { if (active) setLoading(false); });
    };
    load();
    const timer = window.setInterval(load, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [feature, page, status, refresh]);

  return <section aria-label="Kết quả tự động hóa" className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-sm font-semibold">Lịch sử xử lý</h3>
      <label htmlFor={statusId} className="sr-only">Trạng thái kết quả</label>
      <select id={statusId} value={status} className="min-h-11 rounded-xl border border-outline-variant bg-surface px-3 text-sm" onChange={event => { setStatus(event.target.value); setPage(1); setItems([]); setLoading(true); }}>
        <option value="">Tất cả trạng thái</option>
        {["queued", "running", "retry", "completed", "manual", "stale", "error"].map(key => <option key={key} value={key}>{statusLabels[key]}</option>)}
      </select>
    </div>
    {loading && <p role="status">Đang tải kết quả…</p>}
    {error && <div role="alert" className="text-sm text-error"><p>{error}</p><button type="button" className="min-h-11 font-semibold underline" onClick={() => { setLoading(true); setRefresh(value => value + 1); }}>Thử lại</button></div>}
    {!loading && !error && !items.length && <p className="rounded-xl border border-dashed border-outline-variant p-6 text-center text-sm text-on-surface-variant">{status ? "Không có kết quả ở trạng thái này." : "Chưa có lượt xử lý. Bạn có thể bắt đầu ở mục Chạy thử."}</p>}
    {!loading && !!items.length && <div className="space-y-2">
      {items.map(item => <details key={item._id} className="group/result rounded-xl border border-outline-variant bg-surface-container-lowest" onToggle={event => {
        if (event.target !== event.currentTarget || !event.currentTarget.open || policies[item._id] || item.feature === "complaint_summary") return;
        void adminAI.detail(item._id).then(({ policy }) => {
          if (policy) setPolicies(current => ({ ...current, [item._id]: policy }));
        }).catch(() => {});
      }}>
        <summary className="flex cursor-pointer list-none items-start gap-3 rounded-lg p-3 hover:bg-surface-container-low focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:p-4 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className={`block wrap-anywhere text-sm font-semibold ${item.status === "error" ? "text-error" : ["manual", "stale"].includes(item.status) ? "text-warning" : "text-on-surface"}`}>{assessmentTitle(item)}</span>
            <span className="mt-1 block text-xs text-on-surface-variant">{item.preview ? "Chạy thử" : "Tự động"} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("vi-VN")}</time></span>
            {(item.output?.summary || item.error) && <span className="mt-2 line-clamp-1 wrap-anywhere text-sm text-on-surface-variant group-open/result:hidden">{readableText(item.output?.summary || item.error || "")}</span>}
          </span>
          <ChevronDown size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-on-surface-variant group-open/result:rotate-180" />
        </summary>
        <div className="border-t border-outline-variant/45 p-3 text-sm sm:p-4"><AssessmentResult item={policies[item._id] ? { ...item, policy: policies[item._id] } : item} inResultList onOpenSource={onOpenSource} /></div>
      </details>)}
    </div>}
    {!loading && !error && <Pagination page={page} totalPages={pages} onChange={value => { setPage(value); setItems([]); setLoading(true); }} />}
  </section>;
}
