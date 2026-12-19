import { useEffect, useRef, useState, type ReactNode } from 'react';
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

  const isLive = phase === 'connecting' || phase === 'connected';
  const isIncoming = phase === 'incoming';

  return createPortal(
    <div className="fixed inset-0 z-[180] flex items-center justify-center bg-on-surface/60 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Cuộc gọi với ${peerName}`}
        className="w-full max-w-[28rem] overflow-hidden rounded-3xl bg-surface-container-lowest text-on-surface shadow-2xl"
      >
        <div className="flex flex-col items-center gap-3 bg-gradient-to-b from-primary to-primary-pressed px-8 pb-8 pt-10 text-center text-on-primary">
          <InitialsAvatar name={peerName} className="h-24 w-24 ring-4 ring-white/40" textClassName="text-3xl" />
          <p className="font-headline-md text-2xl font-semibold">{peerName}</p>
          {orderCode && (
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">Đơn {orderCode}</span>
          )}
          <p role="status" className="mt-1 min-h-6 text-base font-medium text-white/90">
            {phase === 'connected' && connectedAt ? <CallDuration since={connectedAt} /> : status}
          </p>
        </div>

        <audio ref={audioRef} autoPlay />

        <div className="px-8 py-8">
          {phase === 'ended' ? (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={reset}
                className="rounded-full border border-outline-variant px-8 py-3 text-sm font-semibold text-on-surface transition hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Đóng
              </button>
            </div>
          ) : (
            <div className="flex items-start justify-center gap-8">
              {isIncoming && (
                <CallControl
                  label="Nghe máy"
                  tone="accept"
                  onClick={() => void actions?.accept()}
                  icon={<Phone aria-hidden="true" size={26} />}
                />
              )}
              {isLive && (
                <CallControl
                  label={muted ? 'Bật micro' : 'Tắt micro'}
                  tone="neutral"
                  pressed={muted}
                  onClick={actions?.toggleMute}
                  icon={muted ? <MicOff aria-hidden="true" size={26} /> : <Mic aria-hidden="true" size={26} />}
                />
              )}
              <CallControl
                label={isIncoming ? 'Từ chối' : 'Kết thúc'}
                tone="danger"
                onClick={actions?.hangUp}
                icon={<PhoneOff aria-hidden="true" size={26} />}
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

type CallControlProps = {
  label: string;
  tone: 'accept' | 'neutral' | 'danger';
  icon: ReactNode;
  onClick?: () => void;
  pressed?: boolean;
};

const toneClass: Record<CallControlProps['tone'], string> = {
  accept: 'bg-success text-white hover:brightness-110',
  neutral: 'bg-surface-container text-on-surface hover:bg-surface-container-high',
  danger: 'bg-error text-on-error hover:brightness-110',
};

function CallControl({ label, tone, icon, onClick, pressed }: CallControlProps) {
  return (
    <div className="flex w-24 flex-col items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={pressed}
        className={`grid h-16 w-16 place-items-center rounded-full shadow-md transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${toneClass[tone]}`}
      >
        {icon}
      </button>
      <span className="text-center text-sm font-medium text-on-surface-variant">{label}</span>
    </div>
  );
}
