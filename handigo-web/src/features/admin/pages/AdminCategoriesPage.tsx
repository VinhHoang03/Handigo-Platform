import { getErrorMessage } from '@/utils/apiError';
import { AdminPageTitle, AdminRefreshButton } from "@/features/admin/components/shared/AdminPageHeader";
import { CatalogStatusPill } from "../components/categories/CatalogStatusPill";
import { ReliableImage } from '@/components/common/ReliableImage';
import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Image as ImageIcon, ListPlus, Pencil, PlusCircle, Wrench } from "lucide-react";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { CatalogTooltip } from "../components/shared/CatalogTooltip";
import { AsyncState } from "@/components/common/AsyncState";
import { DashboardShell } from "@/components/common/DashboardShell";
import { Pagination } from "@/components/common/Pagination";
import { DataTable } from "@/components/common/dashboard/DataTable";
import { TableSkeleton } from "@/components/common/dashboard/TableSkeleton";
import { CategoryFilterBar } from "../components/categories/CategoryFilterBar";
import { CategoryFormModal } from "../components/categories/CategoryFormModal";
import { ServiceFormModal } from "../components/services/ServiceFormModal";
import { OptionFormModal } from "../components/services/OptionFormModal";
import { OptionGroupsEditor } from "../components/services/OptionGroupsEditor";
import { emptyServiceForm, emptyOptionForm, getCategoryId, toOptionPayload, toServicePayload, type OptionForm, type ServiceForm } from "../components/services/service.helpers";
import { categoryServiceApi } from "../api/categoryService.api";
import { buildCategoryTableColumns } from "../components/categories/category-table-columns";
import { useAdminCategoriesController } from "../components/categories/use-admin-categories-controller";
import type { Service, ServiceOption } from "../types/categoryService.types";
import { isImageUrl, OPTION_TYPE_LABELS, serviceMoney } from "../components/services/service.helpers";

const serviceDateFormatter = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

