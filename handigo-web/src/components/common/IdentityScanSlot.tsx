import { ScanLine } from "lucide-react";
import { useState } from "react";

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
  onScan: (file: File) => void;
}) {
  const [fileName, setFileName] = useState("");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold uppercase text-on-surface-variant">
          {label}
        </p>
        <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-on-primary transition hover:bg-primary/90">
          <ScanLine size={17} />
          {uploading ? "Đang đọc OCR..." : fileName ? "Quét lại" : "Quét ảnh"}
          <input
            id={id}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={uploading}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              setFileName(file.name);
              onScan(file);
            }}
          />
        </label>
      </div>
      <div className="break-all rounded-lg border border-dashed border-outline-variant/60 bg-surface-container-low p-4 text-center text-sm text-on-surface-variant">
        {fileName ? `Tệp đã chọn: ${fileName}` : "Ảnh chỉ dùng để đọc thông tin, không được lưu."}
      </div>
    </div>
  );
}
