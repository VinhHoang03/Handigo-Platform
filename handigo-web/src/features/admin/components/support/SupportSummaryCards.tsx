import type { SupportSummary } from "../../types/adminSupport.types";
import { formatDuration } from "./support.constants";
import { AlertCircle, CircleCheckBig, Clock, Inbox, UserX } from "lucide-react";
import { StatCard } from "../shared/StatCard";
export function SupportSummaryCards({ summary }: { summary: SupportSummary }) {
  const cards = [
    { icon: Inbox, label: "Đang tồn", value: summary.active, description: "Yêu cầu hỗ trợ cần tiếp tục xử lý" },
    { icon: AlertCircle, label: "Khẩn cấp", value: summary.urgentActive, description: "Ưu tiên xử lý ngay" },
    { icon: UserX, label: "Chưa phân công", value: summary.unassignedActive, description: "Chưa có người phụ trách" },
    { icon: CircleCheckBig, label: "Hoàn tất hôm nay", value: summary.resolvedToday, description: "Đã xử lý hoặc đóng" },
    { icon: Clock, label: "Thời gian xử lý TB", value: formatDuration(summary.averageResolutionMs), description: "Từ lúc tạo đến khi xử lý" },
  ];

  return (
    <section aria-label="Thống kê hỗ trợ toàn hệ thống, không phụ thuộc bộ lọc danh sách" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {cards.map((card) => (
        <StatCard key={card.label} {...card} />
      ))}
    </section>
  );
}
