import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { StatCard } from "../components/shared/StatCard";
import { systemConfigApi, type OrderScanReport } from "../api/systemConfig.api";
import { OrderScanModal } from "../components/system-configs/OrderScanModal";
import type {
  ConfigFormState,
  ConfigItem,
  PendingSave,
} from "../components/system-configs/config-definitions";
import { ConfigList } from "../components/system-configs/ConfigList";
import { ConfigModal } from "../components/system-configs/ConfigModal";
import { GroupSidebar, type SystemConfigSection } from "../components/system-configs/GroupSidebar";
import { KnowledgeSettings } from "../components/system-configs/KnowledgeSettings";
import { SaveConfirmModal } from "../components/system-configs/SaveConfirmModal";
import {
  getErrorMessage,
  mergeConfigItems,
  parseValue,
  stringifyValue,
} from "../components/system-configs/system-config-format";
import type { SystemConfigPayload, SystemConfigQuery, UpdateSystemConfigPayload } from "../types/systemConfig.types";
import { Globe, ListChecks, Settings, Zap } from "lucide-react";

export default function AdminSystemConfigsPage() {
  const { addToast } = useToast();
  const [items, setItems] = useState<ConfigItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useToastFeedback<string>("", "error");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanReport, setScanReport] = useState<OrderScanReport | null>(null);
  const [processing, setProcessing] = useState(false);
  const [scanError, setScanError] = useState("");
  const [activeGroup, setActiveGroup] = useState<SystemConfigSection>("all");
  const [editing, setEditing] = useState<ConfigItem | null>(null);
  const [form, setForm] = useState<ConfigFormState>({
    value: "",
    isPublic: false,
  });
  const [pendingSave, setPendingSave] = useState<PendingSave | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query: SystemConfigQuery = {};
      const configs = await systemConfigApi.list(query);
      setItems(mergeConfigItems(configs));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [setError]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const visibleItems = useMemo(
    () =>
      activeGroup === "all"
        ? items
        : items.filter((item) => item.group === activeGroup),
    [activeGroup, items],
  );

  const stats = useMemo(() => {
    const configuredCount = items.filter((item) => item.existing).length;
    const effectiveCount = items.filter((item) => item.isEffective).length;
    const publicCount = items.filter((item) => item.isPublic).length;
    return { configuredCount, effectiveCount, publicCount };
  }, [items]);

  const openEdit = (item: ConfigItem) => {
    setEditing(item);
    setForm({
      value: stringifyValue(item.currentValue, item.type),
      isPublic: item.existing ? item.existing.isPublic : item.isPublic,
    });
    setPendingSave(null);
    setError("");
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;

    setError("");
    try {
      const payload: SystemConfigPayload = {
        key: editing.key,
        value: parseValue(editing.type, form.value),
        type: editing.type,
        description: editing.description,
        isPublic: form.isPublic,
      };
      setPendingSave({ item: editing, payload });
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const confirmSave = async () => {
    if (!pendingSave) return;

    setBusy(true);
    setError("");
    try {
      const { item, payload } = pendingSave;
      if (item.existing) {
        const updatePayload: UpdateSystemConfigPayload = {
          value: payload.value,
          type: payload.type,
          description: payload.description,
          isPublic: payload.isPublic,
        };
        await systemConfigApi.update(item.key, updatePayload);
      } else {
        await systemConfigApi.create(payload);
      }

      addToast(`Đã lưu cấu hình "${item.label}".`, "success");
      setEditing(null);
      setPendingSave(null);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const scanOrders = async () => {
    if (scanning) return;
    setScanning(true);
    try {
      setScanError("");
      setScanReport(await systemConfigApi.previewOrderScan());
    } catch (err) {
      addToast(getErrorMessage(err), "error");
    } finally {
      setScanning(false);
    }
  };

  const processOrders = async () => {
    if (!scanReport || processing) return;
    setProcessing(true);
    try {
      const { failed, skipped } = await systemConfigApi.scanOrders(scanReport.token);
      setScanReport(null);
      if (failed || skipped) {
        addToast(`Đã chạy xử lý. ${failed} lượt lỗi, ${skipped} đơn đã thay đổi từ lúc quét.`, failed ? "error" : "info");
      } else addToast("Đã xử lý các đơn trong báo cáo.", "success");
    } catch (err) {
      setScanError(getErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  return (
    <DashboardShell role="ADMIN">
      <div className="space-y-6">
        <header className="admin-page-header">
          <AdminPageTitle title="Cấu hình hệ thống" />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary inline-flex items-center gap-2" disabled={scanning}
              onClick={() => void scanOrders()} aria-busy={scanning}>
              <ListChecks aria-hidden="true" size={18} />
              {scanning ? "Đang quét đơn…" : "Quét đơn"}
            </button>
            <AdminRefreshButton onRefresh={() => void load()} loading={loading} />
          </div>
        </header>

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard icon={Settings} label="Đã thiết lập" value={stats.configuredCount} />
          <StatCard icon={Zap} label="Đang áp dụng" value={stats.effectiveCount} />
          <StatCard icon={Globe} label="Công khai" value={stats.publicCount} />
        </div>

        <section className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-5 shadow-sm">
          <div className="grid min-w-0 gap-5 xl:grid-cols-[260px_minmax(0,1fr)]">
            <GroupSidebar activeGroup={activeGroup} items={items} onChange={setActiveGroup} />
            {activeGroup === "knowledge" ? <KnowledgeSettings /> : (
              <div className="min-w-0">
                <AsyncState loading={loading} error={error} empty={false} onRetry={load}>
                  <ConfigList items={visibleItems} onEdit={openEdit} />
                </AsyncState>
              </div>
            )}
          </div>
        </section>
      </div>

      <ConfigModal
        item={editing}
        form={form}
        busy={busy}
        onChange={setForm}
        onClose={() => {
          setEditing(null);
          setPendingSave(null);
        }}
        onSubmit={save}
      />

      <SaveConfirmModal
        pendingSave={pendingSave}
        busy={busy}
        onCancel={() => setPendingSave(null)}
        onConfirm={confirmSave}
      />
      {scanReport && <OrderScanModal report={scanReport} busy={processing} error={scanError}
        onClose={() => setScanReport(null)} onProcess={() => void processOrders()} />}
    </DashboardShell>
  );
}
