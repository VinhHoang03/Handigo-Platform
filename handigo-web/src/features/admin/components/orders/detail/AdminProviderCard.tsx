import { Phone, Star, UserRound } from 'lucide-react';
import { InitialsAvatar } from '@/components/common/InitialsAvatar';
import type { Order } from '@/types/booking';
import type { Feedback } from '@/features/feedback/types/feedback.types';
import { AdminFeedbackPanel } from './AdminFeedbackPanel';

/** Thông tin thợ kèm điểm đánh giá trung bình, đánh giá của khách và phản hồi của thợ cho đơn này. */
export function AdminProviderCard({ order, feedback }: { order: Order; feedback: Feedback | null }) {
  const provider = order.providerId;
  const user = provider?.userId;
  const hasRating = (provider?.totalFeedbacks ?? 0) > 0;
  return <section className="min-w-0 p-4 sm:p-6">
    <h3 className="flex items-center gap-2 font-bold"><UserRound size={20} aria-hidden="true" className="text-primary" />Thợ thực hiện</h3>
    <div className="mt-4 flex items-center gap-3">
      <InitialsAvatar name={user?.fullName || 'Thợ'} src={user?.avatar} className="h-12 w-12 shrink-0" rounded="rounded-xl" />
      <div className="min-w-0">
        <p className="break-words font-semibold">{user?.fullName || 'Chưa có thông tin'}</p>
        {provider?.averageRating !== undefined && <p className="mt-1 inline-flex items-center gap-1 text-sm" aria-label={hasRating ? `Đánh giá trung bình ${provider.averageRating} trên 5 sao` : 'Thợ chưa có đánh giá'}>
          <Star size={14} fill="currentColor" aria-hidden="true" className="text-amber-500" />
          <span className="font-bold">{hasRating ? provider.averageRating.toLocaleString('vi-VN', { maximumFractionDigits: 1 }) : '—'}</span>
          <span className="text-xs text-on-surface-variant">{hasRating ? `(${provider.totalFeedbacks} đánh giá)` : 'Chưa có đánh giá'}</span>
        </p>}
      </div>
    </div>
    <div className="mt-4 flex gap-3 border-t border-outline-variant/25 pt-4">
      <Phone aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-primary" />
      <div className="min-w-0">
        <p className="text-xs text-on-surface-variant">Số điện thoại</p>
        <p className="mt-0.5 break-words text-sm font-semibold">{user?.phone || 'Chưa cập nhật'}</p>
      </div>
    </div>
    <div className="mt-4 border-t border-outline-variant/25 pt-4"><AdminFeedbackPanel embedded feedback={feedback} /></div>
  </section>;
}
