import { useState, type FormEvent } from "react";
import { FormSelect } from "@/components/common/FormSelect";
import type { PromotionPayload } from "../../api/promotion.api";
import type { Service } from "../../types/categoryService.types";
import { AdminDatePicker } from "../shared/AdminDatePicker";
import { PromotionEditor, PromotionOptions, promotionInputClass } from "./PromotionEditor";

export function AutomaticPromotionEditor({ editing, form, services, busy, onChange, onClose, onSubmit }: {
  editing: boolean;
  form: PromotionPayload;
  services: Service[];
  busy: boolean;
  onChange: (form: PromotionPayload) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const [limited, setLimited] = useState(form.serviceIds.length > 0);
  const [search, setSearch] = useState("");
  const selected = new Set(form.serviceIds);
  const knownIds = new Set(services.map(service => service._id));
  const unknownIds = form.serviceIds.filter(id => !knownIds.has(id));
  const keyword = search.trim().toLocaleLowerCase("vi-VN");
  const visibleServices = services.filter(service => service.name.toLocaleLowerCase("vi-VN").includes(keyword));
  const invalidDates = Boolean(form.startAt && form.endAt && form.startAt >= form.endAt);
  const invalidScope = limited && (selected.size === 0 || unknownIds.length > 0);

  return (
    <PromotionEditor open title={editing ? "Sửa khuyến mãi tự động" : "Tạo khuyến mãi tự động"} busy={busy}
      invalid={invalidDates || invalidScope} submitLabel={editing ? "Lưu thay đổi" : "Tạo chương trình"}
      onClose={onClose} onSubmit={onSubmit}>
      <label className="block min-w-0">
        <span className="application-filter-label">Tên chương trình</span>
        <input required maxLength={120} value={form.name} onChange={event => onChange({ ...form, name: event.target.value })} className={promotionInputClass} />
      </label>

      <div className="grid grid-cols-2 gap-3">
        <FormSelect id="automatic-promo-discount" label="Loại giảm" value={form.discountType}
          onValueChange={value => onChange({ ...form, discountType: value as PromotionPayload["discountType"] })}>
          <option value="PERCENT">Phần trăm</option><option value="AMOUNT">Số tiền</option>
        </FormSelect>
        <label className="block min-w-0">
          <span className="application-filter-label">Mức giảm {form.discountType === "PERCENT" ? "(%)" : "(đ)"}</span>
          <input required type="number" min={1} max={form.discountType === "PERCENT" ? 100 : undefined}
            value={form.discountValue} onChange={event => onChange({ ...form, discountValue: Number(event.target.value) })} className={promotionInputClass} />
        </label>
      </div>

      <section className="space-y-3 border-t border-outline-variant/40 pt-4" aria-label="Hiệu lực và trạng thái">
        <div className="grid gap-3 min-[420px]:grid-cols-2">
          <div className="application-filter-date">
            <AdminDatePicker label="Bắt đầu" required includeTime value={form.startAt} max={form.endAt || undefined}
              onChange={value => onChange({ ...form, startAt: value })} />
          </div>
          <div className="application-filter-date">
            <AdminDatePicker label="Kết thúc" required includeTime value={form.endAt} min={form.startAt || undefined}
              onChange={value => onChange({ ...form, endAt: value })} />
          </div>
        </div>
        {invalidDates && <p role="alert" className="text-sm text-error">Thời điểm kết thúc phải sau thời điểm bắt đầu.</p>}
        <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-4 accent-primary" checked={form.status === "ACTIVE"}
            onChange={event => onChange({ ...form, status: event.target.checked ? "ACTIVE" : "INACTIVE" })} />
          Bật chương trình theo lịch
        </label>
      </section>

      <section className="space-y-2 rounded-xl bg-surface-container-low p-3" aria-label="Phạm vi áp dụng">
        <FormSelect id="automatic-promo-scope" label="Phạm vi áp dụng" value={limited ? "selected" : "all"}
          onValueChange={value => {
            setLimited(value === "selected");
            if (value === "all") {
              setSearch("");
              onChange({ ...form, serviceIds: [] });
            }
          }}>
          <option value="all">Toàn hệ thống</option><option value="selected">Dịch vụ được chọn</option>
        </FormSelect>
        {!limited ? (
          <p className="text-xs leading-5 text-on-surface-variant">Tự áp dụng cho đơn mới đủ điều kiện khi chương trình đang bật và trong thời gian hiệu lực.</p>
        ) : (
          <>
            <label className="block min-w-0">
              <span className="application-filter-label">Tìm dịch vụ</span>
              <input type="search" value={search} onChange={event => setSearch(event.target.value)} className={promotionInputClass} />
            </label>
            <p className="text-xs text-on-surface-variant">Đã chọn {selected.size}/100 dịch vụ</p>
            <ul className="max-h-44 divide-y divide-outline-variant/30 overflow-y-auto">
              {visibleServices.map(service => (
                <li key={service._id}>
                  <label className="flex min-h-10 items-center gap-2 py-1 text-sm">
                    <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={selected.has(service._id)}
                      disabled={!selected.has(service._id) && selected.size >= 100}
                      onChange={event => onChange({ ...form, serviceIds: event.target.checked
                        ? [...form.serviceIds, service._id] : form.serviceIds.filter(id => id !== service._id) })} />
                    {service.name}
                  </label>
                </li>
              ))}
            </ul>
            {!visibleServices.length && <p className="text-sm text-on-surface-variant">Không tìm thấy dịch vụ.</p>}
            {selected.size === 0 && <p className="text-xs text-on-surface-variant">Chọn ít nhất một dịch vụ để lưu.</p>}
            {unknownIds.length > 0 && (
              <button type="button" className="text-sm font-semibold text-error underline"
                onClick={() => onChange({ ...form, serviceIds: form.serviceIds.filter(id => !unknownIds.includes(id)) })}>
                Bỏ {unknownIds.length} dịch vụ không còn trong danh mục
              </button>
            )}
          </>
        )}
      </section>

      <PromotionOptions>
        <label className="block min-w-0"><span className="application-filter-label">Mô tả</span>
          <textarea rows={2} maxLength={2000} value={form.description ?? ""} onChange={event => onChange({ ...form, description: event.target.value })} className={promotionInputClass} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {([
            ["minOrderAmount", "Đơn tối thiểu (đ)"], ["maxDiscountAmount", "Giảm tối đa (đ)"],
            ["usageLimit", "Giới hạn số đơn"], ["priority", "Độ ưu tiên"],
          ] as const).map(([key, label]) => (
            <label key={key} className="block min-w-0"><span className="application-filter-label">{label}</span>
              <input type="number" min={0} value={form[key] ?? ""}
                onChange={event => onChange({ ...form, [key]: event.target.value === "" ? (key === "priority" ? 0 : null) : Number(event.target.value) })}
                className={promotionInputClass} />
            </label>
          ))}
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={form.allowVoucher}
            onChange={event => onChange({ ...form, allowVoucher: event.target.checked })} />
          Cho phép dùng cùng mã giảm giá
        </label>
      </PromotionOptions>
    </PromotionEditor>
  );
}
