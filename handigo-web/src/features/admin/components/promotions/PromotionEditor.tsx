import { ChevronDown } from "lucide-react";
import { useId, type FormEvent, type ReactNode } from "react";
import { Modal } from "@/components/common/Modal";

export const promotionInputClass = "block min-h-11 w-full min-w-0 rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-sm font-normal focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50";

export function PromotionEditor({ open, title, busy, invalid, submitLabel, onClose, onSubmit, children }: {
  open: boolean;
  title: string;
  busy: boolean;
  invalid?: boolean;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  children: ReactNode;
}) {
  const formId = useId();
  return (
    <Modal open={open} title={title} compact placement="side"
      onClose={() => { if (!busy) onClose(); }} closeOnEsc={!busy} closeOnOverlayClick={!busy}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="btn-secondary min-h-11 py-2.5">Hủy</button>
          <button type="submit" form={formId} disabled={busy || invalid} className="btn-primary min-h-11 py-2.5 shadow-none">
            {busy ? "Đang lưu…" : submitLabel}
          </button>
        </div>
      }>
      <form id={formId} className="application-filters" onInvalid={(event) => {
        if (event.target instanceof HTMLElement) event.target.closest("details")?.setAttribute("open", "");
      }} onSubmit={(event) => {
        if (busy || invalid) {
          event.preventDefault();
          return;
        }
        onSubmit(event);
      }}>
        <fieldset disabled={busy} className="min-w-0 space-y-5">{children}</fieldset>
      </form>
    </Modal>
  );
}

export function PromotionOptions({ children }: { children: ReactNode }) {
  return (
    <details className="group rounded-xl border border-outline-variant/45 bg-surface-container-lowest">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3 text-sm font-semibold hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        Thiết lập bổ sung
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t border-outline-variant/40 p-3">{children}</div>
    </details>
  );
}
