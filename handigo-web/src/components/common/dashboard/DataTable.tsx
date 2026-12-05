import { Fragment, type ReactNode } from "react";

/**
 * Bảng dữ liệu dùng chung cho các trang admin (title → filter → bảng → phân
 * trang). Component thuần hiển thị: không tự fetch, không giữ state — nơi gọi
 * truyền `rows` đã lọc/phân trang sẵn.
 *
 * Cột số/tiền/ngày nên thêm `tabular-nums` vào `className` để các chữ số
 * thẳng hàng theo chiều dọc.
 */
export interface DataTableColumn<T> {
  /** Khoá duy nhất của cột, dùng làm React key cho ô đầu/thân. */
  key: string;
  header: ReactNode;
  /** Áp cho cả ô đầu và ô thân, ví dụ `"text-right tabular-nums"`. */
  className?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: Array<DataTableColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  /** Hiển thị khi `rows` rỗng. Mặc định một dòng chữ trung tính. */
  emptyState?: ReactNode;
  onRowClick?: (row: T) => void;
  expandedRowKey?: string;
  renderExpandedRow?: (row: T) => ReactNode;
  /** Lớp `min-w-*` cho `<table>` — chỉnh khi bảng có nhiều cột hơn mức mặc định. */
  minWidthClassName?: string;
}

const defaultEmptyState = (
  <div className="p-10 text-center text-on-surface-variant">Không có dữ liệu.</div>
);

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyState = defaultEmptyState,
  onRowClick,
  expandedRowKey,
  renderExpandedRow,
  minWidthClassName = "min-w-[720px]",
}: DataTableProps<T>) {
  return (
    // Bảng cuộn ngang trong khung riêng của nó — trang không bao giờ cuộn ngang.
    <div className="data-table overflow-x-auto rounded-2xl border border-outline-variant/40 bg-surface-container-lowest">
      <table className={`w-full text-left ${minWidthClassName}`}>
        <thead className="bg-surface-container-low text-sm">
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={`p-4 font-semibold ${column.className || ""}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length}>{emptyState}</td>
            </tr>
          ) : (
            rows.map((row) => {
              const key = rowKey(row);
              const isExpanded = expandedRowKey === key;
              return (
                <Fragment key={key}>
                  <tr
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={onRowClick ? (event) => {
                      if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        onRowClick(row);
                      }
                    } : undefined}
                    className={`group border-t border-outline-variant/30 ${
                      onRowClick ? "cursor-pointer hover:bg-surface-container-low focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary" : ""
                    }`}
                  >
                    {columns.map((column) => (
                      <td key={column.key} data-label={typeof column.header === "string" ? column.header : undefined} className={`p-4 ${column.className || ""}`}>
                        <div className="data-cell">{column.render(row)}</div>
                      </td>
                    ))}
                  </tr>
                  {isExpanded && renderExpandedRow && (
                    <tr className="border-t border-outline-variant/30 bg-surface-container-high">
                      <td colSpan={columns.length} className="p-4">
                        {renderExpandedRow(row)}
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
