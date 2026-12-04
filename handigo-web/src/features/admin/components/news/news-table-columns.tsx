import { ImageOff } from "lucide-react";
import type { DataTableColumn } from "@/components/common/dashboard/DataTable";
import type { NewsArticleRecord } from "@/features/content/api/news.api";
import { NEWS_STATUS_LABELS, newsStatusChipClass } from "./news.constants";

/** Cột dùng chung cho bảng bài viết — trang tự thêm cột "Thao tác". */
export const newsTableColumns: Array<DataTableColumn<NewsArticleRecord>> = [
  {
    key: "article",
    header: "Bài viết",
    className: "min-w-[320px] w-full",
    render: (article) => (
      <div className="flex min-w-0 items-center gap-3">
        {article.coverImage ? (
          <img
            src={article.coverImage}
            alt=""
            width="80"
            height="56"
            loading="lazy"
            className="h-14 w-20 shrink-0 rounded-lg bg-surface-container object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="grid h-14 w-20 shrink-0 place-items-center rounded-lg bg-surface-container text-on-surface-variant"
          >
            <ImageOff size={20} className="block leading-none" />
          </span>
        )}
        <div className="min-w-0">
          <p className="line-clamp-2 break-words font-bold leading-snug text-on-surface" title={article.title}>
            {article.title}
          </p>
          <p className="mt-1 truncate text-xs text-on-surface-variant">{article.authorName}</p>
        </div>
      </div>
    ),
  },
  {
    key: "category",
    header: "Danh mục",
    className: "w-px whitespace-nowrap text-sm text-on-surface-variant",
    render: (article) => article.category,
  },
  {
    key: "status",
    header: "Trạng thái",
    className: "w-px whitespace-nowrap",
    render: (article) => (
      <span
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold ${newsStatusChipClass(article.status)}`}
      >
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
        {NEWS_STATUS_LABELS[article.status]}
      </span>
    ),
  },
  {
    key: "updatedAt",
    header: "Cập nhật",
    className: "w-px whitespace-nowrap text-sm tabular-nums text-on-surface-variant",
    render: (article) => new Date(article.updatedAt).toLocaleDateString("vi-VN"),
  },
];
