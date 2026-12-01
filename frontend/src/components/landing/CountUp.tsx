import React, { useEffect, useRef } from "react";
import { animate, useInView } from "framer-motion";

const fmt = (n: number) => Math.round(n).toLocaleString("en-IN");

/** Counts up once when scrolled into view; writes to the DOM directly to avoid re-renders per frame. */
export const CountUp: React.FC<{ to: number; prefix?: string; suffix?: string; duration?: number }> = ({
  to,
  prefix = "",
  suffix = "",
  duration = 1.6,
}) => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, to, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = `${prefix}${fmt(v)}${suffix}`;
      },
    });
    return () => controls.stop();
  }, [inView, to, prefix, suffix, duration]);

  return (
    <span ref={ref}>
      {prefix}
      {fmt(0)}
      {suffix}
    </span>
  );
};
