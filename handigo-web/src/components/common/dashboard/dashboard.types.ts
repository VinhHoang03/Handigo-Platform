import type { LucideIcon } from "lucide-react";
export type DashboardRole = "CUSTOMER" | "PROVIDER" | "ADMIN";

export interface DashboardNavItem {
  icon: LucideIcon;
  label: string;
  path: string;
  matchPrefix?: boolean;
  /** Tên nhóm hiển thị trên thanh điều hướng quản trị. */
  group?: string;
  /** Nhãn rút gọn cho thanh điều hướng dưới trên điện thoại. */
  shortLabel?: string;
  pendingCount?: number;
  pendingLabel?: string;
  pendingStale?: boolean;
}

export interface DashboardSwitchConfig {
  label: string;
  path: string;
  variant: "outline" | "gradient";
}
