import { useEffect, useRef } from 'react';

/** Calls a query repeatedly and cleans up reliably when the component unmounts. */
export function usePolling({ queryFn, intervalMs, enabled = true, stopWhen }: { queryFn: () => void | Promise<void>; intervalMs: number; enabled?: boolean; stopWhen?: () => boolean }) {
  const current = useRef(queryFn); current.current = queryFn;
  useEffect(() => { if (!enabled) return; let active = true; const run = async () => { await current.current(); if (active && !stopWhen?.()) id = window.setTimeout(run, intervalMs); }; let id = window.setTimeout(run, 0); return () => { active = false; window.clearTimeout(id); }; }, [enabled, intervalMs, stopWhen]);
}