function CategoryServicesDropdown({
  services,
  optionCounts,
  optionsLoading,
  onEditService,
  onToggleService,
  statusBusy,
  categoryActive,
}: {
  services: Service[];
  optionCounts: Record<string, number>;
  optionsLoading: boolean;
  onEditService: (service: Service) => void;
  onToggleService: (service: Service) => void;
  statusBusy: string[];
  categoryActive: boolean;
}) {
  return (
    <div className="-mt-2 space-y-2">
      {!categoryActive && <p className="px-3 py-2 text-sm text-on-surface-variant">Danh mục đang ngừng hoạt động. Dịch vụ bên dưới giữ trạng thái riêng nhưng chưa hiển thị cho khách hàng và chưa thể đặt mới.</p>}
      {services.length === 0 ? (
        <p className="rounded-lg border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">Danh mục chưa có dịch vụ.</p>
      ) : (
        <div className="space-y-3">
          {[...services].sort((a, b) => Number(b.isActive) - Number(a.isActive)).map((service) => {
            const price = service.fixedPrice ?? service.minOptionPrice ?? service.depositAmount;
            return (
              <div key={service._id} onClick={() => onEditService(service)} className="group relative mx-3 flex cursor-pointer flex-wrap items-center gap-4 lg:flex-nowrap lg:gap-5 rounded-xl border border-outline-variant bg-surface-container-lowest px-5 py-3 shadow-sm transition-colors hover:border-primary/50 hover:bg-surface-container-high sm:mx-5">
                <div className="flex aspect-video w-16 shrink-0 lg:w-24 items-center justify-center overflow-hidden rounded-lg bg-surface-variant text-on-surface-variant">
                  {(service.coverImage === undefined ? service.image : service.coverImage) && isImageUrl((service.coverImage === undefined ? service.image : service.coverImage)) ? <ReliableImage src={(service.coverImage === undefined ? service.image : service.coverImage) || undefined} alt="" aria-hidden="true" className="h-full w-full object-contain" /> : <Wrench aria-hidden="true" size={22} />}
                </div>
                <div className="min-w-0 flex-1 lg:w-56 lg:flex-none">
                  <span className="flex min-w-0 max-w-full items-center gap-1">
                    <p className="min-w-0 break-words font-semibold text-on-surface lg:truncate">{service.name}</p>
                    <CatalogTooltip label={`Xem mô tả dịch vụ ${service.name}`} content={service.description || 'Chưa có mô tả'} />
                  </span>
                </div>
                <div className="order-last grid w-full min-w-0 grid-cols-2 items-center gap-3 text-sm text-on-surface-variant lg:order-none lg:-ml-2 lg:w-auto lg:flex-1 lg:grid-cols-[1.15fr_1fr_1fr_1.5fr_1fr] lg:gap-4 lg:text-center">
                    <span className="flex min-w-0 flex-col gap-0.5"><small className="text-label-sm font-medium">Loại giá</small><strong className="font-semibold text-on-surface">{service.serviceType === 'fixed_price' ? 'Giá cố định' : 'Giá linh hoạt'}</strong></span>
                    <span className="flex min-w-0 flex-col gap-0.5"><small className="text-label-sm font-medium">Giá</small><strong className="font-semibold text-on-surface">{price == null ? 'Chưa có giá' : serviceMoney.format(price)}</strong></span>
                    <span className="flex min-w-0 flex-col gap-0.5"><small className="text-label-sm font-medium">Tùy chọn</small><strong className="font-semibold text-on-surface">{optionsLoading ? 'Đang tải…' : optionCounts[service._id] ?? 0}</strong></span>
                    <span className="flex min-w-0 flex-col gap-0.5"><small className="text-label-sm font-medium">Đường dẫn</small><strong title={`/${service.slug}`} className="truncate font-medium text-on-surface-variant">/{service.slug}</strong></span>
                    <span className="flex min-w-0 flex-col gap-0.5"><small className="text-label-sm font-medium">Cập nhật</small><strong className="font-medium text-on-surface-variant">{service.updatedAt ? serviceDateFormatter.format(new Date(service.updatedAt)) : '—'}</strong></span>
                </div>
                <div className="ml-auto flex w-full shrink-0 items-center justify-end gap-2 sm:gap-3 lg:w-auto">
                  <CatalogStatusPill name={service.name} active={service.isActive} busy={statusBusy.includes(`service:${service._id}`)} onToggle={() => onToggleService(service)} />
                  <button type="button" onClick={(event) => { event.stopPropagation(); onEditService(service); }} className="rounded-lg p-2 text-on-surface-variant hover:bg-primary/10 hover:text-primary" aria-label={`Sửa dịch vụ ${service.name}`}>
                    <Pencil aria-hidden="true" size={20} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function AdminCategoriesPage() {
  const c = useAdminCategoriesController();
  const { addToast } = useToast();
  const [serviceModal, setServiceModal] = useState(false);
  const [serviceForm, setServiceForm] = useState<ServiceForm>(emptyServiceForm);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [serviceOptions, setServiceOptions] = useState<ServiceOption[]>([]);
  const [optionModal, setOptionModal] = useState<'create' | 'edit' | null>(null);
  const [optionForm, setOptionForm] = useState<OptionForm>(emptyOptionForm);
  const [editingOption, setEditingOption] = useState<ServiceOption | null>(null);
  const [optionFormError, setOptionFormError] = useToastFeedback<string>('', "error");
  const [serviceBusy, setServiceBusy] = useState(false);
  const optionStatusRequests = useRef(new Set<string>());
  const [optionStatusBusy, setOptionStatusBusy] = useState<string[]>([]);

  const openEditService = (service: Service) => {
    setEditingService(service);
    setServiceForm({
      categoryId: getCategoryId(service),
      name: service.name,
      slug: service.slug,
      coverImage: (service.coverImage === undefined ? service.image : service.coverImage) || '',
      galleryImages: [...(service.galleryImages ?? [])],
      description: service.description || '',
      processSteps: (service.processSteps ?? []).map((step) => ({ ...step })),
      serviceType: service.serviceType,
      fixedPrice: service.fixedPrice == null ? '' : String(service.fixedPrice),
      depositAmount: service.depositAmount == null ? '' : String(service.depositAmount),
      requiresOptionSelection: service.requiresOptionSelection ?? false,
      isActive: service.isActive,
    });
    setServiceOptions([]);
    void categoryServiceApi.listServiceOptions(service._id).then(setServiceOptions).catch(() => setServiceOptions([]));
    setServiceModal(true);
  };

  const openCreateService = (category: { _id: string }) => {
    setEditingService(null);
    setServiceOptions([]);
    setOptionModal(null);
    setServiceForm({ ...emptyServiceForm, categoryId: category._id });
    setServiceModal(true);
  };

  const saveService = async (event: FormEvent) => {
    event.preventDefault();
    if (optionStatusRequests.current.size > 0) return;
    setServiceBusy(true);
    try {
      if (editingService) {
        await categoryServiceApi.updateService(editingService._id, toServicePayload(serviceForm));
      } else {
        await categoryServiceApi.createService(toServicePayload(serviceForm));
      }
      setServiceModal(false);
      addToast(editingService ? 'Đã cập nhật dịch vụ.' : 'Đã thêm dịch vụ.', 'success');
      await c.reload();
    } catch (error) {
      addToast(getErrorMessage(error, 'Không thể cập nhật dịch vụ.'), 'error');
    } finally {
      setServiceBusy(false);
    }
  };

  const openCreateOption = () => {
    setEditingOption(null);
    setOptionForm(emptyOptionForm);
    setOptionFormError('');
    setOptionModal('create');
  };

  const openEditOption = (option: ServiceOption) => {
    setEditingOption(option);
    setOptionForm({
      groupId: option.groupId ?? '',
      name: option.name,
      description: option.description || '',
      image: option.image || '',
      optionType: option.optionType,
      price: String(option.price),
      selectionGroup: option.selectionGroup || '',
      selectionMode: option.selectionMode ?? 'multiple',
      allowsQuantity: option.allowsQuantity ?? false,
      isActive: option.isActive,
    });
    setOptionFormError('');
    setOptionModal('edit');
  };

  const saveOption = async (event: FormEvent) => {
    event.preventDefault();
    if (!editingService) return;
    setServiceBusy(true);
    try {
      if (editingOption) await categoryServiceApi.updateServiceOption(editingOption._id, toOptionPayload(optionForm));
      else await categoryServiceApi.createServiceOption(editingService._id, toOptionPayload(optionForm));
      setOptionModal(null);
      setOptionFormError('');
      setServiceOptions(await categoryServiceApi.listServiceOptions(editingService._id));
      addToast(editingOption ? 'Đã cập nhật tùy chọn.' : 'Đã thêm tùy chọn.', 'success');
    } catch (error) {
      setOptionFormError(getErrorMessage(error, 'Không thể lưu tùy chọn.'));
    } finally {
      setServiceBusy(false);
    }
  };

  const toggleOptionStatus = async (option: ServiceOption) => {
    if (serviceBusy || optionStatusRequests.current.has(option._id)) return;
    optionStatusRequests.current.add(option._id);
    setOptionStatusBusy([...optionStatusRequests.current]);
    try {
      const updated = await categoryServiceApi.updateServiceOption(option._id, { isActive: !option.isActive });
      setServiceOptions(current => current.map(item => item._id === updated._id ? updated : item));
      addToast(updated.isActive ? 'Đã bật hiển thị tùy chọn.' : 'Đã tắt hiển thị tùy chọn.', 'success');
    } catch (error) {
      addToast(getErrorMessage(error, 'Không thể cập nhật trạng thái tùy chọn. Vui lòng thử lại.'), 'error');
    } finally {
      optionStatusRequests.current.delete(option._id);
      setOptionStatusBusy([...optionStatusRequests.current]);
    }
  };

  // Tắt hiển thị ảnh hưởng ngay tới khách hàng nên cần xác nhận; bật lại thì chạy luôn.
  const [disableTarget, setDisableTarget] = useState<{ item: Parameters<typeof c.toggleStatus>[0]; kind: 'category' | 'service' } | null>(null);
  const requestToggle = (item: Parameters<typeof c.toggleStatus>[0], kind: 'category' | 'service') => {
    if (item.isActive) setDisableTarget({ item, kind });
    else void c.toggleStatus(item, kind);
  };

  const sortedCategories = useMemo(
    () =>
      [...c.categories].sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        const aPinned = c.pinnedIds.includes(a._id);
        const bPinned = c.pinnedIds.includes(b._id);
        if (aPinned !== bPinned) return aPinned ? -1 : 1;
        return c.sortOrder === "asc"
          ? a.name.localeCompare(b.name, "vi")
          : b.name.localeCompare(a.name, "vi");
      }),
    [c.categories, c.pinnedIds, c.sortOrder],
  );

  const columns = buildCategoryTableColumns({
        serviceCounts: c.serviceCounts,
        onEdit: c.openEdit,
        onToggleStatus: (category) => requestToggle(category, 'category'),
        statusBusy: c.statusBusy,
        pinnedIds: c.pinnedIds,
        onTogglePin: c.togglePinned,
        onCreateService: openCreateService,
        expandedId: c.expandedId,
        onToggleExpand: c.toggleExpanded,
      });

  return (
    <DashboardShell role="ADMIN">
      <div className="space-y-6">
        <header className="admin-page-header">
          <div>
            <AdminPageTitle title="Quản lý danh mục dịch vụ" />
          </div>
          <div className="admin-header-summary">
            <p className="flex items-center justify-start gap-2 text-sm font-semibold text-on-surface-variant sm:justify-end">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-success"
              />
              Dịch vụ đang hoạt động
            </p>
            <p className="mt-1 text-xl font-bold text-on-surface">
              <span className="text-success">{c.serviceStats.active}</span>/
              {c.serviceStats.total}
            </p>
          </div>
        <AdminRefreshButton onRefresh={() => void c.reload()} loading={c.loading} />
      </header>


        <CategoryFilterBar
          search={c.search}
          onSearchChange={c.setSearch}
          statusFilter={c.statusFilter}
          onStatusFilterChange={c.setStatusFilter}
          sortOrder={c.sortOrder}
          onSortOrderChange={c.setSortOrder}
          onCreate={c.openCreate}
        />

        <AsyncState
          loading={c.loading}
          error={c.error}
          onRetry={() => void c.reload()}
          skeleton={
            <TableSkeleton columns={columns.length} rowCount={c.LIMIT} />
          }
        >
          <DataTable
            columns={columns}
            rows={sortedCategories}
            rowKey={(category) => category._id}
            expandedRowKey={c.expandedId || undefined}
            onRowClick={(category) => void c.toggleExpanded(category._id)}
            renderExpandedRow={(category) => (
              <CategoryServicesDropdown
                services={c.servicesByCategory[category._id] || []}
                optionCounts={c.optionCounts}
                optionsLoading={c.optionsLoadingId === category._id}
                onEditService={openEditService}
                onToggleService={(service) => requestToggle(service, 'service')}
                statusBusy={c.statusBusy}
                categoryActive={category.isActive}
              />
            )}
            emptyState={
              <div className="p-10 text-center text-on-surface-variant">
                Chưa có danh mục phù hợp.
              </div>
            }
            minWidthClassName="min-w-[900px]"
          />
        </AsyncState>

        <div className="flex items-center justify-between text-label-md text-on-surface-variant">
          <span>
            Hiển thị {sortedCategories.length} / {c.total} danh mục
          </span>
        </div>
        <Pagination
          page={c.page}
          totalPages={c.totalPages}
          onChange={c.changePage}
        />
      </div>

      <ConfirmDialog
        open={Boolean(disableTarget)}
        title={disableTarget?.kind === 'category' ? 'Ngừng hoạt động danh mục' : 'Ngừng hoạt động dịch vụ'}
        message={`Ngừng hoạt động "${disableTarget?.item.name ?? ''}"? Khách hàng sẽ không còn thấy và không đặt mới được ${disableTarget?.kind === 'category' ? 'các dịch vụ trong danh mục này' : 'dịch vụ này'}.`}
        variant="danger"
        confirmLabel="Ngừng hoạt động"
        onCancel={() => setDisableTarget(null)}
        onConfirm={() => { if (disableTarget) void c.toggleStatus(disableTarget.item, disableTarget.kind); setDisableTarget(null); }}
      />

      <CategoryFormModal
        open={Boolean(c.modal)}
        mode={c.modal || "create"}
        form={c.form}
        busy={c.busy}
        error={c.formError}
        colorLoading={c.colorLoading}
        colorError={c.colorError}
        unavailableIconColors={c.unavailableIconColors}
        onReloadColors={c.reloadIconColors}
        onChange={c.setForm}
        onClose={() => c.setModal(null)}
        onSubmit={c.save}
      />

      <ServiceFormModal
        open={serviceModal}
        mode={editingService ? "edit" : "create"}
        categories={c.categories}
        form={serviceForm}
        busy={serviceBusy || optionStatusBusy.length > 0}
        blockClose={serviceBusy || optionStatusBusy.length > 0 || Boolean(optionModal)}
        onChange={setServiceForm}
        onClose={() => setServiceModal(false)}
        onSubmit={saveService}
      >
        {editingService && (
          <section className="space-y-3 rounded-xl border border-outline-variant/40 p-4">
            <OptionGroupsEditor service={editingService} onSaved={updated => { setEditingService(updated); void categoryServiceApi.listServiceOptions(updated._id).then(setServiceOptions); }} />
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-on-surface">Tùy chọn dịch vụ</h3>
              </div>
              <button type="button" onClick={openCreateOption} className="inline-flex items-center gap-1 rounded-lg border border-primary/30 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/5">
                <PlusCircle size={18} aria-hidden="true" /> Thêm tùy chọn
              </button>
            </div>
            {serviceOptions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-outline-variant p-4 text-center text-sm text-on-surface-variant"><ListPlus className="mx-auto mb-2" size={24} />Chưa có tùy chọn nào.</div>
            ) : (
              <div className="space-y-4">
                {Object.entries(
                  serviceOptions.reduce<Record<string, ServiceOption[]>>((groups, option) => {
                    const group = option.selectionGroup?.trim() || 'Chưa phân nhóm';
                    groups[group] = [...(groups[group] || []), option];
                    return groups;
                  }, {}),
                ).map(([group, options]) => (
                  <div key={group} className="space-y-2">
                    <h4 className="border-b border-outline-variant/40 pb-1 text-xs font-bold uppercase tracking-wide text-primary">{group}</h4>
                    {options.map((option) => (
                      <div key={option._id} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 rounded-lg border border-outline-variant/60 px-4 py-3 text-sm sm:grid-cols-[3rem_minmax(0,1fr)_auto]">
                        <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg bg-surface-container-low text-on-surface-variant">
                          {option.image && isImageUrl(option.image) ? <ReliableImage src={option.image} alt="" aria-hidden="true" className="h-full w-full object-contain" /> : <ImageIcon aria-hidden="true" size={20} />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex min-w-0 items-center gap-1"><p className="truncate font-semibold">{option.name}</p><CatalogTooltip label={`Mô tả tùy chọn ${option.name}`} content={option.description || 'Chưa có mô tả'} /></div>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-on-surface-variant"><span>{OPTION_TYPE_LABELS[option.optionType]}</span><span>Chọn nhiều: {option.selectionMode === 'multiple' ? 'Có' : 'Không'}</span><span>Cho phép số lượng: {option.allowsQuantity ? 'Có' : 'Không'}</span></div>
                        </div>
                        <div className="col-span-2 flex shrink-0 items-center justify-end gap-3 sm:col-span-1">
                          <span className="text-xs text-on-surface-variant">{option.price.toLocaleString('vi-VN')} đ</span>
                          <CatalogStatusPill name={`tùy chọn ${option.name}`} active={option.isActive} busy={serviceBusy || optionStatusBusy.includes(option._id)} onToggle={() => void toggleOptionStatus(option)} />
                          <button type="button" disabled={serviceBusy || optionStatusBusy.includes(option._id)} onClick={() => openEditOption(option)} className="rounded p-1 text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-60" aria-label={`Sửa tùy chọn ${option.name}`}><Pencil aria-hidden="true" size={16} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </ServiceFormModal>

      <OptionFormModal
        open={Boolean(optionModal)}
        mode={optionModal || 'create'}
        selectedService={editingService}
        form={optionForm}
        busy={serviceBusy}
        blockClose={serviceBusy}
        formError={optionFormError}
        onChange={setOptionForm}
        onClearError={() => setOptionFormError('')}
        onClose={() => setOptionModal(null)}
        onSubmit={saveOption}
      />

    </DashboardShell>
  );
}
