import { useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { AsyncState } from "@/components/common/AsyncState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DashboardShell } from "@/components/common/DashboardShell";
import { ProviderApplicationStepper } from "../components/ProviderApplicationStepper";
import { RegisterProviderStepPanel } from "../components/RegisterProviderStepPanel";
import { useProviderApplication } from "../hooks/useProviderApplication";
import { getProviderApplicationSubmissionErrors } from "../utils/providerApplicationValidation";
import { useAuthStore } from "@/features/auth/store/auth.store";
import { initialProviderApplicationForm } from "../components/registerProviderPageHelpers";
import { useRegisterProviderFormSync } from "../components/useRegisterProviderFormSync";
import {
  clearProviderApplicationDraft,
  providerApplicationDraftKey,
} from "../utils/providerApplicationDraftStorage";

export default function RegisterProviderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const applicationId = searchParams.get("applicationId");
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const isDirectProvider = Boolean(user?.providerOnboardingStatus);
  const providerApplication = useProviderApplication(applicationId);
  const [step, setStep] = useState<1 | 2>(
    isDirectProvider ? Math.min(user?.providerOnboardingStep || 1, 2) as 1 | 2 : 1,
  );
  const [form, setForm] = useState(initialProviderApplicationForm);
  const [success, setSuccess] = useState("");
  const [uploadCount, setUploadCount] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { localDraftError, formReady } = useRegisterProviderFormSync({
    user,
    navigate,
    providerApplication,
    step,
    form,
    setForm,
    setStep,
  });

  const toggleService = (id: string) =>
    setForm((value) => ({
      ...value,
      serviceIds: value.serviceIds.includes(id)
        ? value.serviceIds.filter((item) => item !== id)
        : [...value.serviceIds, id],
    }));

  const canContinue = providerApplication.categories.some((category) => (category.services || []).length > 0) && form.serviceIds.length > 0;

  const submissionErrors = getProviderApplicationSubmissionErrors(form);
  const canSubmit = submissionErrors.length === 0 && uploadCount === 0 &&
    !providerApplication.identityNumbersUnavailable;
  const canDeleteDraft = formReady && !providerApplication.loadError &&
    (providerApplication.application?.status === "draft" ||
      (!providerApplication.application && form !== initialProviderApplicationForm));

  const deleteDraft = async () => {
    setConfirmDelete(false);
    try {
      await providerApplication.deleteDraft(() => {
        clearProviderApplicationDraft(providerApplicationDraftKey(user?.id || user?._id || ""));
        setForm(initialProviderApplicationForm);
        setStep(1);
        if (applicationId) navigate("/register-provider", { replace: true });
      });
    } catch {
      // Hook hiển thị lỗi xóa bản nháp.
    }
  };

  const uploadAsset = async (
    ...args: Parameters<typeof providerApplication.uploadImage>
  ) => {
    setUploadCount((count) => count + 1);
    try {
      return await providerApplication.uploadImage(...args);
    } finally {
      setUploadCount((count) => count - 1);
    }
  };

  const send = async () => {
    if (!canSubmit || providerApplication.submitting || success) return;
    try {
      await providerApplication.submit(form);
      const userId = user?.id || user?._id || "";
      clearProviderApplicationDraft(providerApplicationDraftKey(userId));
      if (providerApplication.application?.status === "rejected") {
        clearProviderApplicationDraft(
          providerApplicationDraftKey(
            userId,
            providerApplication.application._id,
          ),
        );
      }
      setSuccess(
        providerApplication.application?.status === "rejected"
          ? "Hồ sơ đã được gửi lại và đang chờ quản trị viên xét duyệt."
          : "Hồ sơ đã được gửi và đang chờ quản trị viên xét duyệt.",
      );
      if (isDirectProvider && user) {
        setUser({
          ...user,
          role: "CUSTOMER",
          providerOnboardingStatus: "PENDING_REVIEW",
          providerOnboardingStep: 3,
        });
      }
      navigate("/customer/profile?tab=applications", { replace: true });
    } catch {
      // Hook hiển thị lỗi gửi hồ sơ.
    }
  };

  const isWaitingForReview =
    user?.providerOnboardingStatus === "PENDING_REVIEW" ||
    providerApplication.application?.status === "pending" ||
    providerApplication.application?.status === "resubmitted";

  if (isWaitingForReview && !success) {
    return (
      <Navigate
        to="/customer/profile?tab=applications"
        replace
      />
    );
  }

  return (
    <DashboardShell role="CUSTOMER">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">
            Đăng ký thợ
          </p>
          <h1 className="mt-2 text-headline-lg font-bold">
            Trở thành thợ dịch vụ
          </h1>
          <p className="mt-1 text-on-surface-variant">
            Hoàn thành 2 bước để gửi hồ sơ chuyên môn.
          </p>
        </div>

        <ProviderApplicationStepper step={step} />
        {canDeleteDraft && (
          <button
            type="button"
            className="btn-secondary text-error"
            disabled={uploadCount > 0 || providerApplication.submitting || providerApplication.deletingDraft}
            onClick={() => setConfirmDelete(true)}
          >
            {providerApplication.deletingDraft ? "Đang xóa bản nháp..." : "Xóa bản nháp"}
          </button>
        )}
        <ConfirmDialog
          open={confirmDelete}
          title="Xóa bản nháp hồ sơ?"
          message="Thông tin đã lưu trong bản nháp sẽ bị xóa. Bạn có thể bắt đầu hồ sơ mới."
          confirmLabel="Xóa bản nháp"
          variant="danger"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => void deleteDraft()}
        />

        {providerApplication.application?.status === "rejected" && (
          <section className="rounded-2xl border border-error/20 bg-error-container/30 p-4 text-on-error-container">
            <h2 className="font-bold">Nội dung cần chỉnh sửa</h2>
            <p className="mt-2">
              <b>Lý do:</b> {providerApplication.application.rejectionReason}
            </p>
            <p className="mt-1">
              <b>Ghi chú của quản trị viên:</b>{" "}
              {providerApplication.application.rejectionNotes ||
                "Chưa cập nhật"}
            </p>
          </section>
        )}

        {providerApplication.identityNumbersUnavailable && !providerApplication.loadError && (
          <div className="rounded-2xl bg-warning-container p-4 text-sm text-on-warning-container" role="status">
            <p>
              Hệ thống chưa thể tải số giấy tờ được bảo vệ. Bạn vẫn có thể chỉnh sửa
              hồ sơ và gửi lại sau khi dịch vụ bảo vệ số giấy tờ được khôi phục.
            </p>
            <button
              type="button"
              className="btn-secondary mt-3"
              disabled={providerApplication.loading || uploadCount > 0 || Boolean(localDraftError)}
              onClick={() => void providerApplication.loadData()}
            >
              Thử tải lại số giấy tờ
            </button>
          </div>
        )}

        <AsyncState
          loading={
            providerApplication.loading ||
            providerApplication.deletingDraft ||
            (!formReady && !providerApplication.loadError)
          }
          error={providerApplication.loadError}
          onRetry={() => void providerApplication.loadData()}
        >
          <RegisterProviderStepPanel
            step={step}
            form={form}
            categories={providerApplication.categories}
            onFormChange={setForm}
            onToggleService={toggleService}
            onExperienceChange={(experienceYears) =>
              setForm({ ...form, experienceYears })
            }
            onUploadAsset={uploadAsset}
            savingDraft={providerApplication.savingDraft}
            submitError={providerApplication.submitError}
            draftError={providerApplication.draftError || localDraftError}
            submissionErrors={submissionErrors}
            uploading={uploadCount > 0}
            success={success}
            canContinue={canContinue}
            canSubmit={canSubmit}
            submitting={providerApplication.submitting}
            onBack={() =>
              step === 1 ? navigate(-1) : setStep((step - 1) as 1 | 2)
            }
            onNext={() => setStep(2)}
            onSubmit={() => void send()}
          />
        </AsyncState>
      </div>
    </DashboardShell>
  );
}
