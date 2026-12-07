import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { AsyncState } from "@/components/common/AsyncState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DashboardShell } from "@/components/common/DashboardShell";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { TableSkeleton } from "@/components/common/dashboard/TableSkeleton";
import { TableToolbar } from "@/components/common/dashboard/TableToolbar";
import { NewsDraftResume } from "../components/news/NewsDraftResume";
import { NewsStatusTabs } from "../components/news/NewsStatusTabs";
import { newsTableColumns } from "../components/news/news-table-columns";
import { useAdminNewsController } from "../components/news/useAdminNewsController";
import { Pencil, Plus, Trash2 } from "lucide-react";

export default function AdminNewsPage() {
  const news = useAdminNewsController();
  const hasNoArticles = !news.isLoading && news.stats.total === 0;

  return (
    <DashboardShell role="ADMIN">
      <div className="space-y-5">
        <header className="admin-page-header admin-revenue-header">
          <div>
            <AdminPageTitle title="Quản lý tin tức" />
          </div>
          <div className="admin-header-actions ml-auto">
            <AdminRefreshButton onRefresh={() => void news.load()} loading={news.isLoading} />
            <button
              type="button"
              onClick={news.openCreate}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-bold text-on-primary shadow-sm transition-colors hover:bg-primary-hover active:bg-primary-pressed focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
            >
              <Plus aria-hidden="true" size={20} className="block leading-none" />
              Đăng bài mới
            </button>
          </div>
        </header>

        <NewsDraftResume />

        <div className="flex flex-col gap-3">
          <NewsStatusTabs value={news.status} onChange={news.setStatus} counts={news.stats} />
          <TableToolbar
            search={{
              value: news.search,
              onChange: news.setSearch,
              placeholder: "Tìm theo tiêu đề hoặc danh mục…",
            }}
          />
        </div>

        <AsyncState loading={news.isLoading} error={news.loadError} onRetry={() => void news.load()} skeleton={<TableSkeleton columns={newsTableColumns.length + 1} />}>
          <DataTable
            columns={[
              ...newsTableColumns,
              {
                key: "actions",
                header: "Thao tác",
                className: "w-px whitespace-nowrap text-right",
                render: (article) => (
                  <div className="flex justify-end gap-1">
                    <button
                      type="button"
                      onClick={() => news.openEdit(article)}
                      aria-label={`Sửa ${article.title}`}
                      title="Sửa bài viết"
                      className="grid h-11 w-11 place-items-center rounded-lg text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                    >
                      <Pencil aria-hidden="true" size={20} className="block leading-none" />
                    </button>
                    <button
                      type="button"
                      onClick={() => news.setDeleteTarget(article)}
                      aria-label={`Xóa ${article.title}`}
                      title="Xóa bài viết"
                      className="grid h-11 w-11 place-items-center rounded-lg text-error transition-colors hover:bg-error/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-error/20"
                    >
                      <Trash2 aria-hidden="true" size={20} className="block leading-none" />
                    </button>
                  </div>
                ),
              },
            ]}
            rows={news.visibleArticles}
            rowKey={(article) => article.id}
            emptyState={
              hasNoArticles ? (
                <div className="flex flex-col items-center gap-3 p-10 text-center">
                  <p className="font-semibold text-on-surface">Chưa có bài viết nào</p>
                  <p className="max-w-[24rem] text-sm text-on-surface-variant">
                    Tạo bài đầu tiên để đăng thông báo, mẹo và cập nhật tới khách hàng.
                  </p>
                  <button
                    type="button"
                    onClick={news.openCreate}
                    className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-on-primary hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                  >
                    <Plus aria-hidden="true" size={18} className="block leading-none" />
                    Đăng bài mới
                  </button>
                </div>
              ) : (
                <div className="p-10 text-center text-on-surface-variant">
                  Không có bài viết phù hợp với bộ lọc hiện tại.
                </div>
              )
            }
            minWidthClassName="min-w-[760px]"
          />
        </AsyncState>
      </div>

      <ConfirmDialog
        open={Boolean(news.deleteTarget)}
        title="Xóa bài viết"
        message={`Bạn chắc chắn muốn xóa bài "${news.deleteTarget?.title ?? ""}"? Bài viết sẽ không còn hiển thị công khai.`}
        variant="danger"
        confirmLabel="Xóa bài viết"
        cancelLabel="Giữ lại"
        busy={news.isSaving}
        onCancel={() => news.setDeleteTarget(null)}
        onConfirm={() => void news.confirmDelete()}
      />
    </DashboardShell>
  );
}
