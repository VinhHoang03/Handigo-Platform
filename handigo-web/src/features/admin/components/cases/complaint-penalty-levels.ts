import type { PenaltyType, ViolationSeverity } from "@/features/case-management/types/caseManagement.types";

export interface PenaltyLevel {
  label: string;
  description: string;
  severity: ViolationSeverity;
  penaltyType: PenaltyType;
  durationDays: number | null;
}

export const COMPLAINT_PENALTY_LEVELS: PenaltyLevel[] = [
  { label: "Nhẹ", description: "Cảnh cáo", severity: "LOW", penaltyType: "WARNING", durationDays: null },
  { label: "Trung bình", description: "Ngừng nhận đơn 3 ngày", severity: "MEDIUM", penaltyType: "RESTRICT_ORDER_RECEIVING", durationDays: 3 },
  { label: "Nặng", description: "Khóa tài khoản 7 ngày", severity: "HIGH", penaltyType: "TEMPORARY_SUSPEND", durationDays: 7 },
  { label: "Rất nặng", description: "Khóa vĩnh viễn", severity: "CRITICAL", penaltyType: "PERMANENT_BAN", durationDays: null },
];

/** Tái phạm trong thời gian theo dõi thì áp mức cao hơn một bậc. */
export const resolvePenaltyLevel = (index: number, recentViolationCount: number) =>
  COMPLAINT_PENALTY_LEVELS[Math.min(index + (recentViolationCount > 0 ? 1 : 0), COMPLAINT_PENALTY_LEVELS.length - 1)];
