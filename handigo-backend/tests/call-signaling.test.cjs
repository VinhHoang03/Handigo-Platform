const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ts = require('typescript');

class AppError extends Error {}

const setup = ({ online = true } = {}) => {
  const source = fs.readFileSync(path.join(__dirname, '../src/sockets/callSignaling.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const passthrough = { parse: value => value };
  const mocks = {
    crypto,
    '../services/chat.service': { getCallContext: async (userId) => ({
      conversationId: 'chat', orderCode: 'HD1', peerUserId: userId === 'customer' ? 'provider' : 'customer',
      caller: { id: userId, fullName: userId, avatar: null },
    }) },
    '../validations/call.validator': { callIdSchema: passthrough, callSignalSchema: passthrough },
    '../validations/chat.validator': { conversationIdParamSchema: passthrough },
    '../utils/appError': { AppError },
    '../utils/logger': { createLogger: () => ({ warn() {} }) },
  };
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => mocks[name], process: { env: {} }, setTimeout, clearTimeout });
  const emitted = [];
  const target = (rooms) => ({
    emit: (event, payload) => emitted.push({ rooms: [].concat(rooms), event, payload }),
    except: () => target(rooms),
  });
  const io = { to: target, in: () => ({ fetchSockets: async () => (online ? [{}] : []) }) };
  const connect = (id, userId) => {
    const handlers = {};
    const socket = { id, connected: true, emit() {}, on: (event, handler) => { (handlers[event] ??= []).push(handler); } };
    module.exports.registerCallHandlers(io, socket, { id: userId, role: userId === 'customer' ? 'CUSTOMER' : 'PROVIDER' });
    return {
      send: async (event, payload) => {
        let response;
        await handlers[event][0](payload, value => { response = value; });
        return response;
      },
      disconnect: () => handlers.disconnect.forEach(handler => handler()),
    };
  };
  return { connect, emitted };
};

test('Gọi, nhận, trao đổi tín hiệu và kết thúc đúng hai thiết bị tham gia', async () => {
  const { connect, emitted } = setup();
  const caller = connect('a', 'customer');
  const callee = connect('b', 'provider');
  const stranger = connect('c', 'stranger');
  const started = await caller.send('call:start', { conversationId: 'chat' });
  assert.equal(started.success, true);
  const { callId } = started.data;
  assert.equal(emitted.at(-1).event, 'call:incoming');
  assert.equal((await stranger.send('call:accept', { callId })).success, false);
  assert.equal((await callee.send('call:accept', { callId })).success, true);
  assert.equal((await stranger.send('call:signal', { callId, candidate: {} })).success, false);
  await caller.send('call:signal', { callId, description: { type: 'offer', sdp: 'x' } });
  assert.deepEqual(emitted.at(-1).rooms, ['b']);
  assert.equal((await stranger.send('call:end', { callId })).success, false);
  await callee.send('call:end', { callId });
  assert.equal(emitted.at(-1).payload.reason, 'ended');
  assert.deepEqual(emitted.at(-1).rooms, ['a', 'b']);
});

test('Không cho gọi chồng và ngắt kết nối thì kết thúc cuộc gọi', async () => {
  const { connect, emitted } = setup();
  const caller = connect('a', 'customer');
  assert.equal((await caller.send('call:start', { conversationId: 'chat' })).success, true);
  assert.equal((await caller.send('call:start', { conversationId: 'chat' })).success, false);
  caller.disconnect();
  assert.equal(emitted.at(-1).payload.reason, 'disconnected');
  assert.equal((await caller.send('call:start', { conversationId: 'chat' })).success, true);
  caller.disconnect();
});

test('Người nhận ngoại tuyến thì không tạo cuộc gọi', async () => {
  const { connect, emitted } = setup({ online: false });
  const response = await connect('a', 'customer').send('call:start', { conversationId: 'chat' });
  assert.equal(response.success, false);
  assert.equal(emitted.length, 0);
});
