import React from "react";

type Tone = "green" | "amber" | "red" | "blue" | "slate" | "teal";

interface BadgeProps {
  tone: Tone;
  children: React.ReactNode;
  "aria-label"?: string;
}

/**
 * A status stamp. Uppercase is deliberate: these read as impressions on a
 * document, not as labels above content. `teal` is the stamp-pad violet
 * reserved for verification and settlement events.
 */
const toneClasses: Record<Tone, string> = {
  green: "bg-passbook-pale text-passbook-deep border-[#C6D6CC]",
  amber: "bg-[#FAF3E2] text-[#7A5A12] border-[#E6D6AC]",
  red:   "bg-margin-pale text-[#8E2A23] border-[#E3BEBA]",
  blue:  "bg-[#EDF1F4] text-[#2C4A5E] border-[#C9D5DD]",
  slate: "bg-[#F1F2EC] text-[#5F675C] border-rule",
  teal:  "bg-stamp-pale text-[#46306B] border-[#D6C8E6]",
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
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5",
        "text-[9.5px] font-semibold tracking-[0.07em] uppercase whitespace-nowrap",
        "before:content-[''] before:w-1.5 before:h-1.5 before:rounded-full before:bg-current before:opacity-70",
        toneClasses[tone],
      ].join(" ")}
    >
      {children}
    </span>
  );
};

export default Badge;
