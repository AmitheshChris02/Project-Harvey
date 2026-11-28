import type { ChildProcess } from 'child_process';

export default async function globalTeardown(): Promise<void> {
  const child = (globalThis as { __EMULATOR__?: ChildProcess }).__EMULATOR__;
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    const { execSync } = await import('child_process');
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // already stopped
    }
  } else {
    child.kill('SIGTERM');
  }
}
