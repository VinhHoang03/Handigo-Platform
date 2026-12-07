import api from '@/api/client';
import type { ProviderRewardHistory, ProviderRewardWeek } from '../types/providerRewards.types';

const data = <T>(response: { data: { data: T } }) => response.data.data;

export const providerRewardsApi = {
  /** Bỏ trống `weekStart` để máy chủ trả về tuần hiện tại. */
  week: async (weekStart?: string) =>
    data<ProviderRewardWeek>(await api.get('/providers/me/rewards', { params: { weekStart } })),
  history: async (before?: string) =>
    data<ProviderRewardHistory>(await api.get('/providers/me/rewards/history', { params: { before } })),
};
