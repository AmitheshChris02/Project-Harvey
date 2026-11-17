import { useEffect, useRef } from 'react';

/**
 * Closes a popover (dropdown, menu) when the user clicks outside it, presses Escape,
 * or moves the pointer away from it for a moment. Attach the returned ref to the
 * element that wraps both the trigger button and the popover.
 */
export function useDismiss<T extends HTMLElement = HTMLDivElement>(open: boolean, close: () => void, leaveDelayMs = 350) {
  const ref = useRef<T>(null);
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onDown = (e: PointerEvent) => {
      if (el && !el.contains(e.target as Node)) closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    const onLeave = () => { timer = setTimeout(() => closeRef.current(), leaveDelayMs); };
    const onEnter = () => timer && clearTimeout(timer);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    el?.addEventListener('mouseleave', onLeave);
    el?.addEventListener('mouseenter', onEnter);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
      el?.removeEventListener('mouseleave', onLeave);
      el?.removeEventListener('mouseenter', onEnter);
    };
  }, [open, leaveDelayMs]);

  return ref;
}
