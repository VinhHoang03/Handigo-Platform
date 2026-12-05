import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getErrorMessage } from "@/utils/apiError";
import { useToast } from "@/components/common/Toast";
import type { Category } from "@/features/provider-application/types/providerApplication.types";
import { adminApi } from "../../api/admin.api";
import { useAdminList } from "../../hooks/useAdminList";
import type { AdminApplication, AdminQuery } from "../../types/admin.types";
import { applicationSummaryFilters } from './application-summary.utils';

/**
 * Toàn bộ state + hành động của trang duyệt hồ sơ thợ. Tách khỏi
 * `AdminProviderApplicationsPage` để trang chính chỉ còn lo bố cục.
 */
export function useAdminApplicationsController() {
  const [params, setParams] = useSearchParams();
  const applicationId = params.get("applicationId");
  const [query, setQuery] = useState<AdminQuery>({ page: 1, limit: 20 });
  const { result, loading, error, load: loadList } = useAdminList("applications", query);
  const [summaryRevision, setSummaryRevision] = useState(0);
  const [summary, setSummary] = useState<{ counts: number[] | null; loading: boolean }>({ counts: null, loading: true });
  const { addToast } = useToast();
  const { keyword, categoryId, fromDate, toDate } = query;
  const reloadSummary = useCallback(() => setSummaryRevision(value => value + 1), []);
  const load = useCallback(async () => {
    reloadSummary();
    await loadList();
  }, [loadList, reloadSummary]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setSummary({ counts: null, loading: true });
      void Promise.all(applicationSummaryFilters.map(({ status, applicationType }) => adminApi.applications({
        keyword, categoryId, fromDate, toDate, status, applicationType, page: 1, limit: 1,
      }))).then(results => {
        if (active) setSummary({ counts: results.map(value => value.pagination.total), loading: false });
      }).catch(() => {
        if (active) {
          setSummary({ counts: null, loading: false });
          addToast('Không thể tải số lượng hồ sơ. Vui lòng nhấn “Làm mới” để tải lại.', 'error');
        }
      });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [keyword, categoryId, fromDate, toDate, summaryRevision, addToast]);
  const items = (result?.items || []) as AdminApplication[];
  const [categories, setCategories] = useState<Category[]>([]);
  const [selected, setSelected] = useState<AdminApplication | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    adminApi.categories().then(setCategories).catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    if (!applicationId) return;
    let active = true;
    void adminApi.application(applicationId).then(application => {
      if (!active) return;
      if (!application.userId) throw new Error("Tài khoản người gửi hồ sơ không còn tồn tại.");
      setSelected(application);
    }).catch(() => {
      if (active) addToast("Không thể tải hồ sơ gốc. Vui lòng thử lại từ danh sách hồ sơ.", "error");
    });
    return () => { active = false; };
  }, [applicationId, addToast]);

  const closeModal = () => {
    setSelected(null);
    if (applicationId) setParams(current => { current.delete("applicationId"); return current; }, { replace: true });
  };

  const handleSelectApplication = (item: AdminApplication) => {
    if (!item.userId) {
      addToast("Không thể mở hồ sơ: Tài khoản người dùng không còn tồn tại", "error");
      return;
    }
    if (!item._id) {
      addToast("Không thể mở hồ sơ: Dữ liệu hồ sơ không hợp lệ", "error");
      return;
    }
    setSelected(item);
  };

  const review = async (status: "approved" | "rejected", rejectionReason?: string, notes?: string) => {
    if (!selected) return;
    if (status === "rejected" && (!rejectionReason || !notes)) return;
    try {
      setBusy(true);
      await adminApi.review(selected._id, status, rejectionReason, notes);
      closeModal();
      addToast(status === "approved" ? "Đã phê duyệt hồ sơ thành công" : "Đã từ chối hồ sơ", "success");
      await load();
    } catch (err) {
      const message = getErrorMessage(err, "Lỗi khi duyệt hồ sơ. Vui lòng thử lại.");
      addToast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  return {
    query,
    setQuery,
    items,
    loading,
    error,
    load,
    summary,
    categories,
    selected,
    busy,
    closeModal,
    handleSelectApplication,
    onApprove: () => void review("approved"),
    onReject: (reason: string, notes: string) => void review("rejected", reason, notes),
    totalPages: result?.pagination.totalPages || 1,
  };
}
