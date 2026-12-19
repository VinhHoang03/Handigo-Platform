import type { FormEvent } from "react";
import { FormSelect } from "@/components/common/FormSelect";
import { AdminDatePicker } from "../shared/AdminDatePicker";
import type { VoucherDiscountType } from "../../types/voucher.types";
import type { VoucherFormState } from "./promotion-format";
import { PromotionEditor, PromotionOptions, promotionInputClass } from "./PromotionEditor";

export function VoucherModal({
  open, mode, form, busy, onChange, onClose, onSubmit,
}: {
  open: boolean;
  mode: "create" | "edit";
  form: VoucherFormState;
  busy: boolean;
  onChange: (form: VoucherFormState) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const invalidDates = Boolean(form.startAt && form.endAt && form.startAt >= form.endAt);

  return (
    <PromotionEditor open={open} title={mode === "edit" ? "Sửa mã giảm giá" : "Tạo mã giảm giá"}
      busy={busy} invalid={invalidDates} submitLabel={mode === "edit" ? "Lưu thay đổi" : "Tạo mã"}
      onClose={onClose} onSubmit={onSubmit}>
      <div className="grid gap-3 min-[420px]:grid-cols-2">
        <FormInput label="Mã giảm giá" required value={form.code}
          onChange={(value) => onChange({ ...form, code: value.toUpperCase() })} />
        <FormInput label="Tên hiển thị" value={form.name}
          onChange={(value) => onChange({ ...form, name: value })} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FormSelect id="voucher-editor-discount" label="Loại giảm" value={form.discountType}
          onValueChange={(value) => onChange({ ...form, discountType: value as VoucherDiscountType })}>
          <option value="PERCENT">Phần trăm</option>
          <option value="AMOUNT">Số tiền</option>
        </FormSelect>
        <FormInput label={form.discountType === "PERCENT" ? "Mức giảm (%)" : "Mức giảm (đ)"} type="number"
          required value={form.discountValue} onChange={(value) => onChange({ ...form, discountValue: value })} />
      </div>

      <section className="space-y-3 border-t border-outline-variant/40 pt-4" aria-label="Hiệu lực và trạng thái">
        <div className="grid gap-3 min-[420px]:grid-cols-2">
          <div className="application-filter-date">
            <AdminDatePicker label="Bắt đầu" includeTime required value={form.startAt} max={form.endAt || undefined}
              onChange={(value) => onChange({ ...form, startAt: value })} />
          </div>
          <div className="application-filter-date">
            <AdminDatePicker label="Kết thúc" includeTime required value={form.endAt} min={form.startAt || undefined}
              onChange={(value) => onChange({ ...form, endAt: value })} />
          </div>
        </div>
        {invalidDates && <p role="alert" className="text-sm text-error">Thời điểm kết thúc phải sau thời điểm bắt đầu.</p>}
        <FormSelect id="voucher-editor-status" label="Trạng thái" value={form.status}
          onValueChange={(value) => onChange({ ...form, status: value as VoucherFormState["status"] })}>
          <option value="ACTIVE">Hoạt động</option>
          <option value="INACTIVE">Tạm dừng</option>
        </FormSelect>
      </section>

      <PromotionOptions>
        <label className="block min-w-0"><span className="application-filter-label">Mô tả</span>
          <textarea rows={2} value={form.description}
            onChange={(event) => onChange({ ...form, description: event.target.value })} className={promotionInputClass} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {([
            ["minOrderAmount", "Đơn tối thiểu (đ)"], ["maxDiscountAmount", "Giảm tối đa (đ)"],
            ["usageLimit", "Giới hạn lượt dùng"], ["perUserLimit", "Giới hạn mỗi khách"],
          ] as const).map(([key, label]) => (
            <FormInput key={key} label={label} type="number" value={form[key]}
              onChange={(value) => onChange({ ...form, [key]: value })} />
          ))}
        </div>
      </PromotionOptions>
    </PromotionEditor>
  );
}

function FormInput({
  label, value, onChange, type = "text", required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "number";
  required?: boolean;
}) {
  return (
    <label className="block min-w-0">
      <span className="application-filter-label">{label}</span>
      <input type={type} required={required} min={type === "number" ? 0 : undefined} value={value}
        onChange={(event) => onChange(event.target.value)} className={promotionInputClass} />
    </label>
  );
}
