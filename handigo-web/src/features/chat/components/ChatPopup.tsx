import { useToast, useToastFeedback } from "@/components/common/Toast";
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isAxiosError } from 'axios';
import { AsyncState } from '@/components/common/AsyncState';
import { InitialsAvatar } from '@/components/common/InitialsAvatar';
import { useAuthStore } from '@/features/auth/store/auth.store';
import { chatApi } from '../api/chat.api';
import { useChatMessages } from '../hooks/useChatMessages';
import type { ChatMessage, Conversation } from '../types/chat.types';
import { ChatHeaderMenu } from './ChatHeaderMenu';
import { ChatReportDialog } from './ChatReportDialog';
import { MessageComposer } from './MessageComposer';
import { MessageThread } from './MessageThread';
import { normalizeImageUrl } from '@/utils/imageUrl';
import { useChatUiStore } from '../store/chatUi.store';
import { conversationOrderLabel } from '../utils/activeConversations';
import { MessageCircle, Minus, Phone, Wrench, X } from 'lucide-react';
import { useCallStore } from '@/features/call/call.store';

type ChatPopupProps = { orderId?: string; conversation?: Conversation; open: boolean; onClose: () => void };

export function ChatPopup(props: ChatPopupProps) {
  const accountId = useAuthStore((state) => state.user?.id || state.user?._id);
  return <ChatPopupContent key={`${accountId}:${props.conversation?._id ?? props.orderId}:${props.open}`} {...props} />;
}

