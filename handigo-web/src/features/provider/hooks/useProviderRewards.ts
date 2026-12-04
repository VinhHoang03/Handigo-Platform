import { useCallback, useEffect, useState } from 'react';
import { createAuthenticatedSocket } from '@/realtime/authenticatedSocket';

/** Tăng phiên bản khi dữ liệu thưởng có thể đã đổi: sự kiện realtime hoặc quay lại tab. */
export function useRewardSync() {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    const onVisible = () => {
      if (document.visibilityState === 'visible') bump();
    };
    const { socket, dispose } = createAuthenticatedSocket();
    const events = ['notification:new', 'order:updated', 'connect'];
    events.forEach((event) => socket.on(event, bump));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      events.forEach((event) => socket.off(event, bump));
      document.removeEventListener('visibilitychange', onVisible);
      dispose();
    };
  }, []);

  return version;
}

/**
 * Đọc dữ liệu thưởng. `read` phải ổn định (useCallback): đổi `read` là đổi truy vấn,
 * còn đổi `version` chỉ làm mới ngầm và giữ dữ liệu đang hiển thị.
 */
export function useRewardRead<T>(read: () => Promise<T>, version: number) {
  const [state, setState] = useState<{ read: () => Promise<T>; data?: T; failed: boolean }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    read().then(
      (data) => {
        if (!cancelled) setState({ read, data, failed: false });
      },
      () => {
        if (!cancelled) {
          setState((previous) => ({ read, data: previous?.read === read ? previous.data : undefined, failed: true }));
        }
      },
    );
    return () => { cancelled = true; };
  }, [read, version, attempt]);

  const reload = useCallback(() => {
    setState(undefined);
    setAttempt((value) => value + 1);
  }, []);
  const current = state?.read === read ? state : undefined;

  return { data: current?.data, loading: !current, failed: !!current?.failed && !current.data, reload };
}
