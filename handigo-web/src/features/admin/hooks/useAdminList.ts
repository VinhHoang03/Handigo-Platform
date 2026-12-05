import { getErrorMessage } from '@/utils/apiError';
import { useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/admin.api';
import type { AdminApplication, AdminQuery, AdminUser, ListResult } from '../types/admin.types';

export function useAdminList(mode: 'users' | 'applications', query: AdminQuery) {
  const [result, setResult] = useState<ListResult<AdminUser | AdminApplication> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useToastFeedback<string>('', "error");
  const load = useCallback(async () => {
    try {
      setLoading(true); setError('');
      setResult(mode === 'users' ? await adminApi.users(query) : await adminApi.applications(query));
    } catch (e) { setError(getErrorMessage(e, 'Không thể tải dữ liệu.')); }
    finally { setLoading(false); }
  }, [mode, query, setError]);
  useEffect(() => {
    let active = true;
    const request = mode === 'users' ? adminApi.users(query) : adminApi.applications(query);
    request
      .then((value) => { if (active) setResult(value); })
      .catch((e: unknown) => { if (active) setError(getErrorMessage(e, 'Không thể tải dữ liệu.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [mode, query, setError]);
  return { result, loading, error, load };
}
