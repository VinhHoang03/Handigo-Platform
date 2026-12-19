import { useAuthStore } from '@/features/auth/store/auth.store';
import { createAuthenticatedSocket } from '@/realtime/authenticatedSocket';

type Connection = ReturnType<typeof createAuthenticatedSocket> & { accountId: string; users: number };

let current: Connection | null = null;

/** Mọi thành phần chat của một tài khoản dùng chung một kết nối realtime. */
export function acquireChatSocket() {
  const user = useAuthStore.getState().user;
  const accountId = user?.id || user?._id || '';
  if (!current || current.accountId !== accountId) {
    current?.dispose();
    current = { ...createAuthenticatedSocket(), accountId, users: 0 };
  }
  const connection = current;
  connection.users++;
  let released = false;
  return {
    socket: connection.socket,
    release: () => {
      if (released) return;
      released = true;
      connection.users--;
      if (connection.users > 0 || current !== connection) return;
      connection.dispose();
      current = null;
    },
  };
}
