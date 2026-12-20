import { useEffect, useState } from 'react';
import { ArrowUpRight, ChevronDown, RefreshCw } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { AsyncState } from '@/components/common/AsyncState';
import { FormSelect } from '@/components/common/FormSelect';
import { Pagination } from '@/components/common/Pagination';
import { useToast } from '@/components/common/Toast';
import { getErrorMessage } from '@/utils/apiError';
import { feedbackApi } from '@/features/feedback/api/feedback.api';
import type { ModerationReport, ModerationReportQuery } from '@/features/feedback/types/feedback.types';

interface Props {
  onClose: () => void;
  onOpenFeedback: (id: string) => void;
  onShowFeedback: (id: string, expectedVersion?: string) => void;
  onViewHidden: () => void;
  revision: number;
}

const sourceLabels = { rules: 'Bộ lọc từ ngữ', ai: 'AI', unavailable: 'AI chưa sẵn sàng hoặc lỗi', unknown: 'Dữ liệu cũ' };
const decisionLabels = { allow: 'Cho phép', block: 'Chặn gửi', review: 'Cần kiểm tra' };
const decisionStyles = {
  allow: 'bg-success/10 text-success',
  block: 'bg-error/10 text-error',
  review: 'bg-warning/10 text-warning',
};

export function AdminFeedbackModerationReport({ onClose, onOpenFeedback, onShowFeedback, onViewHidden, revision }: Props) {
  const { addToast } = useToast();
  const [query, setQuery] = useState<ModerationReportQuery>({ days: '30', view: 'attention', page: 1, limit: 10 });
  const [result, setResult] = useState<ModerationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const reload = () => setRefresh(value => value + 1);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setLoading(true);
      setError('');
      try {
        const value = await feedbackApi.moderationReport(query);
        if (active) {
          setResult(value);
          if (query.page > value.pagination.totalPages) setQuery(current => ({ ...current, page: value.pagination.totalPages }));
        }
      } catch (cause) {
        if (active) setError(getErrorMessage(cause, 'Không thể tải báo cáo kiểm duyệt.'));
      } finally { if (active) setLoading(false); }
    });
    return () => { active = false; };
  }, [query, refresh, revision]);

  const reviewLegacy = async (id: string, status: 'approved' | 'rejected') => {
    setBusy(true);
    try {
      await feedbackApi.reviewModeration(id, status);
      addToast(status === 'approved' ? 'Đã cho phép người viết gửi lại nội dung.' : 'Đã yêu cầu người viết sửa ngôn từ.', 'success');
      reload();
    } catch (cause) { addToast(getErrorMessage(cause, 'Không thể xử lý nội dung.'), 'error'); }
    finally { setBusy(false); }
  };

  const summary = result?.summary;
  const count = (value?: number) => loading || error ? '—' : (value ?? 0).toLocaleString('vi-VN');
  const statistics = [
    { label: 'Cần xem lại', value: summary?.needsReview, tone: 'text-warning' },
    { label: 'Đang ẩn', value: summary?.hidden, tone: 'text-on-surface' },
    { label: 'Đã chặn', value: summary?.blocked, tone: 'text-error' },
    { label: 'Được phép', value: summary?.allowed, tone: 'text-on-surface' },
  ] as const;
  const views = [
    { value: 'attention', label: 'Cần xem lại' },
    { value: 'blocked', label: 'Đã chặn' },
    { value: 'all', label: 'Tất cả' },
  ] as const;

  return <Modal open title="Báo cáo kiểm duyệt đánh giá" onClose={onClose} size="md" fixedHeight>
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-2">
        <div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
          <FormSelect id="moderation-report-period" name="period" label="Thời gian" value={query.days} className="min-w-0 flex-1 sm:w-52 sm:flex-none"
            onValueChange={value => setQuery({ ...query, days: value as ModerationReportQuery['days'], page: 1 })}>
            <option value="7">7 ngày gần đây</option><option value="30">30 ngày gần đây</option>
            <option value="90">90 ngày gần đây</option><option value="all">Toàn bộ thời gian</option>
          </FormSelect>
          <button type="button" aria-label="Làm mới báo cáo" title="Làm mới báo cáo" disabled={loading || busy} onClick={reload}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-outline-variant/50 text-on-surface-variant transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-40">
            <RefreshCw size={18} aria-hidden="true" className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
          </button>
        </div>
        <button type="button" onClick={onViewHidden} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary">
          Xem đánh giá đã ẩn<ArrowUpRight size={15} aria-hidden="true" />
        </button>
      </div>

      <dl aria-label="Thống kê kiểm duyệt" aria-busy={loading} className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-outline-variant/45 bg-outline-variant/45 sm:grid-cols-4">
        {statistics.map(({ label, value, tone }) => <div key={label} className="min-w-0 bg-surface-container-lowest px-3 py-2.5 sm:px-4">
          <dt className="text-xs font-medium text-on-surface-variant">{label}</dt>
          <dd className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{count(value)}</dd>
        </div>)}
      </dl>

      <details className="group">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-on-surface-variant hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
          Chi tiết thống kê<ChevronDown size={15} aria-hidden="true" className="group-open:rotate-180" />
        </summary>
        <dl className="grid grid-cols-2 gap-x-5 gap-y-2 rounded-xl bg-surface-container-low px-3 py-3 text-xs text-on-surface-variant">
          {([
            ['Đã lưu ẩn', summary?.savedHidden], ['Admin đã duyệt', summary?.approvedByAdmin],
            ['AI chưa sẵn sàng hoặc lỗi', summary?.unavailable], ['Bộ lọc từ ngữ đã chặn', summary?.rulesBlocked],
          ] as const).map(([label, value]) => <div key={label} className="space-y-1"><dt>{label}</dt><dd className="font-semibold text-on-surface tabular-nums">{count(value)}</dd></div>)}
        </dl>
      </details>

      <section className="overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface-container-lowest" aria-label="Kết quả kiểm duyệt">
        <div className="border-b border-outline-variant/35 px-2 sm:px-4">
          <div className="flex min-w-0 flex-wrap gap-x-1" role="group" aria-label="Lọc kết quả kiểm duyệt">
            {views.map(view => <button key={view.value} type="button" aria-pressed={query.view === view.value}
              onClick={() => setQuery({ ...query, view: view.value, page: 1 })}
              className={`inline-flex min-h-11 items-center gap-1.5 border-b-2 px-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${query.view === view.value ? 'border-primary text-primary' : 'border-transparent text-on-surface-variant hover:border-outline-variant hover:text-on-surface'}`}>
              {view.label}{view.value === 'all' && <span className="text-xs tabular-nums">{count(summary?.total)}</span>}
            </button>)}
          </div>
        </div>

        <AsyncState loading={loading} error={error} onRetry={reload} skeleton={<div className="divide-y divide-outline-variant" aria-label="Đang tải kết quả">
          {[0, 1, 2].map(index => <div key={index} className="space-y-3 px-5 py-6"><div className="h-3 w-40 rounded bg-surface-container-low" /><div className="h-4 w-4/5 rounded bg-surface-container-low" /><div className="h-3 w-3/5 rounded bg-surface-container-low" /></div>)}
        </div>}>
          {result?.items.length ? <div className="divide-y divide-outline-variant">
            {result.items.map(item => <article key={item._id} className="min-w-0 space-y-3 px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-semibold text-on-surface">{item.kind === 'comment' ? 'Đánh giá khách hàng' : 'Phản hồi của thợ'}</h4>
                  <span className={`rounded-full px-2 py-1 text-xs font-semibold ${decisionStyles[item.decision]}`}>
                    {decisionLabels[item.decision]}
                  </span>
                </div>
                <time className="text-xs text-on-surface-variant" dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('vi-VN')}</time>
              </div>
              <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-6 text-on-surface">{item.content}</p>
              <div className="rounded-lg bg-surface-container-low px-3 py-2">
                <p className="text-xs font-semibold text-on-surface">{sourceLabels[item.source]}</p>
                <p className="mt-1 wrap-anywhere text-xs leading-5 text-on-surface-variant">{item.reason}</p>
              </div>
              {item.reviewedAt && <p className="text-xs text-on-surface-variant">{item.status === 'approved' ? 'Admin đã cho phép' : 'Admin yêu cầu sửa ngôn từ'} lúc {new Date(item.reviewedAt).toLocaleString('vi-VN')}</p>}
              {item.feedback && !item.isCurrent && <p className="text-xs leading-5 text-on-surface-variant">Đánh giá đã thay đổi hoặc không còn hiệu lực.</p>}
              {item.needsReview && !item.feedback && <p className="text-xs leading-5 text-on-surface-variant">Nội dung chưa đăng. Người viết cần gửi lại sau khi được duyệt.</p>}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-on-surface-variant">{item.feedback && item.isCurrent && <>
                  <span className="font-semibold text-on-surface">{item.feedback.rating}/5 sao</span><span className="mx-2" aria-hidden="true">·</span>{item.feedback.isVisible ? 'Đang hiển thị' : 'Đã ẩn'}
                </>}</div>
                <div className="flex flex-wrap gap-2">
                  {item.feedback && <button type="button" className="btn-secondary min-h-11 text-xs" onClick={() => onOpenFeedback(item.feedback!._id)}>Xem đánh giá</button>}
                  {item.needsReview && item.isCurrent && item.feedback && !item.feedback.isVisible && <button type="button" className="btn-primary min-h-11 text-xs" onClick={() => onShowFeedback(item.feedback!._id, item.feedback!.updatedAt)}>Hiện đánh giá</button>}
                  {item.needsReview && !item.feedback && <>
                    <button type="button" className="btn-secondary min-h-11 text-xs" disabled={busy} onClick={() => void reviewLegacy(item._id, 'rejected')}>Yêu cầu sửa ngôn từ</button>
                    <button type="button" className="btn-primary min-h-11 text-xs" disabled={busy} onClick={() => void reviewLegacy(item._id, 'approved')}>Cho phép gửi lại</button>
                  </>}
                </div>
              </div>
            </article>)}
          </div> : <div className="flex w-full min-w-0 flex-col items-center px-5 py-12 text-center">
            <h4 className="text-sm font-semibold text-on-surface">{query.view === 'attention' ? 'Không có nội dung cần xem lại' : 'Chưa có kết quả phù hợp'}</h4>
            <p className="mt-2 w-full min-w-0 max-w-[32rem] whitespace-normal break-normal text-sm leading-6 text-on-surface-variant">Bạn có thể chọn khoảng thời gian khác để xem thêm kết quả kiểm duyệt.</p>
          </div>}
        </AsyncState>
      </section>
      {result && !loading && !error && <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-on-surface-variant">
        <span>Cập nhật lúc {new Date(result.period.end).toLocaleString('vi-VN')}</span>
        {result.pagination.totalPages > 1 && <Pagination page={query.page} totalPages={result.pagination.totalPages} onChange={page => setQuery({ ...query, page })} />}
      </div>}
    </div>
  </Modal>;
}
