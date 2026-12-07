import { useEffect, useState } from 'react';
import { Modal } from '@/components/common/Modal';
import { AsyncState } from '@/components/common/AsyncState';
import { feedbackApi, type AdminFeedbackDetail } from '@/features/feedback/api/feedback.api';
import { BookingStatusTimeline } from '@/features/booking/components/detail/BookingStatusTimeline';
import { buildOrderTimeline } from '@/features/booking/components/detail/bookingDetailTimeline';
import { orderTypeLabels } from '@/features/provider/utils/providerOrderDetailLabels';
import { getOrderStatusMeta } from '@/utils/orderStatus';
import { getErrorMessage } from '@/utils/apiError';
import { adminDashboardApi } from '../../api/adminDashboard.api';
import type { Feedback } from '@/features/feedback/types/feedback.types';
import { AdminCustomerCard } from '../orders/detail/AdminCustomerCard';
import { AdminFeedbackPanel } from '../orders/detail/AdminFeedbackPanel';
import { AdminOrderInfoSection } from '../orders/detail/AdminOrderInfoSection';
import { AdminProviderCard } from '../orders/detail/AdminProviderCard';

export function AdminFeedbackDetailModal({ feedbackId, orderId, onClose }: { onClose: () => void } & ({ feedbackId: string; orderId?: never } | { orderId: string; feedbackId?: never })) {
  const [data, setData] = useState<(Omit<AdminFeedbackDetail, 'feedback'> & { feedback: Feedback | null }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const request = orderId
      ? adminDashboardApi.orderDetail(orderId).then((value) => ({ ...value, feedback: value.feedback ?? null }))
      : feedbackApi.adminDetail(feedbackId ?? '');
    request
      .then((value) => { if (active) setData(value); })
      .catch((requestError: unknown) => { if (active) setError(getErrorMessage(requestError, 'Không thể tải chi tiết đơn hàng.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [feedbackId, orderId, attempt]);
  const retry = () => { setLoading(true); setError(''); setAttempt((value) => value + 1); };
  const order = data?.order;
  const address = order?.addressId;
  const addressLine = address?.fullAddress || [address?.detailAddress, address?.ward, address?.district, address?.province].filter(Boolean).join(', ');
  const status = order ? getOrderStatusMeta(order.status) : null;

  return <Modal open title={orderId ? 'Chi tiết đơn hàng' : 'Chi tiết đơn hàng và đánh giá'} onClose={onClose} size="xl">
    <AsyncState loading={loading} error={error} empty={!data} onRetry={retry}>
      {data && <div className="space-y-4">
        {order && status ? <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            <AdminOrderInfoSection order={order} quotation={data.quotation} status={status} />
            <div className="grid divide-y divide-outline-variant/30 overflow-hidden rounded-3xl border border-outline-variant/30 bg-surface-container-lowest md:grid-cols-2 md:divide-x md:divide-y-0">
              <AdminCustomerCard order={order} addressLine={addressLine} orderType={orderTypeLabels[order.orderType]} />
              <AdminProviderCard order={order} feedback={data.feedback} />
            </div>
          </div>
          <div className="min-w-0 lg:sticky lg:top-0">
            <BookingStatusTimeline status={order.status} statusLabel={status.label} timeline={buildOrderTimeline(order)} />
          </div>
        </div> : <>
          <p role="status" className="rounded-xl bg-surface-container-low p-4 text-sm">Đơn hàng không còn tồn tại. Thông tin đánh giá vẫn được hiển thị bên dưới.</p>
          <AdminFeedbackPanel feedback={data.feedback} />
        </>}
      </div>}
    </AsyncState>
  </Modal>;
}
