import api from '@/api/client';
import type { AdminApplication, AdminQuery, AdminUser, AdminWithdrawal, ListResult } from '../types/admin.types';
import type { Category } from '@/features/provider-application/types/providerApplication.types';

const data = <T>(response: { data: { data: T } }) => response.data.data;
export const adminApi = {
  users: async (query: AdminQuery) => data<ListResult<AdminUser>>(await api.get('/admin/users', { params: {
    ...query,
    role: query.role || undefined,
    status: query.status || undefined,
  } })),
  user: async (id: string) => data<AdminUser>(await api.get(`/admin/users/${id}`)),
  updateUserStatus: async (id: string, status: 'active' | 'locked') => data<AdminUser>(await api.patch(`/admin/users/${id}/status`, { status })),
  applications: async (query: AdminQuery) => data<ListResult<AdminApplication>>(await api.get('/admin/provider-applications', { params: {
    ...query,
    status: query.status || undefined,
    applicationType: query.applicationType || undefined,
    categoryId: query.categoryId || undefined,
    fromDate: query.fromDate || undefined,
    toDate: query.toDate || undefined,
  } })),
  application: async (id: string) => data<AdminApplication>(await api.get(`/admin/provider-applications/${id}`)),
  applicationIdentityNumber: async (id: string) =>
    data<{ documentNumber: string | null }>(await api.get(`/admin/provider-applications/${id}/identity-number`)).documentNumber,
  applicationCertificateNumber: async (id: string, certificateId: string) =>
    data<{ certificateNumber: string | null }>(await api.get(`/admin/provider-applications/${id}/certificates/${certificateId}/number`)).certificateNumber,
  review: async (
    id: string,
    status: 'approved' | 'rejected',
    rejectionReason?: string,
    rejectionNotes?: string,
  ) => data<AdminApplication>(await api.patch(`/admin/provider-applications/${id}/review`, {
    status,
    rejectionReason,
    rejectionNotes,
  })),
  categories: async () => data<Category[]>(await api.get('/categories/active')),
  withdrawals: async (query: AdminQuery) => data<ListResult<AdminWithdrawal>>(await api.get('/withdrawals/admin', { params: query })),
  approveWithdrawal: async (id: string, adminNote?: string) => data<AdminWithdrawal>(await api.patch(`/withdrawals/admin/${id}/approve`, { adminNote })),
  rejectWithdrawal: async (id: string, adminNote?: string) => data<AdminWithdrawal>(await api.patch(`/withdrawals/admin/${id}/reject`, { adminNote })),
};
