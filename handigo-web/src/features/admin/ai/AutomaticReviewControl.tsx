import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { getErrorMessage } from "@/utils/apiError";
import { adminAI } from "./adminAI.api";
import type { Config, Feature, Policy } from "./adminAI.types";
import { PolicyEditor } from "./PolicyEditor";
import { RunAssessment } from "./RunAssessment";
import { AutomaticReviewResults } from "./AutomaticReviewResults";

const featureContent = {
  provider_application: {
    title: "Kiểm duyệt tự động · Hồ sơ thợ", button: "Kiểm duyệt tự động", start: "Bật kiểm duyệt",
    description: "Đọc ảnh giấy tờ/chứng chỉ và đối chiếu thông tin khai báo, dịch vụ theo tiêu chí bên dưới. Hồ sơ bổ sung dịch vụ không yêu cầu nộp lại giấy tờ đăng ký mới. Ảnh mờ, sai loại, ngoài phạm vi hoặc chưa đọc đủ chuyển Admin; AI không xác minh danh tính hay tính thật của giấy tờ.",
  },
  service_suggestion: {
    title: "Kiểm duyệt tự động · Gợi ý dịch vụ", button: "Kiểm duyệt tự động", start: "Bật kiểm duyệt",
    description: "Kiểm tra mô tả, danh mục và dịch vụ trùng trước khi duyệt gợi ý của thợ. Dịch vụ được tạo ở trạng thái chưa kích hoạt để Admin kiểm tra.",
  },
  complaint_summary: {
    title: "Xử lý tự động · Khiếu nại", button: "Xử lý tự động", start: "Bật xử lý tự động",
    description: "Đối chiếu phản ánh với đơn hàng, thanh toán, hoàn tiền, báo giá và bằng chứng để lập phương án xử lý. AI có thể tiếp nhận hoặc yêu cầu bổ sung; Admin xác nhận quyết định cuối cùng.",
  },
} as const;

const buttonClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-outline-variant px-4 py-2 text-sm font-semibold hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";
const sections = [["settings", "Cấu hình"], ["test", "Chạy thử"], ["results", "Kết quả"]] as const;

