import type { Order, OrderCustomer } from '@/types/booking';
import { getAppliedQuotationDeposit, getDirectRepairPayment } from '@/utils/quotationPayment';
import type { OrderAssignment } from '../types/providerOrder.types';

export const currencyFormatter = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

export function formatMoney(value?: number) {
  return currencyFormatter.format(typeof value === 'number' && Number.isFinite(value) ? value : 0);
}

export function formatProviderOrderAmount(order: Order) {
  if (order.inspectionRequired) {
    return typeof order.quotationFinalAmount === 'number'
      ? formatMoney(getDirectRepairPayment(order.quotationFinalAmount, getAppliedQuotationDeposit(order)))
      : 'Chưa báo giá';
  }
  return formatMoney(order.pricing?.providerEarningAmount);
}

export function formatDateTime(value?: string | null) {
  if (!value) return 'Chưa chọn thời gian';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Chưa chọn thời gian';
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function getCustomer(order: Order): OrderCustomer | null {
  return typeof order.customerId === 'object' ? order.customerId : null;
}

export function getOrderRecipient(order: Order) {
  const customer = getCustomer(order);
  return {
    fullName: order.addressId?.recipientName?.trim() || customer?.fullName || 'Khách hàng',
    phone: order.addressId?.recipientPhone?.trim() || customer?.phone || '',
  };
}

export function shortAddress(order: Order) {
  const address = order.addressId;
  if (!address) return '';
  return address.fullAddress?.trim() || [address.ward, address.province].filter(Boolean).join(', ');
}

export const QUOTATION_DECLINED_REASON = 'Khách hàng không đồng ý báo giá';

export function getProviderCancellationReasons(order: Order) {
  const arrived = Boolean(order.arrival && order.arrival.providerId === order.providerId?._id);
  return [
    ...(arrived && order.inspectionRequired && order.status === 'accepted' ? [QUOTATION_DECLINED_REASON] : []),
    ...(arrived ? ['Không thể sửa chữa hoặc thực hiện dịch vụ'] : ['Không thể đến địa chỉ khách hàng']),
    'Khách hàng cung cấp thông tin chưa đầy đủ',
    ...(!arrived ? ['Không thể liên hệ với khách hàng'] : []),
    ...(!arrived && order.orderType !== 'normal' ? ['Lịch hẹn không còn phù hợp'] : []),
    'Lý do khác',
  ];
}

export function getOrderFromAssignment(assignment: OrderAssignment): Order | null {
  return typeof assignment.orderId === 'object' ? assignment.orderId : null;
}

export function getPaymentMethodLabel(method: string) {
  switch (method) {
    case 'wallet':
      return 'Ví HandiGo';
    case 'bank':
      return 'Thanh toán trực tuyến';
    case 'cash':
      return 'Tiền mặt';
    default:
      return method;
  }
}

export function getAssignmentCountdown(deadline: string) {
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) return 'Hết hạn';
  const seconds = Math.floor(diff / 1000);
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
