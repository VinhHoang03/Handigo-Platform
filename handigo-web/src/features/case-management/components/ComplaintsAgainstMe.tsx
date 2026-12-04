import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AsyncState } from "@/components/common/AsyncState";
import { Pagination } from "@/components/common/Pagination";
import { useToast } from "@/components/common/Toast";
import { getErrorMessage } from "@/utils/apiError";
import { caseManagementApi } from "../api/caseManagement.api";
import type { ComplaintAgainstMe } from "../types/caseManagement.types";
import { STATUS_LABELS } from "./caseStatusLabels.constants";
import { EvidenceImagePicker } from "./EvidenceImagePicker";

const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

const PENALTY_NAMES: Record<string, string> = {
  WARNING: "Cảnh cáo", TEMPORARY_SUSPEND: "Tạm khóa tài khoản", PERMANENT_BAN: "Khóa vĩnh viễn",
  RESTRICT_FEATURE: "Hạn chế tính năng", RESTRICT_ORDER_RECEIVING: "Hạn chế nhận đơn",
  RESTRICT_CHAT: "Hạn chế trò chuyện", RESTRICT_VOUCHER: "Hạn chế voucher",
};

function ImageLinks({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return <div className="flex flex-wrap gap-2">{urls.map((url, index) => <a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" className="rounded-lg border border-outline-variant px-3 py-2 text-xs font-semibold text-primary">Bằng chứng {index + 1}</a>)}</div>;
}

function ResponseForm({ complaintId, onSent }: { complaintId: string; onSent: () => Promise<void> }) {
  const { addToast } = useToast();
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || note.trim().length < 10) return;
    try {
      setBusy(true);
      const uploaded = await caseManagementApi.uploadImages(files);
      await caseManagementApi.respondComplaint(complaintId, note.trim(), uploaded.map(file => file.url));
      addToast("Đã gửi phản hồi khiếu nại.", "success");
      await onSent();
    } catch (error) {
      addToast(getErrorMessage(error, "Không thể gửi phản hồi."), "error");
    } finally { setBusy(false); }
  };
  return <form onSubmit={submit} className="space-y-3">
    <label className="block text-sm font-semibold">Nội dung phản hồi
      <textarea value={note} onChange={event => setNote(event.target.value)} required minLength={10} maxLength={3000} rows={3} disabled={busy} className="mt-2 w-full rounded-xl border border-outline-variant p-3 font-normal" />
    </label>
    <EvidenceImagePicker files={files} onChange={setFiles} disabled={busy} />
    <p className="text-xs text-on-surface-variant">Chỉ gửi được một lần.</p>
    <button type="submit" disabled={busy || note.trim().length < 10} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary disabled:opacity-40">{busy ? "Đang gửi..." : "Gửi phản hồi"}</button>
  </form>;
}

export function ComplaintsAgainstMe() {
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ComplaintAgainstMe[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const result = await caseManagementApi.complaintsAgainstMe({ page, limit: 5 });
      setItems(result.items);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Không thể tải khiếu nại về bạn."));
    } finally { setLoading(false); }
  }, [page]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  return <section className="space-y-3" aria-label="Khiếu nại về bạn">
    <h2 className="text-lg font-bold">Khiếu nại về bạn</h2>
    <AsyncState loading={loading} error={error} empty={!items.length} emptyMessage="Không có khiếu nại nào về bạn." onRetry={load}>
      <div className="grid gap-4">
        {items.map(item => <article key={item._id} className="space-y-3 rounded-2xl border border-outline-variant/40 bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">{item.title}</h3>
            <span className="rounded-full bg-surface-container px-3 py-1 text-xs font-bold">{STATUS_LABELS[item.status] || item.status}</span>
          </div>
          {item.order && <p className="text-xs text-on-surface-variant">Đơn {item.order.orderCode}</p>}
          <p className="whitespace-pre-wrap text-sm">{item.description}</p>
          <ImageLinks urls={item.evidenceUrls} />
          {item.penalty && <p className="rounded-xl bg-warning-container p-3 text-sm text-on-warning-container">Hình thức xử lý: <b>{PENALTY_NAMES[item.penalty.type] || item.penalty.type}</b>{item.penalty.endAt ? ` đến ${dateTime.format(new Date(item.penalty.endAt))}` : ""}</p>}
          {item.targetResponse ? <div className="space-y-2 rounded-xl bg-surface-container-low p-3 text-sm">
            <p><b>Phản hồi của bạn:</b> {item.targetResponse.note}</p>
            <ImageLinks urls={item.targetResponse.images} />
          </div> : item.canRespond ? <>
            <p className="text-sm font-semibold text-error">Hạn phản hồi: {dateTime.format(new Date(item.responseDueAt))}</p>
            <ResponseForm complaintId={item._id} onSent={load} />
          </> : <p className="text-sm text-on-surface-variant">Đã hết thời gian hoặc hồ sơ đã kết thúc, không thể phản hồi.</p>}
        </article>)}
      </div>
    </AsyncState>
    <Pagination page={page} totalPages={totalPages} onChange={setPage} />
  </section>;
}
