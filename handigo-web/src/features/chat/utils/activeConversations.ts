import type { Conversation } from '../types/chat.types';

const idOf = (value: string | { _id: string } | undefined) => typeof value === 'string' ? value : value?._id;

// Chỉ hiện cuộc trò chuyện theo đơn còn hoạt động và đúng thợ đang phụ trách đơn đó.
export const isActiveOrderConversation = (conversation: Conversation) => {
  const order = conversation.orderId;
  if (conversation.scope !== 'order' || typeof order !== 'object') return false;
  if (!['accepted', 'in_progress'].includes(order.status ?? '')) return false;
  return !order.providerId || order.providerId === idOf(conversation.providerId);
};

export const conversationOrderLabel = (conversation: Conversation) => {
  const order = conversation.orderId;
  return typeof order === 'object' && order.orderCode ? `Đơn ${order.orderCode}` : 'Đơn dịch vụ';
};
