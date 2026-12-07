import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Eye, FileEdit, Save, Send } from "lucide-react";
import { useAuthStore } from "@/features/auth/store/auth.store";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { NewsArticleContent } from "@/features/content/components/NewsArticleContent";
import { toneChipClasses } from "@/utils/statusTone";
import { NewsRichTextEditor } from "../components/news/NewsRichTextEditor";
import { NewsEditorSidebar } from "../components/news/NewsEditorSidebar";
import { useNewsEditor } from "../components/news/useNewsEditor";

const focusRing = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20";
const actionBase = `inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;
const fieldClass = "w-full resize-y rounded-xl border border-transparent bg-transparent px-3 py-2 outline-none transition-colors placeholder:text-on-surface-variant/50 hover:border-outline-variant/60 focus:border-primary focus:ring-4 focus:ring-primary/15";

export default function AdminNewsEditorPage() {
  const { articleId } = useParams();
  const user = useAuthStore(state => state.user);
  const userId = user?.id ?? user?._id;
  if (!userId) return <p role="status">Đang tải tài khoản…</p>;
  return <NewsEditor key={`${userId}:${articleId ?? "new"}`} userId={userId} articleId={articleId} />;
}

function NewsEditor({ userId, articleId }: { userId: string; articleId?: string }) {
  const editor = useNewsEditor(userId, articleId);
  const [preview, setPreview] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);
  const { form, change } = editor;
  const busy = editor.isSaving || editor.isUploading;
  const published = editor.article?.status === "published";
  const ready = !editor.isLoading && !editor.loadError;
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link to="/admin/news" className={`-ml-2 inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/5 ${focusRing}`}><ArrowLeft size={18} aria-hidden="true" />Danh sách tin tức</Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-headline-md text-headline-md font-bold text-on-surface">{articleId ? "Chỉnh sửa bài viết" : "Soạn bài viết mới"}</h1>
            {ready && <span className={`rounded-full px-3 py-1 text-xs font-bold ${published ? toneChipClasses.success : toneChipClasses.neutral}`}>{published ? "Đã xuất bản" : "Bản nháp"}</span>}
          </div>
        </div>
        {ready && <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setPreview(!preview)} aria-pressed={preview} className={`${actionBase} border border-outline-variant text-on-surface hover:bg-surface-container-low`}>{preview ? <FileEdit size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}{preview ? "Tiếp tục soạn" : "Xem trước"}</button>
          <button type="button" disabled={busy} onClick={() => void editor.save("draft")} className={`${actionBase} border border-primary text-primary hover:bg-primary/5`}><Save size={18} aria-hidden="true" />{published ? "Lưu bản đang soạn" : "Lưu nháp"}</button>
          <button type="button" disabled={busy} onClick={() => void editor.save("published")} className={`${actionBase} bg-primary px-5 font-bold text-on-primary shadow-sm hover:bg-primary-hover active:bg-primary-pressed`}><Send size={18} aria-hidden="true" />{editor.isSaving ? "Đang lưu…" : published ? "Cập nhật bài viết" : "Xuất bản"}</button>
        </div>}
      </header>
      {editor.isLoading ? <div role="status" className="rounded-2xl bg-surface-container-low p-10 text-on-surface-variant">Đang tải bài viết…</div> : editor.loadError ?
        <div role="alert" className="rounded-xl border border-error/30 bg-error/5 p-5 text-error"><p>{editor.loadError}</p><button type="button" onClick={editor.retry} className="mt-3 min-h-11 font-semibold underline">Thử lại</button></div> : <>
          <div aria-live="polite" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-on-surface-variant">
            <span className="inline-flex items-center gap-2"><Check size={16} aria-hidden="true" />{editor.savedAt ? `Đã lưu trên trình duyệt lúc ${new Date(editor.savedAt).toLocaleTimeString("vi-VN")}` : "Thay đổi được tự lưu trên trình duyệt này"}</span>
            {editor.savedAt && <button type="button" disabled={busy} onClick={() => setDiscardOpen(true)} className={`min-h-10 rounded-lg px-2 font-semibold text-error hover:bg-error/5 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-error/20`}>Bỏ bản đang soạn</button>}
          </div>
          {editor.storageFailed && <p role="alert" className="flex items-start gap-3 rounded-xl bg-error/10 p-4 text-sm text-error"><AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />Trình duyệt không thể lưu bản đang soạn. Hãy sao chép nội dung hoặc lưu lên hệ thống trước khi rời trang.</p>}
          {editor.error && <p role="alert" className="flex items-start gap-3 rounded-xl bg-error/10 p-4 text-sm text-error"><AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{editor.error}</p>}
          {editor.notice && <p role="status" className="flex items-start gap-3 rounded-xl bg-primary/10 p-4 text-sm text-primary"><CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{editor.notice}</p>}
          <fieldset disabled={busy} className="grid min-w-0 items-start gap-6 disabled:opacity-70 xl:grid-cols-[minmax(0,1fr)_320px]">
            <legend className="sr-only">Soạn bài viết</legend>
            <div className="min-w-0 overflow-clip rounded-2xl border border-outline-variant/40 bg-surface-container-lowest">
              {preview ? <article aria-label="Xem trước bài viết" className="mx-auto max-w-3xl space-y-6 p-6 sm:p-10">
                <p className="text-sm font-semibold text-primary">{form.category}</p>
                <h2 className="break-words text-4xl font-bold leading-tight">{form.title || "Tiêu đề bài viết"}</h2>
                <p className="text-sm text-on-surface-variant">{form.authorName}</p>
                {form.coverImage && <img src={form.coverImage} alt={form.title || "Ảnh bìa"} className="aspect-[16/9] w-full rounded-xl object-cover" />}
                <p className="text-xl font-medium leading-8">{form.excerpt}</p>
                <div className="space-y-6 break-words whitespace-pre-wrap text-base leading-8 text-on-surface-variant"><NewsArticleContent content={form.content} richContent={form.richContent} /></div>
              </article> : <>
                <div className="space-y-6 px-4 py-6 sm:px-8 sm:py-8">
                  <label className="block"><span className="mb-1 flex items-baseline justify-between px-3 text-sm font-semibold text-on-surface-variant">Tiêu đề bài viết<span className="text-xs font-normal tabular-nums">{form.title.length}/200</span></span>
                    <textarea rows={2} maxLength={200} value={form.title} onChange={event => change({ ...form, title: event.target.value })} placeholder="Nhập tiêu đề bài viết…" className={`${fieldClass} text-3xl font-bold leading-tight text-on-surface sm:text-4xl`} />
                  </label>
                  <label className="block"><span className="mb-1 flex items-baseline justify-between px-3 text-sm font-semibold text-on-surface-variant">Mô tả ngắn<span className="text-xs font-normal tabular-nums">{form.excerpt.length}/500</span></span>
                    <textarea rows={3} maxLength={500} value={form.excerpt} onChange={event => change({ ...form, excerpt: event.target.value })} placeholder="Tóm tắt nội dung để người đọc nắm được điểm chính…" className={`${fieldClass} text-lg leading-8`} />
                  </label>
                </div>
                <NewsRichTextEditor key={`${editor.article?.updatedAt ?? "new"}:${editorRevision}`} content={form.content} richContent={form.richContent} disabled={busy} onChange={(content, richContent) => change({ ...form, content, richContent })} />
              </>}
            </div>
            <NewsEditorSidebar form={form} onChange={change} isUploading={editor.isUploading} onUpload={file => {
              void editor.uploadCover(file).then(url => { if (url) change({ ...form, coverImage: url }); });
            }} />
          </fieldset>
        </>}
      <ConfirmDialog open={discardOpen} title="Bỏ bản đang soạn?" message="Các thay đổi chưa lưu lên hệ thống sẽ bị bỏ. Bài viết đã lưu trên hệ thống được giữ nguyên." variant="danger"
        confirmLabel="Bỏ bản đang soạn" cancelLabel="Tiếp tục soạn"
        onCancel={() => setDiscardOpen(false)} onConfirm={() => { editor.discard(); setDiscardOpen(false); setEditorRevision(value => value + 1); }} />
    </div>
  );
}
