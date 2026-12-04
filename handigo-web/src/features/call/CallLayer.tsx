import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, MicOff, Phone, PhoneOff } from 'lucide-react';
import { InitialsAvatar } from '@/components/common/InitialsAvatar';
import { useAuthStore } from '@/features/auth/store/auth.store';
import { createAuthenticatedSocket } from '@/realtime/authenticatedSocket';
import { createCallController } from './callController';
import { useCallStore } from './call.store';

export function CallLayer() {
  const user = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const role = user?.role.toUpperCase();
  const canCall = isAuthenticated && (role === 'CUSTOMER' || (role === 'PROVIDER' &&
    (!user?.providerOnboardingStatus || user.providerOnboardingStatus === 'APPROVED')));
  const accountId = user?.id || user?._id;

  useEffect(() => {
    if (!canCall) return;
    const { socket, dispose } = createAuthenticatedSocket();
    const stop = createCallController(socket);
    return () => { stop(); dispose(); };
  }, [canCall, accountId]);

  return canCall ? <CallPanel /> : null;
}

// Chuông tạo bằng Web Audio để không cần thêm tệp âm thanh.
function useRingtone(active: boolean) {
  useEffect(() => {
    if (!active || typeof AudioContext === 'undefined') return;
    const context = new AudioContext();
    const ring = () => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 440;
      gain.gain.value = 0.08;
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.8);
    };
    ring();
    const timer = window.setInterval(ring, 2000);
    return () => {
      window.clearInterval(timer);
      void context.close();
    };
  }, [active]);
}

function CallDuration({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return <>{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</>;
}

function CallPanel() {
  const { phase, peerName, orderCode, muted, connectedAt, message, remoteStream, actions, reset } = useCallStore();
  const audioRef = useRef<HTMLAudioElement>(null);
  useRingtone(phase === 'incoming');

  useEffect(() => {
    if (audioRef.current) audioRef.current.srcObject = remoteStream;
  }, [remoteStream]);

  useEffect(() => {
    if (phase !== 'ended') return;
    const timer = window.setTimeout(reset, 3000);
    return () => window.clearTimeout(timer);
  }, [phase, reset]);

  if (phase === 'idle') return null;

  const status = {
    outgoing: 'Đang gọi...',
    incoming: 'Cuộc gọi thoại đến',
    connecting: 'Đang kết nối...',
    connected: '',
    ended: message,
  }[phase];

  return createPortal(
    <div className="fixed inset-0 z-[180] grid place-items-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-label={`Cuộc gọi với ${peerName}`} className="flex w-full max-w-sm flex-col items-center gap-3 rounded-3xl bg-surface p-8 text-center text-on-surface shadow-2xl">
        <InitialsAvatar name={peerName} className="h-20 w-20" />
        <p className="text-xl font-bold">{peerName}</p>
        {orderCode && <p className="text-xs text-on-surface-variant">Đơn {orderCode}</p>}
        <p role="status" className="text-sm text-on-surface-variant">
          {phase === 'connected' && connectedAt ? <CallDuration since={connectedAt} /> : status}
        </p>
        <audio ref={audioRef} autoPlay />
        <div className="mt-4 flex items-center justify-center gap-6">
          {phase === 'ended' ? (
            <button type="button" onClick={reset} className="rounded-full border border-outline-variant px-6 py-2 text-sm font-semibold">Đóng</button>
          ) : (
            <>
              {phase === 'incoming' && (
                <button type="button" onClick={() => void actions?.accept()} aria-label="Nghe máy" className="rounded-full bg-primary p-4 text-on-primary"><Phone aria-hidden="true" size={24} /></button>
              )}
              {(phase === 'connecting' || phase === 'connected') && (
                <button type="button" onClick={actions?.toggleMute} aria-label={muted ? 'Bật micro' : 'Tắt micro'} aria-pressed={muted} className="rounded-full border border-outline-variant p-4">
                  {muted ? <MicOff aria-hidden="true" size={24} /> : <Mic aria-hidden="true" size={24} />}
                </button>
              )}
              <button type="button" onClick={actions?.hangUp} aria-label={phase === 'incoming' ? 'Từ chối' : 'Kết thúc cuộc gọi'} className="rounded-full bg-error p-4 text-on-error"><PhoneOff aria-hidden="true" size={24} /></button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
