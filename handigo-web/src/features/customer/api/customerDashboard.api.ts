import api from "@/api/client";

export interface DashboardOrder {
  id: string;
  service: string;
  category: string;
  createdAt: string;
  completedAt: string | null;
  scheduledAt: string | null;
  status: string;
  spent: number;
  saved: number;
}

export async function getCustomerDashboard(signal: AbortSignal) {
  const response = await api.get<{ data: DashboardOrder[] }>("/dashboard/customer", { signal });
  return response.data.data;
}
