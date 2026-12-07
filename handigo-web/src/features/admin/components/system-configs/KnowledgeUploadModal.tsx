import { useState, type FormEvent } from "react";
import { Modal } from "@/components/common/Modal";
import { adminKnowledgeApi, knowledgeTopicLabels, type KnowledgeDocument, type KnowledgePreview, type KnowledgeTopic } from "../../api/adminKnowledge.api";
import { getErrorMessage } from "./system-config-format";

export function KnowledgeUploadModal({ document, enabled, onClose, onPublish }: {
  document?: KnowledgeDocument;
  enabled: boolean;
  onClose: () => void;
  onPublish: () => void;
}) {
  const [title, setTitle] = useState(document?.title ?? "");
  const [topic, setTopic] = useState<KnowledgeTopic>(document?.topic ?? "booking");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<KnowledgePreview | null>(null);
  const [error, setError] = useState("");
  const [actionInProgress, setActionInProgress] = useState<"preview" | "publish" | null>(null);
  const busy = actionInProgress !== null;
  const canSubmit = Boolean(file && title.trim()) && !busy;

  const runAction = async (action: "preview" | "publish") => {
    if (!canSubmit || !file || (action === "publish" && !enabled)) return;
    setActionInProgress(action);
    setError("");
    let prepared = preview;
    try {
      prepared ??= await adminKnowledgeApi.preview(file, title, topic, document?.id);
      if (action === "preview") {
        setPreview(prepared);
      } else {
        await adminKnowledgeApi.publish(prepared.previewId);
        onPublish();
      }
    } catch (err) {
      if (prepared) setPreview(prepared);
      setError(getErrorMessage(err));
    } finally {
      setActionInProgress(null);
    }
  };

  const submitPreview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!preview) void runAction("preview");
  };

  return (
    <Modal open title={preview ? "Xem trước nội dung" : document ? "Tải bản thay thế" : "Tải tài liệu"}
      onClose={() => { if (!busy) onClose(); }} closeOnEsc={!busy} closeOnOverlayClick={!busy}>
      <form onSubmit={submitPreview} className="space-y-4">
        {preview ? (
          <>
            <div>
              <p className="font-semibold">{preview.title}</p>
              <p className="break-words text-sm text-on-surface-variant">
                {knowledgeTopicLabels[preview.topic]} · {preview.filename}{preview.usedOcr ? " · Có nhận dạng OCR" : ""}
              </p>
            </div>
            <div tabIndex={0} role="region" aria-label="Văn bản được trích xuất"
              className="max-h-[45dvh] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-container-low p-4 text-sm leading-relaxed">
              {preview.content}
            </div>
            <p className="text-sm text-on-surface-variant">Khi công bố, trợ lý có thể dùng nội dung bên trên để trả lời khách hàng.</p>
          </>
        ) : (
          <fieldset disabled={busy} className="space-y-4">
            <label className="block space-y-1 text-sm font-medium">
              <span>Tiêu đề</span>
              <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)}
                className="w-full rounded-lg border border-outline-variant/50 bg-surface px-3 py-2" />
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>Chủ đề</span>
              <select value={topic} onChange={(event) => setTopic(event.target.value as KnowledgeTopic)}
                className="w-full rounded-lg border border-outline-variant/50 bg-surface px-3 py-2">
                {Object.entries(knowledgeTopicLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="block space-y-1 text-sm font-medium">
              <span>Tệp tài liệu</span>
              <input required={!file} type="file" accept=".pdf,.docx" aria-describedby="knowledge-upload-hint"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setError("");
                  if (selected && selected.size > 8 * 1024 * 1024) {
                    event.target.value = "";
                    setFile(null);
                    setError("Tệp tài liệu không được vượt quá 8 MB.");
                    return;
                  }
                  setFile(selected);
                  if (selected && !title) setTitle(selected.name.replace(/\.(pdf|docx)$/i, "").slice(0, 200));
                }}
                className="block w-full rounded-lg border border-outline-variant/50 p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-surface-container-high file:px-3 file:py-1.5"
              />
              {file && <span className="block break-words text-on-surface-variant">Đã chọn {file.name}</span>}
              <span id="knowledge-upload-hint" className="block font-normal text-on-surface-variant">
                PDF hoặc Word (.docx), tối đa 8 MB.
              </span>
            </label>
          </fieldset>
        )}
        {!enabled && <p className="text-sm text-on-surface-variant">Kho kiến thức AI đang tắt trên máy chủ.</p>}
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => {
            if (!preview) onClose();
            else { setPreview(null); setError(""); }
          }}>
            {preview ? "Quay lại" : "Hủy"}
          </button>
          {!preview && (
            <button type="submit" className="btn-secondary" disabled={!canSubmit} aria-busy={actionInProgress === "preview"}>
              {actionInProgress === "preview" ? "Đang đọc tệp…" : "Xem trước"}
            </button>
          )}
          <button type="button" className="btn-primary" disabled={!canSubmit || !enabled}
            aria-busy={actionInProgress === "publish"} onClick={() => void runAction("publish")}>
            {actionInProgress === "publish" ? "Đang công bố…" : "Công bố"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
