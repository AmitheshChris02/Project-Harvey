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

/** A soft white surface with a hairline edge and gentle depth (see .ui-card). */
export const Card: React.FC<CardProps> = ({
  padding = "md",
  className = "",
  children,
}) => {
  return (
    <div
      className={[
        "ui-card",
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
