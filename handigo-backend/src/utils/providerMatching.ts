export const MATCHING_ALGORITHM_VERSION = "HANDIGO_MATCHING_V1";
export const MIN_MATCHING_OPPORTUNITY_MS = 5_000;
// Loại vi phạm ghi rõ trách nhiệm hủy đơn; không suy đoán từ nội dung tự do hoặc vi phạm khác.
export const PROVIDER_CANCELLATION_VIOLATION_TYPE = "provider_cancellation";

export interface MatchingScores {
  distance: number;
  rating: number;
  reliability: number;
  experience: number;
}

export interface MatchingSelection {
  version: string;
  reason: "quality" | "opportunity" | "weighted";
  score: number;
  scores: MatchingScores;
}

export interface MatchingStatistics {
  completed: number;
  faultCancellations: number;
  serviceCompleted: number;
  lastOpportunityAt?: Date | null;
}

export interface MatchingScoreInput extends MatchingStatistics {
  distanceMeters: number;
  averageRating: number;
  totalFeedbacks: number;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function scoreMatchingProvider(input: MatchingScoreInput, radiusMeters: number,
  prior: { rating: number; reliability: number }) {
  const count = clamp(input.totalFeedbacks, 0, Number.MAX_SAFE_INTEGER);
  const completed = clamp(input.completed, 0, Number.MAX_SAFE_INTEGER);
  const cancelled = clamp(input.faultCancellations, 0, Number.MAX_SAFE_INTEGER);
  const scores: MatchingScores = {
    distance: Number.isFinite(input.distanceMeters) && input.distanceMeters >= 0
      ? 100 * (1 - clamp(input.distanceMeters / Math.max(radiusMeters, 1), 0, 1)) : 0,
    // Mười đánh giá và mười kết quả trung lập giúp thợ mới không bắt đầu từ điểm 0.
    rating: clamp(20 * (count * clamp(input.averageRating, 0, 5) + 10 * clamp(prior.rating, 0, 5)) / (count + 10), 0, 100),
    reliability: clamp(100 * (completed + 10 * clamp(prior.reliability, 0, 1)) / (completed + cancelled + 10), 0, 100),
    experience: 100 * Math.min(Math.log1p(clamp(input.serviceCompleted, 0, Number.MAX_SAFE_INTEGER)) / Math.log1p(50), 1),
  };
  const score = 0.4 * scores.distance + 0.25 * scores.rating
    + 0.25 * scores.reliability + 0.1 * scores.experience;
  return { score, scores };
}

export interface ScoredMatchingCandidate {
  providerId: { toString(): string };
  distanceMeters: number;
  score: number;
  scores: MatchingScores;
  lastOpportunityAt?: Date | null;
}

export function selectMatchingBatch<T extends ScoredMatchingCandidate>(
  candidates: T[], limit: number, random: () => number = Math.random,
): Array<T & { matchingSelection: MatchingSelection }> {
  const remaining = [...new Map(candidates.map(item => [item.providerId.toString(), item])).values()];
  const result: Array<T & { matchingSelection: MatchingSelection }> = [];
  const count = Math.min(remaining.length, Math.max(0, Math.floor(limit)));
  const compareQuality = (a: T, b: T) => b.score - a.score
    || a.distanceMeters - b.distanceMeters || a.providerId.toString().localeCompare(b.providerId.toString());
  while (result.length < count) {
    const reason = result.length === 0 ? "quality" : result.length === 1 ? "opportunity" : "weighted";
    let index = 0;
    if (reason === "quality") remaining.sort(compareQuality);
    else if (reason === "opportunity") {
      remaining.sort((a, b) => (a.lastOpportunityAt?.getTime() ?? 0)
        - (b.lastOpportunityAt?.getTime() ?? 0) || compareQuality(a, b));
    } else {
      const weights = remaining.map(item => 1 + 4 * (clamp(item.score, 0, 100) / 100) ** 2);
      let target = clamp(random(), 0, 1 - Number.EPSILON) * weights.reduce((sum, weight) => sum + weight, 0);
      index = weights.length - 1;
      for (let i = 0; i < weights.length; i++) {
        target -= weights[i];
        if (target < 0) { index = i; break; }
      }
    }
    const [candidate] = remaining.splice(index, 1);
    result.push({ ...candidate, matchingSelection: {
      version: MATCHING_ALGORITHM_VERSION, reason, score: candidate.score, scores: candidate.scores,
    } });
  }
  return result;
}
