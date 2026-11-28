import React from "react";

interface CardProps {
  padding?: "sm" | "md" | "lg";
  className?: string;
  children: React.ReactNode;
}

const paddingClasses: Record<NonNullable<CardProps["padding"]>, string> = {
  sm: "p-4",
  md: "p-5",
  lg: "p-6",
};

export const Card: React.FC<CardProps> = ({
  padding = "md",
  className = "",
  children,
}) => {
  return (
    <div
      className={[
        "bg-white border border-slate-200 rounded-xl shadow-soft",
        paddingClasses[padding],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
};

export default Card;
