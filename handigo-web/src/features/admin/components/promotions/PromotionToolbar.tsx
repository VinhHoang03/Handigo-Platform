import { FormSelect } from "@/components/common/FormSelect";
import { TableToolbar } from "@/components/common/dashboard/TableToolbar";
import type { VoucherQuery } from "../../types/voucher.types";

export function PromotionToolbar({
  query,
  onQueryChange,
}: {
  query: VoucherQuery;
  onQueryChange: (query: VoucherQuery) => void;
}) {
  return (
    <TableToolbar
      activeFilterCount={Number(Boolean(query.source && query.source !== "all")) + Number(Boolean(query.status))}
      search={{
        value: query.search || "",
        onChange: (value) => onQueryChange({ ...query, search: value, page: 1 }),
        placeholder: "Tìm theo mã, tên hoặc mô tả...",
      }}
      filters={<>
        <FormSelect
          id="admin-voucher-source" label="Nguồn mã"
          value={query.source || "all"}
          onValueChange={(value) => onQueryChange({ ...query, source: value as VoucherQuery["source"], page: 1 })}
        >
          <option value="all">Tất cả mã</option>
          <option value="public">Mã thông thường</option>
          <option value="reward">Mã đổi điểm</option>
        </FormSelect>
        <FormSelect
          id="admin-voucher-status" label="Trạng thái"
          value={query.status || ""}
          onValueChange={(value) => onQueryChange({ ...query, status: value as VoucherQuery["status"], page: 1 })}
        >
          <option value="">Tất cả trạng thái</option>
          <option value="ACTIVE">Hoạt động</option>
          <option value="INACTIVE">Tạm dừng</option>
          <option value="EXPIRED">Hết hạn</option>
        </FormSelect>
        </>
      }
    />
  );
}
