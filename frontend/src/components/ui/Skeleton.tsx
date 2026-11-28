import React from "react";

interface SkeletonProps {
  /** Number of placeholder lines to render (default 3) */
  lines?: number;
  /** Height of each line. Accepts Tailwind height strings (e.g. "h-4") or pixel numbers */
  height?: string | number;
  /** Additional CSS class names */
  className?: string;
}

function resolveHeightClass(height?: string | number): string {
  if (height === undefined) return "h-4";
  if (typeof height === "number") return `h-[${height}px]`;
  // If the caller passes a Tailwind class like "h-6", use it directly.
  // Otherwise treat it as an arbitrary CSS value.
  return height.startsWith("h-") ? height : `h-[${height}]`;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  lines = 3,
  height,
  className = "",
}) => {
  const heightClass = resolveHeightClass(height);

  return (
    <div
      role="status"
      aria-label="Loading…"
      aria-busy="true"
      className={`flex flex-col gap-3 ${className}`}
    >
      {Array.from({ length: lines }).map((_, i) => {
        // Vary the last line width to look more like real text wrapping
        const isLast = i === lines - 1 && lines > 1;
        const widthClass = isLast ? "w-3/4" : "w-full";

        return (
          <div
            key={i}
            className={`${heightClass} ${widthClass} rounded-md bg-gray-200 animate-pulse`}
          />
        );
      })}
      <span className="sr-only">Loading content…</span>
    </div>
  );
};

export default Skeleton;
