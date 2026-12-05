import { FormSelect } from "@/components/common/FormSelect";
import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { AutomaticReviewControl } from "@/features/admin/ai/AutomaticReviewControl";
import { TableToolbar } from "@/components/common/dashboard/TableToolbar";
import type { SuggestionStatus, SuggestionType } from "../types/serviceSuggestion.types";

interface SuggestionListHeaderProps {
  status: SuggestionStatus | "";
  onStatusChange: (value: SuggestionStatus | "") => void;
  suggestionType: SuggestionType | "";
  onSuggestionTypeChange: (value: SuggestionType | "") => void;
  count: number;
  onRefresh: () => void;
  loading: boolean;
}

/** Tiêu đề trang + bộ lọc trạng thái/loại đề xuất, tách khỏi trang chính để giữ dưới 200 dòng. */
export function SuggestionListHeader({
  status,
  onStatusChange,
  suggestionType,
  onSuggestionTypeChange,
  count,
  onRefresh,
  loading,
}: SuggestionListHeaderProps) {
  return (
    <>
      <header className="admin-page-header">
        <div>
          <AdminPageTitle title="Quản lý đề xuất dịch vụ và danh mục" />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <AutomaticReviewControl feature="service_suggestion" onClose={onRefresh} />
          <AdminRefreshButton onRefresh={onRefresh} loading={loading} />
        </div>
      </header>

      <TableToolbar
        filters={
          <>
            <FormSelect
              id="suggestion-status" label="Trạng thái"
              value={status}
              onValueChange={(value) => onStatusChange(value as SuggestionStatus | "")}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="pending">Chờ duyệt</option>
              <option value="approved">Đã duyệt</option>
              <option value="rejected">Từ chối</option>
            </FormSelect>
            <FormSelect
              id="suggestion-type" label="Loại đề xuất"
              value={suggestionType}
              onValueChange={(value) => onSuggestionTypeChange(value as SuggestionType | "")}
            >
              <option value="">Tất cả loại đề xuất</option>
              <option value="service">Dịch vụ</option>
              <option value="category">Danh mục</option>
            </FormSelect>
          </>
        }
        actions={
          <div className="flex items-center rounded-lg bg-surface-container-low px-4 py-2.5 text-sm font-medium text-on-surface-variant">
            {count} đề xuất
          </div>
        }
      />
    </>
  );
}
