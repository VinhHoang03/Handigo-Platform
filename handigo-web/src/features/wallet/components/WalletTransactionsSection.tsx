import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AsyncState } from '@/components/common/AsyncState';
import { Pagination } from '@/components/common/Pagination';
import { Skeleton } from '@/components/common/Skeleton';
import { walletApi } from '../api/wallet.api';
import type { WalletTransaction, WalletTransactionQuery } from '../types/wallet.types';
import { transactionLabels, getErrorMessage } from './wallet-formatters';
import { WalletTransactionTable } from './WalletTransactionTable';

export interface WalletSectionHandle {
  refresh: () => Promise<void>;
}

interface WalletTransactionsSectionProps {
  onError: (message: string) => void;
  pageSize?: number;
  groupSettlements?: boolean;
  ref?: Ref<WalletSectionHandle>;
}

const transactionsSkeleton = (
  <div className="space-y-3">
    {Array.from({ length: 5 }, (_, index) => (
      <div key={index} className="flex items-center gap-6 py-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-5 w-20" rounded="rounded-full" />
        <Skeleton className="h-4 w-28" />
      </div>
    ))}
  </div>
);

/** Lịch sử giao dịch ví: tự quản lý query/phân trang, cha chỉ nhận lỗi qua onError. */
export function WalletTransactionsSection({ onError, ref, pageSize = 8, groupSettlements = false }: WalletTransactionsSectionProps) {
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [query, setQuery] = useState<WalletTransactionQuery>({ page: 1, type: '' });
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const latestRequest = useRef(0);
  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const result = await walletApi.listTransactions({
        ...query, limit: pageSize, type: query.type || undefined, groupSettlements,
        status: groupSettlements ? "success" : undefined,
        fromDate: query.fromDate ? `${query.fromDate}T00:00:00+07:00` : undefined,
        toDate: query.toDate ? `${query.toDate}T23:59:59.999+07:00` : undefined,
      });
      if (request !== latestRequest.current) return;
      setTransactions(result.items);
      setTotalPages(result.pagination.totalPages || 1);
    } catch (err) {
      if (request !== latestRequest.current) return;
      setTransactions([]);
      setTotalPages(1);
      onError(getErrorMessage(err));
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [query, onError, pageSize, groupSettlements]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void load();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [load]);

  useImperativeHandle(ref, () => ({ refresh: load }), [load]);

  return (
    <section className="rounded-xl border border-outline-variant/20 bg-surface-container-lowest p-5 shadow-sm">
      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-title-lg font-bold text-on-surface">Lịch sử giao dịch</h2>
          <p className="text-sm text-on-surface-variant">Các biến động số dư ví theo thời gian gần nhất.</p>
        </div>
        <select
          value={query.type || ''}
          onChange={(event) => setQuery({ ...query, type: event.target.value as WalletTransactionQuery['type'], page: 1 })}
          className="rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3 outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="">Tất cả loại giao dịch</option>
          {Object.entries(transactionLabels).filter(([value]) => groupSettlements || value !== 'provider_weekly_reward').map(([value, label]) => (
            <option key={value} value={value}>{groupSettlements && value === 'provider_earning' ? 'Tiền dịch vụ vào ví' : label}</option>
          ))}
        </select>
      </div>

      {groupSettlements && (
        <div className="mb-5 flex flex-wrap items-center gap-3 text-sm">
          <div className="flex rounded-xl bg-surface-container-low p-1">
            {([['', 'Tất cả'], ['in', 'Tiền vào'], ['out', 'Tiền ra']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={(query.direction || '') === value}
                className="rounded-lg px-3 py-2 font-semibold aria-pressed:bg-surface-container-lowest aria-pressed:text-primary aria-pressed:shadow-sm"
                onClick={() => setQuery({ ...query, direction: value || undefined, page: 1 })}>
                {label}
              </button>
            ))}
          </div>
          {(['fromDate', 'toDate'] as const).map(field => (
            <label key={field} className="flex items-center gap-2">
              {field === 'fromDate' ? 'Từ' : 'Đến'}
              <input type="date" value={query[field] || ''} className="rounded-lg border border-outline-variant bg-transparent p-2"
                min={field === 'toDate' ? query.fromDate : undefined} max={field === 'fromDate' ? query.toDate : undefined}
                onChange={event => setQuery({ ...query, [field]: event.target.value, page: 1 })} />
            </label>
          ))}
          {(query.fromDate || query.toDate || query.direction || query.type) && (
            <button type="button" className="font-semibold text-primary" onClick={() => setQuery({ page: 1 })}>Xóa bộ lọc</button>
          )}
        </div>
      )}
      <AsyncState loading={loading} error="" empty={!transactions.length} emptyMessage="Chưa có giao dịch ví." skeleton={transactionsSkeleton}>
        <WalletTransactionTable items={transactions} />
      </AsyncState>
      <Pagination page={query.page || 1} totalPages={totalPages} onChange={(page) => setQuery({ ...query, page })} />
    </section>
  );
}
