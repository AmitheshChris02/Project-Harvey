import { execSync, type ChildProcess } from 'node:child_process';

export default async function globalTeardown() {
  const child = (globalThis as { __EMULATOR__?: ChildProcess }).__EMULATOR__;
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    try { execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' }); } catch { /* already stopped */ }
  } else {
    child.kill('SIGTERM');
  }
}
