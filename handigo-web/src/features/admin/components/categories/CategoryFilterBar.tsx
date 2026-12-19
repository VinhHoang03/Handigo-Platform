import { FormSelect } from "@/components/common/FormSelect";
import { TableToolbar } from '@/components/common/dashboard/TableToolbar';
import { Plus } from "lucide-react";

interface CategoryFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  sortOrder: 'asc' | 'desc';
  onSortOrderChange: (value: 'asc' | 'desc') => void;
  onCreate: () => void;
}

/** Thanh tìm kiếm + lọc trạng thái phía trên bảng danh mục. */
export function CategoryFilterBar({ search, onSearchChange, statusFilter, onStatusFilterChange, sortOrder, onSortOrderChange, onCreate }: CategoryFilterBarProps) {
  return (
    <TableToolbar
      activeFilterCount={Number(Boolean(statusFilter)) + Number(sortOrder === "desc")}
      fieldsClassName="sm:grid-cols-2"
      search={{ value: search, onChange: onSearchChange, placeholder: 'Tìm kiếm danh mục...' }}
      filters={
        <>
          <FormSelect
            value={statusFilter}
            id="admin-category-status" label="Trạng thái"
            onValueChange={(value) => onStatusFilterChange(value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="true">Hoạt động</option>
            <option value="false">Tạm ngưng</option>
          </FormSelect>
          <FormSelect
            value={sortOrder}
            onValueChange={(value) => onSortOrderChange(value as 'asc' | 'desc')}
            id="admin-category-sort" label="Sắp xếp"
          >
            <option value="asc">Tên A–Z</option>
            <option value="desc">Tên Z–A</option>
          </FormSelect>
        </>
      }
      actions={
        <>
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 font-bold text-on-primary shadow-sm transition-colors hover:bg-primary-hover active:bg-primary-pressed"
          >
            <Plus aria-hidden="true" size={20} />
            Thêm danh mục
          </button>
        </>
      }
    />
  );
}
