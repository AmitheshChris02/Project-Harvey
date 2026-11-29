import React from "react";

type Tone = "green" | "amber" | "red" | "blue" | "slate" | "teal";

interface BadgeProps {
  tone: Tone;
  children: React.ReactNode;
  "aria-label"?: string;
}

const toneClasses: Record<Tone, string> = {
  green: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red:   "bg-red-50 text-red-700",
  blue:  "bg-blue-50 text-blue-700",
  slate: "bg-slate-100 text-slate-600",
  teal:  "bg-teal-50 text-teal-700",
};

export const Badge: React.FC<BadgeProps> = ({
  tone,
  children,
  "aria-label": ariaLabel,
}) => {
  const label =
    ariaLabel ??
    (typeof children === "string" ? children : undefined);

  return (
    <span
      aria-label={label}
      className={[
        "inline-flex items-center rounded-full px-2.5 py-0.5",
        "text-[10px] font-bold tracking-wide uppercase whitespace-nowrap",
        toneClasses[tone],
      ].join(" ")}
    >
      {children}
    </span>
  );
};

export default Badge;
