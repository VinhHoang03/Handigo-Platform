import { randomUUID } from "crypto";
import type { Server, Socket } from "socket.io";
import * as chatService from "../services/chat.service";
import { callIdSchema, callSignalSchema } from "../validations/call.validator";
import { conversationIdParamSchema } from "../validations/chat.validator";
import { AppError } from "../utils/appError";
import { createLogger } from "../utils/logger";

const logger = createLogger("CallSignaling");
const RING_TIMEOUT_MS = 45_000;
const MAX_SIGNALS_PER_CALL = 600;

type CallRole = "CUSTOMER" | "PROVIDER" | "ADMIN";
type EndReason = "ended" | "rejected" | "cancelled" | "missed" | "disconnected" | "answered_elsewhere";

interface ActiveCall {
  id: string;
  conversationId: string;
  orderCode: string;
  caller: { id: string; fullName: string; avatar: string | null };
  callerSocketId: string;
  calleeUserId: string;
  calleeSocketId: string | null;
  signals: number;
  ringTimer: ReturnType<typeof setTimeout>;
}

// Trạng thái cuộc gọi chỉ giữ trong bộ nhớ của một tiến trình máy chủ.
const calls = new Map<string, ActiveCall>();

const splitUrls = (value?: string) => (value ?? "").split(",").map((url) => url.trim()).filter(Boolean);

export const getIceServers = () => {
  const stun = splitUrls(process.env.WEBRTC_STUN_URLS);
  const turn = splitUrls(process.env.WEBRTC_TURN_URLS);
  return [
    { urls: stun.length ? stun : ["stun:stun.l.google.com:19302"] },
    ...(turn.length
      ? [{
        urls: turn,
        username: process.env.WEBRTC_TURN_USERNAME ?? "",
        credential: process.env.WEBRTC_TURN_CREDENTIAL ?? "",
      }]
      : []),
  ];
};

const findUserCall = (userId: string) =>
  [...calls.values()].find((call) => call.caller.id === userId || call.calleeUserId === userId);

const incomingPayload = (call: ActiveCall) => ({
  callId: call.id,
  conversationId: call.conversationId,
  orderCode: call.orderCode,
  caller: call.caller,
  iceServers: getIceServers(),
});

const finishCall = (io: Server, call: ActiveCall, reason: EndReason) => {
  if (!calls.delete(call.id)) return;
  clearTimeout(call.ringTimer);
  io.to([call.callerSocketId, call.calleeSocketId ?? `user:${call.calleeUserId}`])
    .emit("call:ended", { callId: call.id, reason });
};

const errorMessage = (error: unknown) => {
  if (error instanceof AppError) return error.message;
  logger.warn("Không xử lý được sự kiện cuộc gọi.", { message: (error as Error)?.message });
  return "Không thể thực hiện cuộc gọi. Vui lòng thử lại.";
};

export const registerCallHandlers = (
  io: Server,
  socket: Socket,
  user: { id: string; role: CallRole },
) => {
  // Người nhận vừa mở ứng dụng khi chuông còn đổ thì vẫn thấy cuộc gọi.
  const pending = findUserCall(user.id);
  if (pending && pending.calleeUserId === user.id && !pending.calleeSocketId) {
    socket.emit("call:incoming", incomingPayload(pending));
  }

  const handle = (event: string, work: (payload: unknown) => Promise<unknown> | unknown) => {
    socket.on(event, async (payload, callback) => {
      try {
        const data = await work(payload);
        if (typeof callback === "function") callback({ success: true, data });
      } catch (error) {
        if (typeof callback === "function") callback({ success: false, message: errorMessage(error) });
      }
    });
  };

  const requireCall = (callId: string) => {
    const call = calls.get(callId);
    if (!call) throw new AppError("Cuộc gọi đã kết thúc.", 404);
    return call;
  };

  socket.on("call:start", async (payload, callback) => {
    try {
      const { conversationId } = conversationIdParamSchema.parse(payload);
      const context = await chatService.getCallContext(user.id, user.role, conversationId);
      const online = await io.in(`user:${context.peerUserId}`).fetchSockets();
      if (!online.length) throw new AppError("Người nhận hiện không trực tuyến. Vui lòng nhắn tin.", 409);
      if (!socket.connected) return;
      // Kiểm tra bận sau các bước bất đồng bộ để hai cuộc gọi đồng thời không cùng được tạo.
      if (findUserCall(user.id)) throw new AppError("Bạn đang trong một cuộc gọi khác.", 409);
      if (findUserCall(context.peerUserId)) throw new AppError("Người nhận đang trong cuộc gọi khác.", 409);

      const call: ActiveCall = {
        id: randomUUID(),
        conversationId: context.conversationId,
        orderCode: context.orderCode,
        caller: context.caller,
        callerSocketId: socket.id,
        calleeUserId: context.peerUserId,
        calleeSocketId: null,
        signals: 0,
        ringTimer: setTimeout(() => {
          const current = calls.get(call.id);
          if (current) finishCall(io, current, "missed");
        }, RING_TIMEOUT_MS),
      };
      calls.set(call.id, call);
      callback?.({ success: true, data: { callId: call.id, iceServers: getIceServers() } });
      io.to(`user:${call.calleeUserId}`).emit("call:incoming", incomingPayload(call));
    } catch (error) {
      callback?.({ success: false, message: errorMessage(error) });
    }
  });

  handle("call:accept", async (payload) => {
    const { callId } = callIdSchema.parse(payload);
    const pendingCall = requireCall(callId);
    if (pendingCall.calleeUserId !== user.id) throw new AppError("Bạn không thuộc cuộc gọi này.", 403);
    await chatService.getCallContext(user.id, user.role, pendingCall.conversationId);
    const call = requireCall(callId);
    if (call.calleeSocketId) throw new AppError("Cuộc gọi đã được trả lời trên thiết bị khác.", 409);
    if (!socket.connected) return;
    call.calleeSocketId = socket.id;
    clearTimeout(call.ringTimer);
    io.to(`user:${user.id}`).except(socket.id)
      .emit("call:ended", { callId, reason: "answered_elsewhere" });
    io.to(call.callerSocketId).emit("call:accepted", { callId });
    return { callId };
  });

  handle("call:signal", (payload) => {
    const { callId, description, candidate } = callSignalSchema.parse(payload);
    const call = requireCall(callId);
    const peerSocketId = socket.id === call.callerSocketId
      ? call.calleeSocketId
      : socket.id === call.calleeSocketId ? call.callerSocketId : null;
    if (!peerSocketId) throw new AppError("Bạn không thuộc cuộc gọi này.", 403);
    if (++call.signals > MAX_SIGNALS_PER_CALL) {
      finishCall(io, call, "ended");
      return;
    }
    io.to(peerSocketId).emit("call:signal", { callId, description, candidate });
  });

  handle("call:end", (payload) => {
    const { callId } = callIdSchema.parse(payload);
    const call = calls.get(callId);
    if (!call) return;
    if (socket.id === call.callerSocketId) {
      finishCall(io, call, call.calleeSocketId ? "ended" : "cancelled");
    } else if (socket.id === call.calleeSocketId) {
      finishCall(io, call, "ended");
    } else if (call.calleeUserId === user.id && !call.calleeSocketId) {
      finishCall(io, call, "rejected");
    } else {
      throw new AppError("Bạn không thuộc cuộc gọi này.", 403);
    }
  });

  socket.on("disconnect", () => {
    for (const call of [...calls.values()]) {
      if (call.callerSocketId === socket.id || call.calleeSocketId === socket.id) {
        finishCall(io, call, "disconnected");
      }
    }
  });
};
