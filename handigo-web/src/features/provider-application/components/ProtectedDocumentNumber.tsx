import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";

export function ProtectedDocumentNumber({
  label,
  last3,
  loadNumber,
}: {
  label: string;
  last3?: string;
  loadNumber?: () => Promise<string | null>;
}) {
  const [number, setNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const action = number ? "Ẩn" : "Hiện";

  async function toggle() {
    if (number) {
      setNumber(null);
      return;
    }
    if (!loadNumber) return;
    setMessage("");
    setLoading(true);
    try {
      const value = await loadNumber();
      setNumber(value);
      if (!value) setMessage("Chưa có số để hiển thị.");
    } catch {
      setMessage("Không thể tải số. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-w-0">
      <div className="flex min-h-6 flex-wrap items-center gap-x-1.5">
        <b>{label}:</b>
        <span className="break-all tabular-nums">
          {number ?? (last3 === undefined ? "Chưa cập nhật" : `•••• ${last3}`.trimEnd())}
        </span>
        {loadNumber && (
          <button
            type="button"
            aria-label={`${action} ${label.toLocaleLowerCase("vi-VN")}`}
            title={`${action} ${label.toLocaleLowerCase("vi-VN")}`}
            aria-busy={loading}
            disabled={loading}
            onClick={() => void toggle()}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-on-surface-variant hover:bg-surface-container-high hover:text-primary focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
          >
            {number ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
          </button>
        )}
      </div>
      {message && <p role="status" className="mt-1 text-xs text-on-surface-variant">{message}</p>}
    </div>
  );
}
