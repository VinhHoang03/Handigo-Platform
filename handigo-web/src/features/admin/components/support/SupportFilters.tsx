import { AdminFilterBar } from "@/components/common/dashboard/AdminFilterBar";
import { FormSelect } from "@/components/common/FormSelect";
import { Search } from "lucide-react";
import type { FormEvent } from "react";
import type { SupportTicketQuery } from "../../types/adminSupport.types";
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from "./support.constants";

interface SupportFiltersProps {
  query: SupportTicketQuery;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onSubmitSearch: (event: FormEvent) => void;
  onFilterChange: <K extends keyof SupportTicketQuery>(key: K, value: SupportTicketQuery[K]) => void;
}

export function SupportFilters({ query, searchInput, onSearchInputChange, onSubmitSearch, onFilterChange }: SupportFiltersProps) {
  return (
    <AdminFilterBar
      search={
        <form onSubmit={onSubmitSearch} className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Tìm kiếm yêu cầu hỗ trợ</span>
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            <input
              value={searchInput}
              onChange={(event) => onSearchInputChange(event.target.value)}
              maxLength={100}
              placeholder="Tìm theo tiêu đề hoặc nội dung..."
              className="application-search"
            />
          </label>
          <button type="submit" className="rounded-xl bg-primary px-5 font-semibold text-on-primary">Tìm</button>
        </form>
      }
      activeCount={[query.status, query.category, query.priority, query.assignment].filter(Boolean).length}
      fieldsClassName="sm:grid-cols-2 xl:grid-cols-4"
    >
      <FormSelect id="admin-support-status" label="Trạng thái" value={query.status ?? ""} onValueChange={(value) => onFilterChange("status", value as SupportTicketQuery["status"])}>
        <option value="">Tất cả trạng thái</option>
        {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </FormSelect>
      <FormSelect id="admin-support-category" label="Danh mục" value={query.category ?? ""} onValueChange={(value) => onFilterChange("category", value as SupportTicketQuery["category"])}>
        <option value="">Tất cả danh mục</option>
        {Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </FormSelect>
      <FormSelect id="admin-support-priority" label="Mức ưu tiên" value={query.priority ?? ""} onValueChange={(value) => onFilterChange("priority", value as SupportTicketQuery["priority"])}>
        <option value="">Tất cả mức ưu tiên</option>
        {Object.entries(PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </FormSelect>
      <FormSelect id="admin-support-assignment" label="Phân công" value={query.assignment ?? ""} onValueChange={(value) => onFilterChange("assignment", value as SupportTicketQuery["assignment"])}>
        <option value="">Tất cả phân công</option>
        <option value="unassigned">Chưa phân công</option>
        <option value="assigned">Đã phân công</option>
      </FormSelect>
    </AdminFilterBar>
  );
}
