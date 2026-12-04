export type ProviderRewardStatus = 'open' | 'pending' | 'settled' | 'inactive';

export interface ProviderRewardMilestone {
  diamonds: number;
  amount: number;
}

export interface ProviderRewardSummary {
  diamonds: number;
  completed: number;
  cancelled: number;
  completionRate: number | null;
  cancellationRate: number | null;
  averageRating: number | null;
  ratingCount: number;
  completionMet: boolean;
  cancellationMet: boolean;
  ratingMet: boolean;
  eligible: boolean;
  amount: number;
}

export interface ProviderRewardWeek {
  weekStart: string;
  status: ProviderRewardStatus;
  programActive: boolean;
  milestones: ProviderRewardMilestone[];
  summary: ProviderRewardSummary | null;
}

export interface ProviderRewardHistory {
  items: { weekStart: string; settledAt: string; summary: ProviderRewardSummary }[];
  nextBefore: string | null;
}