function ChatPopupContent({ orderId, conversation: initialConversation, open, onClose }: ChatPopupProps) {
  const { addToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);
  const currentUserId = currentUser?.id || currentUser?._id || '';
  const [conversation, setConversation] = useState<Conversation | null>(initialConversation ?? null);
  const threadId = conversation?._id;
  const [minimized, setMinimized] = useState(false);
  const minimizedRef = useRef(false);
  const unseenRef = useRef(false);
  const [availability, setAvailability] = useState<{
    threadId: string;
    activeOrder?: { _id: string; orderCode: string } | null;
  }>();
  const availabilityRequest = useRef({ revision: 0 });
  const currentAvailability = availability?.threadId === threadId ? availability : undefined;
  const activeOrder = currentAvailability?.activeOrder;
  const conversationId = activeOrder ? threadId : undefined;
  const refreshAvailability = useCallback(async () => {
    if (!open || !threadId) return;
    const pending = availabilityRequest.current;
    const request = ++pending.revision;
    try {
      const result = await chatApi.availability(threadId);
      if (request === pending.revision) setAvailability({ threadId, activeOrder: result.activeOrder });
    } catch {
      if (request === pending.revision) setAvailability({ threadId });
    }
  }, [open, threadId]);
  // Chỉ đánh dấu đã đọc khi người dùng đang thực sự nhìn thấy khung chat.
  const flushSeen = useCallback(() => {
    if (!threadId || !unseenRef.current || minimizedRef.current || document.visibilityState !== 'visible') return;
    unseenRef.current = false;
    void chatApi.seen(threadId).catch(() => { unseenRef.current = true; });
  }, [threadId]);
  const handleIncoming = useCallback((message: ChatMessage) => {
    const senderId = typeof message.senderId === 'string' ? message.senderId : message.senderId?._id;
    if (senderId === currentUserId) return;
    unseenRef.current = true;
    flushSeen();
  }, [currentUserId, flushSeen]);
  useEffect(() => {
    minimizedRef.current = minimized;
    flushSeen();
  }, [minimized, flushSeen]);
  const history = useChatMessages(open && threadId ? threadId : null, refreshAvailability, handleIncoming);
  const { messages, setMessages, addMessage, updateMessage, removeMessage } = history;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useToastFeedback<string>('', "error");
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [partner, setPartner] = useState<{ fullName: string; avatar?: string | null } | null>(null);
  const registerOpenPopup = useChatUiStore((state) => state.registerOpenPopup);
  const unregisterOpenPopup = useChatUiStore((state) => state.unregisterOpenPopup);
  const menuRef = useRef<HTMLDivElement>(null);
  const callActions = useCallStore((state) => state.actions);
  const callBusy = useCallStore((state) => state.phase !== 'idle' && state.phase !== 'ended');
  useEffect(() => {
    if (!open) return;
    registerOpenPopup();
    return unregisterOpenPopup;
  }, [open, registerOpenPopup, unregisterOpenPopup]);

  useEffect(() => {
    if (!open || !threadId) return;
    const pending = availabilityRequest.current;
    let active = true;
    const refreshVisible = () => {
      if (document.visibilityState !== 'visible') return;
      flushSeen();
      void refreshAvailability();
    };
    window.addEventListener('focus', refreshVisible);
    document.addEventListener('visibilitychange', refreshVisible);
    const interval = window.setInterval(refreshVisible, 15000);
    queueMicrotask(() => { if (active) void refreshAvailability(); });
    return () => {
      active = false;
      pending.revision++;
      window.removeEventListener('focus', refreshVisible);
      document.removeEventListener('visibilitychange', refreshVisible);
      window.clearInterval(interval);
    };
  }, [open, threadId, refreshAvailability, flushSeen]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    queueMicrotask(() => { if (active) { setLoading(true); setError(''); } });
    const conversationRequest = initialConversation
      ? Promise.resolve(initialConversation)
      : orderId
        ? chatApi.getOrCreateByOrder(orderId)
        : Promise.reject(new Error('Không tìm thấy cuộc trò chuyện.'));
    conversationRequest
      .then((conversation) => {
        if (!active) return;
        setConversation(conversation);
        const role = currentUser?.role.toUpperCase();
        const customer = typeof conversation.customerId === 'object' ? conversation.customerId : null;
        const providerUser = typeof conversation.providerId === 'object' && typeof conversation.providerId.userId === 'object'
          ? conversation.providerId.userId
          : null;
        const otherUser = role === 'PROVIDER' ? customer : providerUser;
        setPartner(otherUser ? { fullName: otherUser.fullName || 'Người dùng Handigo', avatar: otherUser.avatar } : null);
      })
      .catch(() => { if (active) setError('Đơn dịch vụ chưa sẵn sàng để trò chuyện.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, orderId, initialConversation, currentUser?.role, setError]);

  const partnerName = partner?.fullName || 'Đối tác dịch vụ';

  useEffect(() => {
    const closeMenu = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', closeMenu);
    return () => document.removeEventListener('mousedown', closeMenu);
  }, []);

  if (!open) return null;

  const write = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      if (threadId && isAxiosError(error) && error.response?.data?.code === 'CHAT_ORDER_INACTIVE') {
        setAvailability({ threadId, activeOrder: null });
        void refreshAvailability();
      }
      throw error;
    }
  };

  const send = async (content: string) => {
    if (!conversationId) return;
    await write(async () => addMessage(await chatApi.send(conversationId, content)));
  };

  const sendImage = async (file: File) => {
    if (!conversationId) return;
    await write(async () => {
      const imageUrl = normalizeImageUrl(await chatApi.uploadImage(conversationId, file));
      if (!imageUrl) throw new Error('URL ảnh không hợp lệ.');
      addMessage(await chatApi.sendImage(conversationId, imageUrl));
    });
  };

  const editMessage = async (messageId: string, content: string) => {
    if (!conversationId) return;
    await write(async () => updateMessage(await chatApi.updateMessage(messageId, content)));
  };

  const deleteMessage = async (messageId: string) => {
    await chatApi.deleteMessage(messageId);
    removeMessage(messageId);
  };

  const closeChat = () => {
    setMinimized(false);
    setMenuOpen(false);
    setReportOpen(false);
    onClose();
  };

  const markAsRead = async () => {
    if (!threadId) return;
    try {
      await chatApi.seen(threadId);
      setMessages((items) => items.map((item) => ({ ...item, status: 'seen' })));
      setNotice('Đã đánh dấu cuộc trò chuyện là đã đọc.');
      addToast('Đã đánh dấu cuộc trò chuyện là đã đọc.', 'success');
      setMenuOpen(false);
    } catch {
      setNotice('Không thể đánh dấu đã đọc. Vui lòng thử lại.');
      addToast('Không thể đánh dấu đã đọc. Vui lòng thử lại.', 'error');
    }
  };

  const submitReport = async (description: string) => {
    if (!threadId) return;
    await chatApi.report(threadId, description);
    setReportOpen(false);
    setNotice('Báo cáo đã được gửi.');
    addToast('Báo cáo đã được gửi.', 'success');
  };

  if (minimized) {
    return createPortal(
      <aside role="dialog" aria-label="Trò chuyện" className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-[120] flex w-[min(360px,calc(100vw-32px))] items-center gap-3 rounded-2xl border border-outline-variant/40 bg-surface p-3 shadow-2xl">
        <button type="button" onClick={() => setMinimized(false)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <MessageCircle aria-hidden="true" size={24} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-on-surface">{partnerName}</span>
            <span className="block truncate text-xs text-on-surface-variant">Nhấn để tiếp tục trò chuyện</span>
          </span>
        </button>
        <button type="button" onClick={closeChat} aria-label="Đóng trò chuyện" className="rounded-full p-2 hover:bg-surface-container-low">
          <X aria-hidden="true" size={20} className="block" />
        </button>
      </aside>,
      document.body,
    );
  }

  return createPortal(
    <aside role="dialog" aria-label="Trò chuyện" className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[120] flex h-[min(620px,calc(100dvh-16px))] flex-col overflow-hidden rounded-3xl border border-outline-variant/50 bg-surface shadow-2xl sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[min(600px,calc(100dvh-32px))] sm:w-[400px]">
      <header className="flex items-center justify-between gap-3 bg-primary p-4 text-on-primary shadow-md">
        <div className="flex min-w-0 items-center gap-3">
          <InitialsAvatar name={partnerName} src={partner?.avatar} className="h-11 w-11 border-2 border-white/40" />
          <div className="min-w-0">
            <p className="truncate font-bold">{partnerName}</p>
            <p className="flex items-center gap-1.5 truncate text-xs opacity-85"><Wrench aria-hidden="true" size={14} />{conversation ? conversationOrderLabel(conversation) : 'Đơn dịch vụ'}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {conversationId && callActions && (
            <button type="button" disabled={callBusy} onClick={() => void callActions.start(conversationId, partnerName)} aria-label="Gọi thoại" className="rounded-full p-2 hover:bg-white/15 disabled:opacity-50"><Phone aria-hidden="true" size={20} className="block" /></button>
          )}
          <ChatHeaderMenu
            open={menuOpen}
            menuRef={menuRef}
            onToggle={() => setMenuOpen((value) => !value)}
            onMarkAsRead={() => void markAsRead()}
            onReport={() => { setReportOpen(true); setMenuOpen(false); }}
          />
          <button type="button" onClick={() => setMinimized(true)} aria-label="Thu gọn trò chuyện" className="rounded-full p-2 hover:bg-white/15"><Minus aria-hidden="true" size={20} className="block" /></button>
          <button type="button" onClick={closeChat} aria-label="Đóng cửa sổ trò chuyện" className="rounded-full p-2 hover:bg-white/15"><X aria-hidden="true" size={20} className="block" /></button>
        </div>
      </header>
      {notice && <div className="bg-primary/10 px-4 py-2 text-xs text-primary">{notice}</div>}
      {history.error && messages.length > 0 && <div role="alert" className="px-4 py-2 text-sm text-error">{history.error}<button type="button" onClick={history.retry} disabled={history.loading} className="ml-2 font-semibold underline">Thử lại</button></div>}
      <AsyncState loading={loading || (history.loading && !messages.length)} error={error || (!messages.length ? history.error : '')} onRetry={history.retry}><MessageThread messages={messages} currentUserId={currentUserId} onEdit={conversationId ? editMessage : undefined} onDelete={deleteMessage} hasMore={history.hasMore} loadingOlder={history.loading} onLoadOlder={() => void history.loadOlder()} /></AsyncState>
      {!loading && !error && conversation && <>
        {conversationId ? <MessageComposer key={conversationId} onSend={send} onSendImage={sendImage} /> : (
          <p className="border-t border-outline-variant/30 px-4 py-3 text-sm text-on-surface-variant">
            {activeOrder === null
              ? 'Đơn đã kết thúc.'
              : currentAvailability
                ? 'Không thể xác minh quyền gửi tin nhắn. Hệ thống sẽ thử lại.'
                : 'Đang xác minh quyền gửi tin nhắn.'}
          </p>
        )}
      </>}
      {reportOpen && <ChatReportDialog onClose={() => setReportOpen(false)} onSubmit={submitReport} />}
    </aside>,
    document.body,
  );
}