export function AutomaticReviewControl({ feature, onClose }: { feature: Feature; onClose(): void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={`${buttonClass} text-primary`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Sparkles size={18} aria-hidden="true" />{featureContent[feature].button}
    </button>
    {open && <AutomaticReviewModal feature={feature} onClose={() => { setOpen(false); onClose(); }} />}
  </>;
}

function AutomaticReviewModal({ feature, onClose }: { feature: Feature; onClose(): void }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [draft, setDraft] = useState<Policy | null>(null);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [section, setSection] = useState<(typeof sections)[number][0]>("settings");
  const [reload, setReload] = useState(0);
  const tabId = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const info = featureContent[feature];
  const dirty = Boolean(config && draft && JSON.stringify(config.draft) !== JSON.stringify(draft));
  const identityBlocked = draft?.criteria.some(rule => rule.kind === "verified_identity" && rule.required);

  useEffect(() => {
    let active = true;
    void adminAI.configs().then(result => {
      if (!active) return;
      const current = result.configs.find(item => item.feature === feature);
      if (!current) throw new Error("Chưa có cấu hình tự động cho chức năng này.");
      setConfig(current); setDraft(current.draft); setConfigured(result.configured); setError("");
    }).catch(failure => { if (active) setError(getErrorMessage(failure, "Không thể tải cấu hình tự động.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [feature, reload]);

  const change = async (action: "save" | "enable" | "disable") => {
    if (!config || !draft || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      let current = config;
      if (action !== "disable" && dirty) {
        current = await adminAI.save(feature, current.revision, draft);
        setConfig(current); setDraft(current.draft);
      }
      if (action !== "save") {
        current = await adminAI.activate(feature, current.revision, action === "enable");
        setConfig(current); setDraft(current.draft);
      }
      setMessage(action === "save" ? "Đã lưu cấu hình. Tự động hóa đang tắt; bạn có thể chạy thử hoặc bật lại." : action === "disable" ? "Đã tắt tự động hóa." : "Đã bật tự động hóa theo bộ tiêu chí đã lưu.");
    } catch (failure) { setError(getErrorMessage(failure, "Không thể cập nhật cấu hình tự động.")); }
    finally { setBusy(false); }
  };

  const close = () => { if (!busy) onClose(); };
  const selectSection = (nextSection: typeof section) => {
    setSection(nextSection);
    contentRef.current?.scrollTo({ top: 0 });
  };
  return <Modal open title={info.title} size="md" fixedHeight contentRef={contentRef} onClose={close} closeOnEsc={!busy} closeOnOverlayClick={!busy}
    footer={section === "settings" && !loading && config && draft && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className={`text-xs ${dirty ? "font-semibold text-warning" : "text-on-surface-variant"}`}>{busy ? "Đang cập nhật…" : dirty ? "Có thay đổi chưa lưu" : `Cấu hình · Phiên bản ${config.revision}`}</p>
      <div className="flex flex-wrap items-center gap-2">
        {config.enabled && <button type="button" className={`${buttonClass} text-error`} disabled={busy} onClick={() => void change("disable")}>Tắt tự động</button>}
        {dirty && <button type="button" className={buttonClass} disabled={busy} onClick={() => void change("save")}>Lưu cấu hình</button>}
        {(!config.enabled || dirty) && <button type="button" className="btn-primary min-h-11 text-sm" disabled={busy || !configured || identityBlocked} onClick={() => void change("enable")}>
          {config.enabled ? "Lưu và áp dụng" : dirty ? `Lưu và ${info.start.toLocaleLowerCase("vi-VN")}` : info.start}
        </button>}
      </div>
    </div>}>
    <div className="min-w-0 space-y-4">
      {loading && <div role="status" className="rounded-xl bg-surface-container-low px-4 py-5 text-sm text-on-surface-variant">Đang tải cấu hình…</div>}
      {error && <div role="alert" className="space-y-2 rounded-xl border border-error/30 bg-error/5 p-3 text-sm text-error"><p>{error}</p><button type="button" disabled={busy || loading} className="min-h-11 font-semibold underline" onClick={() => { setLoading(true); setReload(value => value + 1); }}>Tải lại cấu hình</button></div>}
      {message && <p role="status" className="rounded-xl bg-primary/10 p-3 text-sm text-primary">{message}</p>}
      {!loading && config && draft && <>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl bg-surface-container-low px-4 py-3 text-sm">
          <span className={`inline-flex items-center gap-2 font-semibold ${config.enabled ? "text-success" : "text-on-surface"}`}>
            <span className={`size-2 shrink-0 rounded-full ${config.enabled ? "bg-success" : "bg-on-surface-variant/55"}`} aria-hidden="true" />
            {config.enabled ? "Đang bật tự động" : "Đang tắt tự động"}
          </span>
          <span className={`text-xs ${configured ? "text-on-surface-variant" : "font-semibold text-warning"}`}>{configured ? "Đã kết nối AI" : "Chưa cấu hình kết nối AI"}</span>
        </div>
        <div role="group" aria-label="Nội dung tự động hóa" className="grid grid-cols-3 border-b border-outline-variant/55">
          {sections.map(([key, label]) => <button key={key} type="button" disabled={busy} aria-pressed={section === key} aria-controls={tabId} className={`min-h-11 border-b-2 px-2 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-4 ${section === key ? "border-primary text-primary" : "border-transparent text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"}`} onClick={() => selectSection(key)}>{label}</button>)}
        </div>
        <div id={tabId} className="space-y-4">
          {section === "settings" && <>
            {feature === "complaint_summary" && <p className="text-sm leading-relaxed text-on-surface-variant">AI có thể tiếp nhận hoặc yêu cầu bổ sung bằng chứng. Admin xác nhận quyết định cuối cùng.</p>}
            {identityBlocked && <p className="rounded-xl bg-warning/10 p-3 text-sm text-warning">Tiêu chí xác minh danh tính độc lập đang được yêu cầu. Bạn có thể lưu và chạy thử. Để bật tự động duyệt, hãy bỏ yêu cầu bắt buộc ở tiêu chí này.</p>}
            {dirty && config.enabled && <p className="rounded-xl bg-warning/10 p-3 text-sm text-warning">Lưu cấu hình sẽ tắt tự động hóa. Chọn Lưu và áp dụng để bật lại với cấu hình mới.</p>}
            <PolicyEditor feature={feature} value={draft} disabled={busy} onChange={value => { setDraft(value); setMessage(""); }} />
            <details className="group border-t border-outline-variant/50 text-sm leading-relaxed">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-md py-2 font-semibold focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                {feature === "complaint_summary" ? "Điều kiện xử lý có sẵn" : "Phạm vi và giới hạn của AI"}
                <ChevronDown className="shrink-0 group-open:rotate-180" size={16} aria-hidden="true" />
              </summary>
              <p className="pb-2 text-on-surface-variant">{info.description}</p>
              {feature === "complaint_summary" && <ul className="ml-5 list-disc space-y-2 pb-2 text-on-surface-variant">
                <li>Tự tiếp nhận ca đang chờ; chỉ yêu cầu người gửi bổ sung tài liệu cụ thể họ có thể cung cấp. Không lặp lại yêu cầu đang chờ.</li>
                <li>Phân biệt lời phản ánh với dữ kiện đã đối chiếu; mỗi phương án có người phụ trách và điều kiện hoàn tất.</li>
                <li>Ca tranh chấp, khẩn cấp, thiếu chính sách, hoàn tiền lỗi hoặc cần khắc phục chuyển Admin quyết định.</li>
                <li>Xác nhận, từ chối hay kết thúc ca cần Admin ghi căn cứ. Kết thúc phải có kết quả từng công việc và kiểm tra lại dữ liệu.</li>
              </ul>}
            </details>
          </>}
          {section === "test" && <>
            {dirty && <p className="text-sm text-on-surface-variant">Hãy lưu cấu hình trước khi chạy thử.</p>}
            <RunAssessment feature={feature} enabled={config.enabled} disabled={busy || dirty || !configured} onDone={() => selectSection("results")} />
          </>}
          {section === "results" && <AutomaticReviewResults feature={feature} onOpenSource={close} />}
        </div>
      </>}
    </div>
  </Modal>;
}
