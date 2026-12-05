import { useEffect, useState } from "react";
import { FileText, RefreshCw, Upload } from "lucide-react";
import { AsyncState } from "@/components/common/AsyncState";
import { Modal } from "@/components/common/Modal";
import { useToast } from "@/components/common/Toast";
import { adminKnowledgeApi, knowledgeTopicLabels, type KnowledgeDocument, type KnowledgePage } from "../../api/adminKnowledge.api";
import { KnowledgeUploadModal } from "./KnowledgeUploadModal";
import { getErrorMessage } from "./system-config-format";

const statuses: Record<KnowledgeDocument["status"], string> = {
  pending: "Đang chờ xử lý",
  running: "Đang lập chỉ mục",
  ready: "Đã công bố",
  failed: "Lập chỉ mục thất bại",
  superseded: "Đã có bản thay thế",
  revoked: "Đã thu hồi",
  unindexed: "Chưa lập chỉ mục cho cấu hình hiện tại",
};

export function KnowledgeSettings() {
  const { addToast } = useToast();
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{ page: number; data?: KnowledgePage; error?: string }>();
  const [upload, setUpload] = useState<{ document?: KnowledgeDocument }>();
  const [confirmation, setConfirmation] = useState<KnowledgeDocument | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const current = result?.page === page ? result : undefined;
  const data = current?.data;
  const enabled = data?.enabled === true;
  const reload = () => setRefresh((value) => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function load() {
      try {
        const response = await adminKnowledgeApi.list(page, controller.signal);
        if (controller.signal.aborted) return;
        setResult({ page, data: response });
        if (response.enabled && response.items.some(({ status }) => status === "pending" || status === "running")) {
          timer = window.setTimeout(() => void load(), 5000);
        }
      } catch (error) {
        if (!controller.signal.aborted) setResult({ page, error: getErrorMessage(error) });
      }
    }
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [page, refresh]);

  const update = async (id: string, action: "retry" | "revoke") => {
    if (working) return;
    setWorking(id);
    setActionError("");
    try {
      await adminKnowledgeApi[action](id);
      addToast(action === "retry" ? "Đã đưa tài liệu vào hàng đợi xử lý lại." : "Đã thu hồi tài liệu.", "success");
      setConfirmation(null);
      reload();
    } catch (error) {
      if (action === "revoke") setActionError(getErrorMessage(error));
      else addToast(getErrorMessage(error), "error");
    } finally {
      setWorking(null);
    }
  };

  return (
    <section aria-labelledby="ai-knowledge-title" className="min-w-0 space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ai-knowledge-title" className="text-lg font-bold">Kho kiến thức AI</h2>
          <p className="text-sm text-on-surface-variant">Tài liệu chính sách, hướng dẫn và tư vấn sửa chữa cho trợ lý đặt dịch vụ.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={reload}>
            <RefreshCw aria-hidden="true" size={16} /> Làm mới
          </button>
          <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => setUpload({})} disabled={!data}>
            <Upload aria-hidden="true" size={16} /> Tải tài liệu
          </button>
        </div>
      </header>
      {data && !enabled && (
        <p className="rounded-lg bg-surface-container-low p-3 text-sm text-on-surface-variant">
          Kho kiến thức AI đang tắt. Bạn có thể xem trước tài liệu và công bố khi kho được bật trên máy chủ.
        </p>
      )}
      <AsyncState loading={!current} error={current?.error} empty={Boolean(data && !data.items.length)}
        emptyMessage="Chưa có tài liệu nào được gửi công bố." onRetry={reload}>
        <ul className="divide-y divide-outline-variant/25 rounded-xl border border-outline-variant/25">
          {data?.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <FileText aria-hidden="true" className="shrink-0 text-on-surface-variant" size={20} />
              <div className="min-w-[9rem] flex-1">
                <p className="break-words font-medium">{item.title}</p>
                <p className="break-words text-sm text-on-surface-variant">
                  {[item.topic && knowledgeTopicLabels[item.topic], item.filename].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="text-sm">
                <span className={item.status === "failed" ? "text-error" : "text-on-surface-variant"}>{statuses[item.status]}</span>
                {item.published && item.status !== "ready" && <p className="text-xs text-on-surface-variant">Bản trước đang công bố</p>}
              </div>
              {item.status !== "revoked" && (
                <div className="ml-auto flex flex-wrap gap-2">
                  {item.status === "failed" && <button type="button" className="btn-secondary" disabled={Boolean(working) || !enabled}
                    onClick={() => void update(item.id, "retry")}>Thử lại</button>}
                  <button type="button" className="btn-secondary" disabled={Boolean(working)}
                    onClick={() => setUpload({ document: item })}>Thay tệp</button>
                  <button type="button" className="btn-secondary text-error" disabled={Boolean(working)} onClick={() => {
                    setActionError("");
                    setConfirmation(item);
                  }}>Thu hồi</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </AsyncState>
      {data && (page > 1 || data.totalPages > 1) && (
        <nav aria-label="Trang tài liệu" className="flex flex-wrap items-center justify-end gap-3 text-sm">
          <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button>
          <span>Trang {page} / {data.totalPages}</span>
          <button type="button" className="btn-secondary" disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>Trang sau</button>
        </nav>
      )}
      {upload && (
        <KnowledgeUploadModal document={upload.document} enabled={enabled} onClose={() => setUpload(undefined)} onPublish={() => {
          setUpload(undefined);
          setPage(1);
          reload();
          addToast("Đã gửi tài liệu để lập chỉ mục.", "success");
        }} />
      )}
      {confirmation && (
        <Modal open title="Thu hồi tài liệu" danger onClose={() => { if (!working) setConfirmation(null); }}>
          <div className="space-y-4">
            <p>Trợ lý sẽ ngừng tra cứu tài liệu <strong>{confirmation.title}</strong> sau khi thu hồi.</p>
            {actionError && <p role="alert" className="text-sm text-error">{actionError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" disabled={Boolean(working)} onClick={() => setConfirmation(null)}>Hủy</button>
              <button type="button" className="btn-primary" disabled={Boolean(working)} onClick={() => void update(confirmation.id, "revoke")}>
                {working ? "Đang thu hồi…" : "Xác nhận thu hồi"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
