import { useEffect } from 'react';
import { acquireChatSocket } from '../realtime/chatSocket';
import type { ChatMessage } from '../types/chat.types';

export function useChatSocket(
  conversationId: string | null,
  onMessage: (message: ChatMessage) => void,
  onMessageUpdated: (message: ChatMessage) => void,
  onMessageDeleted: (messageId: string) => void,
  onReconnect?: () => void,
  onOrderUpdated?: () => void,
) {
  useEffect(() => {
    if (!conversationId) return;
    const { socket, release } = acquireChatSocket();
    const joinConversation = () => socket.emit('conversation:join', { conversationId });
    const handleConnect = () => {
      joinConversation();
      onReconnect?.();
      onOrderUpdated?.();
    };
    const handleMessage = (message: ChatMessage) => {
      if (message.conversationId === conversationId) onMessage(message);
    };
    const handleUpdatedMessage = (message: ChatMessage) => {
      if (message.conversationId === conversationId) onMessageUpdated(message);
    };
    const handleDeletedMessage = (payload: { messageId: string }) =>
      onMessageDeleted(payload.messageId);

    socket.on('connect', handleConnect);
    socket.on('message:new', handleMessage);
    socket.on('message:updated', handleUpdatedMessage);
    socket.on('message:deleted', handleDeletedMessage);
    if (onOrderUpdated) socket.on('order:updated', onOrderUpdated);
    // Kết nối dùng chung có thể đã sẵn sàng từ trước nên không phát lại sự kiện connect.
    if (socket.connected) joinConversation();
    return () => {
      socket.off('connect', handleConnect);
      socket.off('message:new', handleMessage);
      socket.off('message:updated', handleUpdatedMessage);
      socket.off('message:deleted', handleDeletedMessage);
      if (onOrderUpdated) socket.off('order:updated', onOrderUpdated);
      release();
    };
  }, [conversationId, onMessage, onMessageDeleted, onMessageUpdated, onReconnect, onOrderUpdated]);
}
