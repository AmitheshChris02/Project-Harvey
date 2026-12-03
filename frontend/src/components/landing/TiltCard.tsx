import React, { useRef } from "react";

/**
 * Pointer-driven 3D tilt. Mutates the DOM directly on pointer move instead
 * of going through React state, so this stays smooth at 60fps without
 * triggering re-renders on every mouse pixel.
 */
export const TiltCard: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;

    if (frame.current) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      if (!ref.current) return;
      ref.current.style.transform = `perspective(900px) rotateX(${(-py * 7).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg) translateZ(0)`;
      // Read by children (e.g. a holographic sheen) to follow the cursor.
      ref.current.style.setProperty("--px", `${((px + 0.5) * 100).toFixed(1)}%`);
      ref.current.style.setProperty("--py", `${((py + 0.5) * 100).toFixed(1)}%`);
    });
  };

  const handleLeave = () => {
    if (frame.current) cancelAnimationFrame(frame.current);
    if (!ref.current) return;
    ref.current.style.transform = "perspective(900px) rotateX(0deg) rotateY(0deg)";
    ref.current.style.setProperty("--px", "50%");
    ref.current.style.setProperty("--py", "50%");
  };

  return (
    <div
      ref={ref}
      className={["tilt-card", className].filter(Boolean).join(" ")}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      {children}
    </div>
  );
};

export default TiltCard;
