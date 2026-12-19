import { Types } from "mongoose";
import { Provider } from "../models/provider.model";
import { Order } from "../models/order.model";
import { OrderAssignment } from "../models/orderAssignment.model";
import { Violation } from "../models/violation.model";
import type { ProviderCandidate } from "./matching.service";
import { MIN_MATCHING_OPPORTUNITY_MS, PROVIDER_CANCELLATION_VIOLATION_TYPE,
  scoreMatchingProvider, selectMatchingBatch } from "../utils/providerMatching";

interface MatchingProfile extends ProviderCandidate {
  totalFeedbacks: number;
}

interface CompletionStats {
  _id: Types.ObjectId;
  completed: number;
  serviceCompleted: number;
}

interface CancellationStats {
  _id: Types.ObjectId;
  orders: Types.ObjectId[];
}

interface OpportunityStats {
  _id: Types.ObjectId;
  lastOpportunityAt: Date;
}

/** Chỉ dùng để chọn nhóm điều phối; danh sách công khai vẫn sắp theo khoảng cách. */
export async function selectDispatchProviders(candidates: MatchingProfile[], serviceId: string,
  radiusMeters: number, limit: number): Promise<ProviderCandidate[]> {
  if (!candidates.length || limit <= 0) return [];
  const providerIds = candidates.map(item => item.providerId);
  const userIds = candidates.map(item => item.userId);
  const now = new Date();
  const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const [ratingStats, completions, cancellations, violations, opportunities] = await Promise.all([
    Provider.aggregate<{ total: number; ratingSum: number }>([
      { $match: { verified: true, isDeleted: false, totalFeedbacks: { $gt: 0 } } },
      { $group: { _id: null, total: { $sum: "$totalFeedbacks" },
        ratingSum: { $sum: { $multiply: ["$averageRating", "$totalFeedbacks"] } } } },
    ]),
    Order.aggregate<CompletionStats>([
      { $match: { providerId: { $in: providerIds }, status: "completed", isDeleted: false } },
      { $group: { _id: "$providerId",
        completed: { $sum: { $cond: [{ $gte: ["$updatedAt", since] }, 1, 0] } },
        serviceCompleted: { $sum: { $cond: [{ $eq: ["$serviceId", new Types.ObjectId(serviceId)] }, 1, 0] } } } },
    ]),
    Order.aggregate<CancellationStats>([
      { $match: { isDeleted: false, $or: [
        { providerId: { $in: providerIds }, status: "cancelled", "cancellation.cancelledByRole": "provider",
          "cancellation.cancelledAt": { $gte: since, $lte: now } },
        { "reassignment.previousProviderIds": { $in: providerIds }, "reassignment.requestedAt": { $gte: since, $lte: now } },
      ] } },
      { $project: { providers: { $setUnion: [
        { $ifNull: ["$reassignment.previousProviderIds", []] },
        { $cond: [{ $and: [{ $eq: ["$status", "cancelled"] },
          { $eq: ["$cancellation.cancelledByRole", "provider"] }] }, ["$providerId"], []] },
      ] } } },
      { $unwind: "$providers" },
      { $match: { providers: { $in: providerIds } } },
      { $group: { _id: "$providers", orders: { $addToSet: "$_id" } } },
    ]),
    // Không lấy vi phạm khác trên cùng đơn làm bằng chứng lỗi hủy đơn.
    Violation.aggregate<CancellationStats>([
      { $match: { userId: { $in: userIds }, isDeleted: false, appliedAt: { $gte: since, $lte: now },
        violationType: PROVIDER_CANCELLATION_VIOLATION_TYPE,
        orderId: { $ne: null } } },
      { $group: { _id: "$userId", orders: { $addToSet: "$orderId" } } },
    ]),
    OrderAssignment.aggregate<OpportunityStats>([
      { $match: { providerId: { $in: providerIds }, isDeleted: false, assignedAt: { $lte: now },
        assignmentType: { $in: ["dispatch", "appointment"] }, $or: [
          { status: { $in: ["accepted", "rejected", "timeout"] } },
          { status: { $in: ["pending", "cancelled"] }, $expr: { $gte: [
            { $subtract: [{ $ifNull: ["$respondedAt", { $min: ["$responseDeadline", now] }] }, "$assignedAt"] },
            MIN_MATCHING_OPPORTUNITY_MS,
          ] } },
        ] } },
      { $group: { _id: "$providerId", lastOpportunityAt: { $max: "$assignedAt" } } },
    ]),
  ]);
  const completionByProvider = new Map(completions.map(item => [String(item._id), item]));
  const cancellationByProvider = new Map(cancellations.map(item => [String(item._id), item.orders]));
  const violationsByUser = new Map(violations.map(item => [String(item._id), new Set(item.orders.map(String))]));
  const opportunityByProvider = new Map(opportunities.map(item => [String(item._id), item.lastOpportunityAt]));
  const statistics = candidates.map(candidate => {
    const completed = completionByProvider.get(String(candidate.providerId));
    const confirmed = violationsByUser.get(String(candidate.userId));
    const faultCancellations = (cancellationByProvider.get(String(candidate.providerId)) ?? [])
      .filter(id => confirmed?.has(String(id))).length;
    return { ...candidate, completed: completed?.completed ?? 0,
      serviceCompleted: completed?.serviceCompleted ?? 0, faultCancellations,
      lastOpportunityAt: opportunityByProvider.get(String(candidate.providerId)) };
  });
  const totalCompleted = statistics.reduce((sum, item) => sum + item.completed, 0);
  const totalFaults = statistics.reduce((sum, item) => sum + item.faultCancellations, 0);
  const prior = {
    rating: ratingStats[0]?.total ? ratingStats[0].ratingSum / ratingStats[0].total : 4,
    reliability: totalCompleted + totalFaults ? totalCompleted / (totalCompleted + totalFaults) : 0.9,
  };
  return selectMatchingBatch(statistics.map(candidate => ({ ...candidate,
    ...scoreMatchingProvider(candidate, radiusMeters, prior),
  })), limit).map(({ totalFeedbacks: _feedbacks, completed: _completed, serviceCompleted: _serviceCompleted,
    faultCancellations: _faults, lastOpportunityAt: _opportunity, score: _score, scores: _scores, ...candidate }) => candidate);
}
