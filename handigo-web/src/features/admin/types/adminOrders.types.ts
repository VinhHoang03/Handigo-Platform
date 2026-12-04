export type AdminOrderPaymentStatus = 'unpaid' | 'partially_paid' | 'paid' | 'refunded';
export type AdminOrderPaymentMethod = 'wallet' | 'bank' | 'cash';

export interface AdminOrderQuery {
  page: number;
  limit: number;
  keyword?: string;
  status?: string;
  paymentStatus?: AdminOrderPaymentStatus;
  paymentMethod?: AdminOrderPaymentMethod;
  orderType?: AdminOrderListItem['orderType'];
  optionId?: string;
  fromDate?: string;
  toDate?: string;
}

export interface AdminOrderOptionFacet {
  optionId: string;
  name: string;
  count: number;
}

export interface AdminOrderListItem {
  _id: string;
  orderCode: string;
  serviceId: { _id: string; name: string; image?: string | null; coverImage?: string | null } | null;
  customerId: { _id: string; fullName: string; phone?: string } | null;
  providerId: { _id: string; userId?: { _id: string; fullName: string } | null } | null;
  orderType: 'normal' | 'urgent' | 'scheduled' | 'recurring';
  scheduledAt?: string | null;
  status: string;
  paymentMethod: AdminOrderPaymentMethod;
  paymentStatus: AdminOrderPaymentStatus;
  pricing: { totalPaidAmount: number };
  createdAt: string;
}

export interface AdminOrderList {
  items: AdminOrderListItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

/** Số đơn theo từng giá trị của mỗi bộ lọc, tính theo các bộ lọc còn lại. */
export interface AdminOrderFacets {
  status: Record<string, number>;
  paymentStatus: Record<string, number>;
  paymentMethod: Record<string, number>;
  orderType: Record<string, number>;
  options: AdminOrderOptionFacet[];
}
