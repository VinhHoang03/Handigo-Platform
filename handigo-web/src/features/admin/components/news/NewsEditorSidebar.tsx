import { Check, Circle, Upload } from "lucide-react";
import type { NewsArticlePayload } from "@/features/content/api/news.api";
import { newsBlocksFromRichContent } from "@/features/content/utils/newsRichContent";
import { normalizeNewsContent } from "./newsDraft";

interface Props {
  form: NewsArticlePayload;
  onChange: (form: NewsArticlePayload) => void;
  onUpload: (file: File) => void;
  isUploading: boolean;
}

const inputClass = "mt-2 min-h-11 w-full rounded-xl border border-outline-variant/50 bg-surface-container-lowest px-3 text-sm outline-none transition-colors hover:border-outline-variant focus:border-primary focus:ring-4 focus:ring-primary/15";

/** Điều kiện để lưu lên hệ thống — cùng ngưỡng với validateNewsForm/backend. */
function publishChecklist(form: NewsArticlePayload) {
  const hasContent = normalizeNewsContent(form.richContent ? newsBlocksFromRichContent(form.richContent) : form.content).length > 0;
  let hasCover = false;
  try { hasCover = ["http:", "https:"].includes(new URL(form.coverImage).protocol); } catch { /* chưa có ảnh hợp lệ */ }
  return [
    { label: "Tiêu đề (từ 5 ký tự)", done: form.title.trim().length >= 5 },
    { label: "Mô tả ngắn (từ 10 ký tự)", done: form.excerpt.trim().length >= 10 },
    { label: "Ảnh bìa", done: hasCover },
    { label: "Nội dung bài viết", done: hasContent },
  ];
}

export function NewsEditorSidebar({ form, onChange, onUpload, isUploading }: Props) {
  const checklist = publishChecklist(form);
  const missing = checklist.filter(item => !item.done).length;
  return (
    <aside aria-label="Thông tin bài viết" className="space-y-5 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 xl:sticky xl:top-24">
      <section aria-label="Điều kiện lưu lên hệ thống">
        <h2 className="font-bold text-on-surface">Sẵn sàng lưu lên hệ thống</h2>
        <p className="mt-1 text-sm text-on-surface-variant" aria-live="polite">{missing === 0 ? "Đã đủ thông tin để lưu nháp hoặc xuất bản." : `Còn thiếu ${missing} mục.`}</p>
        <ul className="mt-3 space-y-2">
          {checklist.map(item => (
            <li key={item.label} className={`flex items-center gap-2 text-sm ${item.done ? "text-success" : "text-on-surface-variant"}`}>
              {item.done ? <Check size={16} className="shrink-0" aria-hidden="true" /> : <Circle size={16} className="shrink-0" aria-hidden="true" />}
              <span>{item.label}</span>
              <span className="sr-only">{item.done ? " — đã đủ" : " — chưa đủ"}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="space-y-5 border-t border-outline-variant/30 pt-5">
        <label className="block text-sm font-semibold">Danh mục
          <input value={form.category} maxLength={80} list="news-categories" onChange={event => onChange({ ...form, category: event.target.value })} className={inputClass} />
          <datalist id="news-categories"><option value="Thông báo hệ thống" /><option value="Mẹo sửa chữa" /><option value="Khuyến mãi" /><option value="Tin tức cộng đồng" /></datalist>
        </label>
        <label className="block text-sm font-semibold">Tác giả
          <input value={form.authorName} maxLength={120} onChange={event => onChange({ ...form, authorName: event.target.value })} className={inputClass} />
        </label>
      </div>
      <div className="space-y-3 border-t border-outline-variant/30 pt-5">
        <h3 className="text-sm font-semibold">Ảnh bìa</h3>
        {form.coverImage ? <img src={form.coverImage} alt="Xem trước ảnh bìa" className="aspect-[16/9] w-full rounded-xl object-cover" />
          : <div className="grid aspect-[16/9] place-items-center rounded-xl border border-dashed border-outline-variant bg-surface-container-low text-sm text-on-surface-variant">Chưa có ảnh bìa</div>}
        <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-outline-variant text-sm font-semibold transition-colors hover:bg-surface-container-low focus-within:ring-4 focus-within:ring-primary/20">
          <Upload size={18} aria-hidden="true" />{isUploading ? "Đang tải ảnh…" : "Tải ảnh bìa"}
          <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,image/avif" disabled={isUploading} onChange={event => {
            const file = event.target.files?.[0]; if (file) onUpload(file); event.target.value = "";
          }} />
        </label>
        <label className="block text-xs text-on-surface-variant">Hoặc nhập đường dẫn ảnh
          <input type="url" value={form.coverImage} maxLength={1000} placeholder="https://…" onChange={event => onChange({ ...form, coverImage: event.target.value })} className={inputClass} />
        </label>
      </div>
      <label className="flex items-start gap-3 border-t border-outline-variant/30 pt-5 text-sm font-semibold">
        <input type="checkbox" checked={form.isFeatured} onChange={event => onChange({ ...form, isFeatured: event.target.checked })} className="mt-0.5 size-4 accent-primary" />Đánh dấu bài viết nổi bật
      </label>
      <p className="text-xs leading-5 text-on-surface-variant">Mọi thay đổi tự lưu trên trình duyệt này. Chỉ khi đủ các mục trên, nháp mới được lưu lên hệ thống và hiện trong danh sách tin tức.</p>
    </aside>
  );
}
