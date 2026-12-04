import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useState, type FormEvent } from "react";
import { Modal } from "@/components/common/Modal";
import type {
  CreateViolationPayload,
  PenaltyType,
  ViolationSeverity,
  ViolationSourceType,
} from "@/features/case-management/types/caseManagement.types";
import { getErrorMessage } from "@/utils/apiError";
import { adminCasesApi } from "../../api/adminCases.api";
import { PENALTY_LABELS } from "./case-status.constants";
import { REPORT_TYPES } from "@/features/case-management/components/reportFieldOptions.constants";
import type { ViolationTargetOption } from "./violation-form-options";
import { ComplaintPenaltyLevels } from "./ComplaintPenaltyLevels";

interface ViolationFormModalProps {
  open: boolean;
  sourceType: ViolationSourceType;
  sourceId: string;
  userId?: string;
  orderId?: string;
  relatedUsers?: ViolationTargetOption[];
  onClose: () => void;
  onCreated: () => void;
}

export function ViolationFormModal({
  open,
  sourceType,
  sourceId,
  userId,
  orderId,
  relatedUsers = [],
  onClose,
  onCreated,
}: ViolationFormModalProps) {
  const { addToast } = useToast();
  const [targetUserId, setTargetUserId] = useState(userId || "");
  const [violationType, setViolationType] = useState("");
  const [customViolationType, setCustomViolationType] = useState("");
  const [severity, setSeverity] = useState<ViolationSeverity>("MEDIUM");
  const [reason, setReason] = useState("");
  const [adminDecision, setAdminDecision] = useState("");
  const [penaltyType, setPenaltyType] = useState<PenaltyType>("WARNING");
  const [feature, setFeature] = useState("chat");
  const [durationDays, setDurationDays] = useState("");
  const [penaltyNote, setPenaltyNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [, setError] = useToastFeedback<string>("", "error");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (sourceType === "SUPPORT_TICKET" && !relatedUsers.some(user => user.userId === targetUserId)) {
      setError("Vui lòng chọn người dùng liên quan đến yêu cầu hỗ trợ.");
      return;
    }
    const selectedViolationType = (violationType === "other" ? customViolationType : violationType).trim();
    if (selectedViolationType.length < 2 || selectedViolationType.length > 100) {
      setError("Loại vi phạm cần có từ 2 đến 100 ký tự.");
      return;
    }
    const payload: CreateViolationPayload = {
      userId: targetUserId || undefined,
      sourceType,
      sourceId,
      orderId,
      violationType: selectedViolationType,
      severity,
      reason: reason.trim(),
      adminDecision: adminDecision.trim(),
      penalty: {
        type: penaltyType,
        feature: feature.trim() || undefined,
        durationDays: durationDays && ["TEMPORARY_SUSPEND", "RESTRICT_ORDER_RECEIVING"].includes(penaltyType)
          ? Number(durationDays) : undefined,
        note: penaltyNote.trim() || undefined,
      },
    };

    try {
      setBusy(true);
      setError("");
      await adminCasesApi.createViolation(payload);
      addToast("Đã tạo bản ghi vi phạm.", "success");
      onCreated();
      onClose();
    } catch (requestError) {
      setError(getErrorMessage(requestError, "Không thể tạo bản ghi vi phạm."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Tạo vi phạm và áp dụng hình phạt"
      onClose={onClose}
      size="lg"
      danger
      closeOnEsc={!busy}
      closeOnOverlayClick={!busy}
    >
      <form onSubmit={submit} className="space-y-4">
        {sourceType === "SUPPORT_TICKET" && (
          <label className="block text-sm font-semibold">
            Người dùng vi phạm
            <select
              value={targetUserId}
              onChange={(event) => setTargetUserId(event.target.value)}
              required
              disabled={busy || !relatedUsers.length}
              className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3"
            >
              <option value="">Chọn người dùng liên quan</option>
              {relatedUsers.map(user => <option key={user.userId} value={user.userId}>{user.label}</option>)}
            </select>
            {!relatedUsers.length && <span role="status" className="mt-2 block text-xs font-normal text-on-surface-variant">Không có người dùng khả dụng để chọn.</span>}
          </label>
        )}
        {sourceType === "REPORT" && <ComplaintPenaltyLevels reportId={sourceId} disabled={busy} onApply={level => {
          setViolationType(REPORT_TYPES.find(option => option.value === "service_quality")?.label || "other");
          setSeverity(level.severity);
          setPenaltyType(level.penaltyType);
          setDurationDays(level.durationDays ? String(level.durationDays) : "");
        }} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-3">
          <label className="block text-sm font-semibold">
            Loại vi phạm
            <select
              value={violationType}
              onChange={(event) => setViolationType(event.target.value)}
              required
              disabled={busy}
              className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3"
            >
              <option value="">Chọn loại vi phạm</option>
              {REPORT_TYPES.map(option => <option key={option.value} value={option.value === "other" ? "other" : option.label}>{option.label}</option>)}
            </select>
          </label>
          {violationType === "other" && <label className="block text-sm font-semibold">Loại vi phạm khác<input value={customViolationType} onChange={event => setCustomViolationType(event.target.value)} minLength={2} maxLength={100} required disabled={busy} className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3" /></label>}
          </div>
          <label className="text-sm font-semibold">
            Mức độ
            <select
              value={severity}
              onChange={(event) =>
                setSeverity(event.target.value as ViolationSeverity)
              }
              disabled={busy}
              className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3"
            >
              <option value="LOW">Thấp</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="HIGH">Cao</option>
              <option value="CRITICAL">Nghiêm trọng</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-semibold">
          Lý do xác nhận vi phạm
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            minLength={5}
            maxLength={3000}
            rows={4}
            required
            disabled={busy}
            className="mt-2 w-full rounded-xl border border-outline-variant p-3"
          />
        </label>
        <label className="block text-sm font-semibold">
          Quyết định xử lý
          <textarea
            value={adminDecision}
            onChange={(event) => setAdminDecision(event.target.value)}
            minLength={5}
            maxLength={3000}
            rows={4}
            required
            disabled={busy}
            className="mt-2 w-full rounded-xl border border-outline-variant p-3"
          />
        </label>
        <label className="block text-sm font-semibold">
          Hình phạt
          <select
            value={penaltyType}
            onChange={(event) =>
              setPenaltyType(event.target.value as PenaltyType)
            }
            disabled={busy}
            className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3"
          >
            {Object.entries(PENALTY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {(penaltyType === "TEMPORARY_SUSPEND" || penaltyType === "RESTRICT_ORDER_RECEIVING") && (
          <label className="block text-sm font-semibold">
            Thời hạn (ngày)
            <input
              type="number"
              value={durationDays}
              onChange={(event) => setDurationDays(event.target.value)}
              min={1}
              max={3650}
              required={penaltyType === "TEMPORARY_SUSPEND"}
              disabled={busy}
              className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3"
            />
          </label>
        )}
        {penaltyType === "RESTRICT_FEATURE" && (
          <label className="block text-sm font-semibold">
            Tính năng bị hạn chế
            <select
              value={feature}
              onChange={(event) => setFeature(event.target.value)}
              required
              disabled={busy}
              className="mt-2 min-h-12 w-full rounded-xl border border-outline-variant px-3"
            >
              <option value="chat">Trò chuyện</option>
              <option value="voucher">Voucher và đổi điểm</option>
              <option value="order_receiving">Nhận đơn</option>
              <option value="booking">Đặt dịch vụ</option>
            </select>
          </label>
        )}
        <label className="block text-sm font-semibold">
          Ghi chú hình phạt
          <textarea
            value={penaltyNote}
            onChange={(event) => setPenaltyNote(event.target.value)}
            maxLength={1000}
            rows={3}
            disabled={busy}
            className="mt-2 w-full rounded-xl border border-outline-variant p-3"
          />
        </label>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn-secondary"
          >
            Quay lại
          </button>
          <button
            type="submit"
            disabled={
              busy || (sourceType === "SUPPORT_TICKET" && !targetUserId)
            }
            className="rounded-xl bg-error px-5 py-2.5 font-semibold text-on-error disabled:opacity-40"
          >
            {busy ? "Đang áp dụng..." : "Xác nhận vi phạm"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
