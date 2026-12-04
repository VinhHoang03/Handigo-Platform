import type { Socket } from 'socket.io-client';
import { useCallStore } from './call.store';

interface Ack<T> { success: boolean; message?: string; data?: T }
interface IncomingCall {
  callId: string;
  conversationId: string;
  orderCode: string;
  caller: { id: string; fullName: string; avatar?: string | null };
  iceServers: RTCIceServer[];
}
interface Signal { callId: string; description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }

const END_MESSAGES: Record<string, string> = {
  ended: 'Cuộc gọi đã kết thúc.',
  rejected: 'Người nhận đã từ chối cuộc gọi.',
  cancelled: 'Người gọi đã hủy cuộc gọi.',
  missed: 'Cuộc gọi không được trả lời.',
  disconnected: 'Mất kết nối, cuộc gọi đã kết thúc.',
  answered_elsewhere: 'Cuộc gọi đã được trả lời trên thiết bị khác.',
};

interface Session {
  id?: string;
  iceServers: RTCIceServer[];
  peer?: RTCPeerConnection;
  stream?: MediaStream;
  candidates: RTCIceCandidateInit[];
}

export function createCallController(socket: Socket) {
  const store = useCallStore;
  // Mỗi phiên gọi có đối tượng riêng; tác vụ bất đồng bộ của phiên cũ tự bỏ qua.
  let session: Session | null = null;

  const request = <T>(event: string, payload: object) => new Promise<T>((resolve, reject) => {
    if (!socket.connected) {
      reject(new Error('Chưa kết nối máy chủ. Vui lòng thử lại.'));
      return;
    }
    socket.timeout(10000).emit(event, payload, (error: Error | null, ack?: Ack<T>) => {
      if (error || !ack?.success) reject(new Error(ack?.message || 'Máy chủ không phản hồi.'));
      else resolve(ack.data as T);
    });
  });

  const release = () => {
    session?.stream?.getTracks().forEach((track) => track.stop());
    session?.peer?.close();
    session = null;
  };

  const finish = (message: string) => {
    release();
    store.setState({ phase: 'ended', message, remoteStream: null });
  };

  const hangUp = (message = END_MESSAGES.ended) => {
    const id = session?.id;
    if (id) socket.emit('call:end', { callId: id }, () => undefined);
    finish(message);
  };

  const openMicrophone = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      throw new Error('Trình duyệt không hỗ trợ cuộc gọi. Hãy mở bằng HTTPS trên trình duyệt mới.');
    }
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      throw new Error('Không thể dùng micro. Hãy cấp quyền micro cho trang này.');
    }
  };

  const createPeer = (current: Session) => {
    const peer = new RTCPeerConnection({ iceServers: current.iceServers });
    current.peer = peer;
    current.stream!.getTracks().forEach((track) => peer.addTrack(track, current.stream!));
    peer.onicecandidate = ({ candidate }) => {
      if (candidate && session === current) {
        socket.emit('call:signal', { callId: current.id, candidate: candidate.toJSON() }, () => undefined);
      }
    };
    peer.ontrack = ({ streams }) => {
      if (session === current) store.setState({ remoteStream: streams[0] ?? null });
    };
    peer.onconnectionstatechange = () => {
      if (session !== current) return;
      if (peer.connectionState === 'connected' && !store.getState().connectedAt) {
        store.setState({ phase: 'connected', connectedAt: Date.now() });
      }
      if (peer.connectionState === 'failed') hangUp('Không thể kết nối âm thanh giữa hai thiết bị.');
    };
    return peer;
  };

  const begin = (iceServers: RTCIceServer[] = []): Session => {
    session = { iceServers, candidates: [] };
    return session;
  };

  const isBusy = () => session !== null;

  const start = async (conversationId: string, peerName: string) => {
    if (isBusy()) return;
    const current = begin();
    store.setState({ phase: 'outgoing', peerName, orderCode: '', muted: false, connectedAt: null, message: '', remoteStream: null });
    try {
      const stream = await openMicrophone();
      if (session !== current) { stream.getTracks().forEach((track) => track.stop()); return; }
      current.stream = stream;
      const result = await request<{ callId: string; iceServers: RTCIceServer[] }>('call:start', { conversationId });
      if (session !== current) { socket.emit('call:end', { callId: result.callId }, () => undefined); return; }
      current.id = result.callId;
      current.iceServers = result.iceServers;
    } catch (error) {
      if (session === current) finish((error as Error).message);
    }
  };

  const accept = async () => {
    const current = session;
    if (!current?.id || store.getState().phase !== 'incoming') return;
    store.setState({ phase: 'connecting' });
    try {
      const stream = await openMicrophone();
      if (session !== current) { stream.getTracks().forEach((track) => track.stop()); return; }
      current.stream = stream;
      createPeer(current);
      await request('call:accept', { callId: current.id });
    } catch (error) {
      if (session === current) hangUp((error as Error).message);
    }
  };

  const toggleMute = () => {
    const muted = !store.getState().muted;
    session?.stream?.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    store.setState({ muted });
  };

  const handleIncoming = (call: IncomingCall) => {
    if (session) return;
    begin(call.iceServers).id = call.callId;
    store.setState({ phase: 'incoming', peerName: call.caller.fullName, orderCode: call.orderCode, muted: false, connectedAt: null, message: '', remoteStream: null });
  };

  const handleAccepted = async ({ callId }: { callId: string }) => {
    const current = session;
    if (!current || current.id !== callId) return;
    store.setState({ phase: 'connecting' });
    try {
      const peer = createPeer(current);
      await peer.setLocalDescription(await peer.createOffer());
      await request('call:signal', { callId, description: { type: 'offer', sdp: peer.localDescription!.sdp } });
    } catch {
      if (session === current) hangUp('Không thể thiết lập cuộc gọi.');
    }
  };

  const handleSignal = async ({ callId, description, candidate }: Signal) => {
    const current = session;
    const peer = current?.peer;
    if (!current || current.id !== callId || !peer) return;
    try {
      if (candidate) {
        // Ứng viên ICE có thể tới trước mô tả phiên nên cần xếp hàng.
        if (peer.remoteDescription) await peer.addIceCandidate(candidate);
        else current.candidates.push(candidate);
        return;
      }
      if (!description) return;
      await peer.setRemoteDescription(description);
      for (const item of current.candidates.splice(0)) await peer.addIceCandidate(item);
      if (description.type === 'offer') {
        await peer.setLocalDescription(await peer.createAnswer());
        await request('call:signal', { callId, description: { type: 'answer', sdp: peer.localDescription!.sdp } });
      }
    } catch {
      if (session === current) hangUp('Không thể thiết lập cuộc gọi.');
    }
  };

  const handleEnded = ({ callId, reason }: { callId: string; reason: string }) => {
    if (session?.id === callId) finish(END_MESSAGES[reason] ?? END_MESSAGES.ended);
  };

  const handleDisconnect = () => {
    if (session) finish(END_MESSAGES.disconnected);
  };

  socket.on('call:incoming', handleIncoming);
  socket.on('call:accepted', handleAccepted);
  socket.on('call:signal', handleSignal);
  socket.on('call:ended', handleEnded);
  socket.on('disconnect', handleDisconnect);

  store.setState({ actions: { start, accept, hangUp: () => hangUp(), toggleMute } });

  return () => {
    if (session) hangUp();
    socket.off('call:incoming', handleIncoming);
    socket.off('call:accepted', handleAccepted);
    socket.off('call:signal', handleSignal);
    socket.off('call:ended', handleEnded);
    socket.off('disconnect', handleDisconnect);
    store.getState().reset();
  };
}
