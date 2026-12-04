import { useEffect, useState } from "react";
import type { PenaltyContext } from "@/features/case-management/types/caseManagement.types";
import { getErrorMessage } from "@/utils/apiError";
import { adminCasesApi } from "../../api/adminCases.api";
import { COMPLAINT_PENALTY_LEVELS, resolvePenaltyLevel, type PenaltyLevel } from "./complaint-penalty-levels";

export function ComplaintPenaltyLevels({ reportId, disabled, onApply }: {
  reportId: string; disabled?: boolean; onApply: (level: PenaltyLevel) => void;
}) {
  const [context, setContext] = useState<PenaltyContext | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    adminCasesApi.penaltyContext(reportId)
      .then(result => { if (active) setContext(result); })
      .catch(requestError => { if (active) setError(getErrorMessage(requestError, "Không thể tải lịch sử vi phạm.")); });
    return () => { active = false; };
  }, [reportId]);

  if (error) return <p role="alert" className="text-sm text-error">{error}</p>;
  if (!context) return <p className="text-sm text-on-surface-variant">Đang tải lịch sử vi phạm...</p>;
  if (!context.isServiceComplaint) return null;
  return <fieldset className="space-y-2 rounded-xl border border-outline-variant p-3">
    <legend className="px-1 text-sm font-semibold">Mức độ xử lý khiếu nại</legend>
    {context.awaitingResponse && <p className="text-sm text-error">Bên bị khiếu nại còn hạn phản hồi đến {new Date(context.responseDueAt).toLocaleString("vi-VN")}. Chưa thể áp hình phạt.</p>}
    {context.recentViolationCount > 0 && <p className="text-sm text-error">Đã có {context.recentViolationCount} vi phạm trong {context.repeatWindowDays} ngày: hình phạt tự tăng một bậc.</p>}
    <div className="grid gap-2 sm:grid-cols-2">
      {COMPLAINT_PENALTY_LEVELS.map((level, index) => {
        const applied = resolvePenaltyLevel(index, context.recentViolationCount);
        return <button key={level.label} type="button" disabled={disabled} aria-pressed={selected === index}
          onClick={() => { setSelected(index); onApply(applied); }}
          className={`rounded-xl border p-3 text-left text-sm ${selected === index ? "border-primary bg-primary/5" : "border-outline-variant"}`}>
          <span className="block font-bold">{level.label}</span>
          <span className="text-xs text-on-surface-variant">{applied.description}</span>
        </button>;
      })}
    </div>
    <p className="text-xs text-on-surface-variant">Không vi phạm thì đóng biểu mẫu và chọn từ chối khiếu nại. Khiếu nại không kèm hoàn tiền hay bảo hành.</p>
  </fieldset>;
}
