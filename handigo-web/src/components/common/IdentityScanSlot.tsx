import { Check, Info, ScanLine } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

export function IdentityScanGroup({ children }: { children: ReactNode }) {
  const noteId = useId();

  return (
    <div className="space-y-3" role="group" aria-label="Quét giấy tờ" aria-describedby={noteId}>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
      <div className="flex items-start gap-2.5 rounded-lg bg-surface-container-low px-3.5 py-3 text-sm leading-relaxed text-on-surface-variant">
        <Info size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <p id={noteId}>
          <strong className="font-semibold text-on-surface">Lưu ý:</strong>{" "}
          ảnh bị mờ hệ thống sẽ không lấy được thông tin, vui lòng nhập tay.
        </p>
      </div>
    </div>
  );
}

/** Ô quét giấy tờ tùy thân: ảnh chỉ gửi đi để OCR, không được lưu lại. */
export function IdentityScanSlot({
  id,
  label,
  uploading,
  onScan,
}: {
  id: string;
  label: string;
  uploading?: boolean;
  onScan: (file: File) => Promise<boolean>;
}) {
  const [scanned, setScanned] = useState(false);
  const action = uploading ? "Đang đọc OCR..." : scanned ? "Quét lại" : "Quét ảnh";
  const showSuccess = scanned && !uploading;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase text-on-surface-variant">
          {label}
        </p>
        <label
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold transition focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 ${
            uploading ? "cursor-wait bg-surface-container-low text-on-surface-variant"
              : showSuccess ? "cursor-pointer bg-success-container text-on-success-container hover:bg-success-container/75"
              : "cursor-pointer bg-primary text-on-primary hover:bg-primary/90"
          }`}
        >
          {showSuccess ? <Check size={17} aria-hidden="true" /> : <ScanLine size={17} aria-hidden="true" />}
          {action}
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`${action} – ${label}`}
            disabled={uploading}
            className="sr-only"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              if (await onScan(file)) setScanned(true);
            }}
          />
        </label>
      </div>
      <span className="sr-only" role="status">
        {showSuccess ? `${label}: Đã tải ảnh để đọc thông tin.` : ""}
      </span>
    </div>
  );
}
