import { fork } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { once } from 'node:events';
import type { FullConfig } from '@playwright/test';

export default async function setup(config: FullConfig) {
  process.env.HANDIGO_E2E_PASSWORD = randomBytes(20).toString('hex');
  process.env.HANDIGO_E2E_OTP = String(randomInt(100000, 1000000));
  // Trên Windows, dừng cả cây tiến trình có thể ngắt MongoDB trước khi dọn thư mục tạm.
  const server = fork(new URL('./server.mjs', import.meta.url), [], {
    env: { ...process.env, HANDIGO_E2E_URL: config.projects[0].use.baseURL },
    execArgv: [],
    stdio: ['ignore', process.env.E2E_VERBOSE ? 'inherit' : 'ignore', 'inherit', 'ipc'],
  });
  const exited = once(server, 'exit');
  const stop = async () => {
    if (server.connected) server.disconnect();
    const [code] = await exited;
    if (code !== 0) throw new Error('Máy chủ Playwright đã dừng bất thường.');
  };
  const ready = await Promise.race([
    once(server, 'message').then(([message]) => message === 'ready'),
    exited.then(() => false),
  ]);
  if (!ready) {
    await stop();
    throw new Error('Không khởi động được môi trường Playwright.');
  }
  return stop;
}
