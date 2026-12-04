import { Star } from 'lucide-react';
import { formatDateTime } from '@/features/provider/utils/providerOrder.utils';
import type { Feedback } from '@/features/feedback/types/feedback.types';
import { AdminEvidenceImages } from './AdminEvidenceImages';

/** Đánh giá của khách và phản hồi của thợ cho một đơn. `embedded` = nằm trong thẻ khác, không có khung riêng. */
export function AdminFeedbackPanel({ feedback, embedded = false }: { feedback: Feedback | null; embedded?: boolean }) {
  return <section className={embedded ? 'min-w-0' : 'min-w-0 rounded-3xl border border-outline-variant/30 bg-surface-container-lowest p-4 sm:p-5'}>
    <div className="flex min-h-6 items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-on-surface">
        <Star size={18} aria-hidden="true" className="shrink-0 text-primary" />
        Khách đánh giá đơn này
      </h3>
      {feedback && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold" aria-label={`${feedback.rating} trên 5 sao`}>
        <Star size={14} fill="currentColor" aria-hidden="true" className="text-amber-500" />
        {feedback.rating.toLocaleString('vi-VN')}/5
      </span>}
    </div>
    {feedback ? <div className="mt-3 space-y-3">
      <time dateTime={feedback.createdAt} className="block text-xs text-on-surface-variant">{formatDateTime(feedback.createdAt)}</time>
      {feedback.comment && <p className="whitespace-pre-wrap break-words text-sm leading-6">{feedback.comment}</p>}
      <AdminEvidenceImages images={feedback.images} label="Ảnh đánh giá" />
      {feedback.providerReply && <div className="space-y-2 rounded-2xl bg-surface-container-low p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h4 className="text-sm font-semibold">Thợ phản hồi</h4>
          {feedback.providerReply.repliedAt && <time dateTime={feedback.providerReply.repliedAt} className="text-xs text-on-surface-variant">{formatDateTime(feedback.providerReply.repliedAt)}</time>}
        </div>
        {feedback.providerReply.content && <p className="whitespace-pre-wrap break-words text-sm leading-6">{feedback.providerReply.content}</p>}
        <AdminEvidenceImages images={feedback.providerReply.images} label="Ảnh phản hồi của thợ" />
      </div>}
    </div> : <p className="mt-3 text-sm text-on-surface-variant">Đơn hàng chưa có đánh giá.</p>}
  </section>;
}
