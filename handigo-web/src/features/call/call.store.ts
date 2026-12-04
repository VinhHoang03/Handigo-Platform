import { create } from 'zustand';

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected' | 'ended';

interface CallActions {
  start: (conversationId: string, peerName: string) => Promise<void>;
  accept: () => Promise<void>;
  hangUp: () => void;
  toggleMute: () => void;
}

interface CallState {
  phase: CallPhase;
  peerName: string;
  orderCode: string;
  muted: boolean;
  connectedAt: number | null;
  message: string;
  remoteStream: MediaStream | null;
  actions: CallActions | null;
  reset: () => void;
}

const idle = {
  phase: 'idle' as CallPhase,
  peerName: '',
  orderCode: '',
  muted: false,
  connectedAt: null,
  message: '',
  remoteStream: null,
};

export const useCallStore = create<CallState>((set) => ({
  ...idle,
  actions: null,
  reset: () => set(idle),
}));
