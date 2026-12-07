import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { useState } from "react";
import { useToast } from "@/components/common/Toast";
import { getErrorMessage } from "@/utils/apiError";
import { AsyncState } from "@/components/common/AsyncState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DashboardShell } from "@/components/common/DashboardShell";
import { Pagination } from "@/components/common/Pagination";
import { adminApi } from "../api/admin.api";
import { UserDetailModal } from "../components/users/UserDetailModal";
import { UserFilters } from "../components/users/UserFilters";
import { UserTable } from "../components/users/UserTable";
import { useAdminList } from "../hooks/useAdminList";
import type { AdminQuery, AdminUser } from "../types/admin.types";

export default function AdminUsersPage() {
  const { addToast } = useToast();
  const [query, setQuery] = useState<AdminQuery>({ page: 1, limit: 10 });
  const { result, loading, error, load } = useAdminList("users", query);
  const users = (result?.items || []) as AdminUser[];
  const [detail, setDetail] = useState<AdminUser | null>(null);
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState(false);

  const update = async () => {
    if (!target) return;
    try {
      setBusy(true);
      await adminApi.updateUserStatus(
        target._id,
        target.status === "active" ? "locked" : "active",
      );
      setTarget(null);
      addToast("Đã cập nhật trạng thái tài khoản.", "success");
      await load();
    } catch (error) {
      addToast(getErrorMessage(error, "Không thể cập nhật trạng thái tài khoản."), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <DashboardShell role="ADMIN">
      <header className="admin-page-header">
        <AdminPageTitle title="Quản lý người dùng" />
      <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
      </header>
      <UserFilters query={query} onChange={setQuery} />
      <AsyncState
        loading={loading}
        error={error}
        empty={!users.length}
        emptyMessage="Không có người dùng phù hợp."
        onRetry={load}
      >
        <UserTable
          users={users}
          onView={setDetail}
          onToggleStatus={setTarget}
        />
      </AsyncState>
      <Pagination
        page={query.page || 1}
        totalPages={result?.pagination.totalPages || 1}
        onChange={(page) => setQuery({ ...query, page })}
      />
      <UserDetailModal user={detail} onClose={() => setDetail(null)} />
      <ConfirmDialog
        open={Boolean(target)}
        title={
          target?.status === "active" ? "Khóa tài khoản" : "Mở khóa tài khoản"
        }
        message={
          target?.status === "active"
            ? `Khóa tài khoản của ${target.fullName} (${target.email})?\n\nNgười dùng sẽ không thể đăng nhập hoặc sử dụng hệ thống cho đến khi được mở khóa.`
            : `Mở khóa tài khoản của ${target?.fullName} (${target?.email})?\n\nNgười dùng sẽ đăng nhập và sử dụng hệ thống trở lại.`
        }
        confirmLabel={target?.status === "active" ? "Khóa tài khoản" : "Mở khóa tài khoản"}
        variant={target?.status === "active" ? "danger" : "default"}
        busy={busy}
        onCancel={() => setTarget(null)}
        onConfirm={update}
      />
    </DashboardShell>
  );
}
