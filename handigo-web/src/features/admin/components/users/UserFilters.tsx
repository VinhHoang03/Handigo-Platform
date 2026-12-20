import { AdminFilterBar } from "@/components/common/dashboard/AdminFilterBar";
import { FormSelect } from '@/components/common/FormSelect';
import { AdminSearchField } from '../shared/AdminSearchField';
import type { AdminQuery } from '../../types/admin.types';

export function UserFilters({
  query,
  onChange,
}: {
  query: AdminQuery;
  onChange: (query: AdminQuery) => void;
}) {
  return (
    <AdminFilterBar
      search={
        <AdminSearchField
          id="admin-user-keyword" compact
          placeholder="Tìm theo tên hoặc email…"
          value={query.keyword || ''}
          onValueChange={(value) => onChange({ ...query, keyword: value, page: 1 })}
        />
      }
      activeCount={[query.role, query.status].filter(Boolean).length}
      fieldsClassName="sm:grid-cols-2"
    >
      <FormSelect
        id="admin-user-role"
        label="Vai trò"
        value={query.role || ''}
        onValueChange={(value) => onChange({ ...query, role: value, page: 1 })}
      >
        <option value="">Tất cả vai trò</option>
        <option value="CUSTOMER">Khách hàng</option>
        <option value="PROVIDER">Thợ</option>
        <option value="ADMIN">Quản trị viên</option>
      </FormSelect>
      <FormSelect
        id="admin-user-status"
        label="Trạng thái"
        value={query.status || ''}
        onValueChange={(value) => onChange({ ...query, status: value, page: 1 })}
      >
        <option value="">Tất cả trạng thái</option>
        <option value="active">Hoạt động</option>
        <option value="locked">Bị khóa</option>
      </FormSelect>
    </AdminFilterBar>
  );
}
