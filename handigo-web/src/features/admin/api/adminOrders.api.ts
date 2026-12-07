import api from "@/api/client";
import { unwrap } from "@/api/response";
import type { AdminOrderFacets, AdminOrderList, AdminOrderQuery } from "../types/adminOrders.types";

export const adminOrdersApi = {
  list: async (query: AdminOrderQuery, signal?: AbortSignal) =>
    unwrap<AdminOrderList>(await api.get("/admin/orders", {
      params: {
        ...query,
        keyword: query.keyword || undefined,
        status: query.status || undefined,
        paymentStatus: query.paymentStatus || undefined,
        paymentMethod: query.paymentMethod || undefined,
        orderType: query.orderType || undefined,
        optionId: query.optionId || undefined,
        fromDate: query.fromDate || undefined,
        toDate: query.toDate || undefined,
      },
      signal,
    })),
  /** Số đơn theo từng giá trị bộ lọc, tính trên các bộ lọc còn lại. */
  facets: async (query: AdminOrderQuery, signal?: AbortSignal) =>
    unwrap<AdminOrderFacets>(await api.get("/admin/orders/facets", {
      params: {
        page: 1,
        limit: 1,
        keyword: query.keyword || undefined,
        status: query.status || undefined,
        paymentStatus: query.paymentStatus || undefined,
        paymentMethod: query.paymentMethod || undefined,
        orderType: query.orderType || undefined,
        optionId: query.optionId || undefined,
        fromDate: query.fromDate || undefined,
        toDate: query.toDate || undefined,
      },
      signal,
    })),
};
