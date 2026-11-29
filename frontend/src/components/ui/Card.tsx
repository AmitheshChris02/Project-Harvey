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

/**
 * A sheet of paper: hairline edge, square corners, no elevation.
 * Elevation is not part of the identity — rules and ink are.
 */
export const Card: React.FC<CardProps> = ({
  padding = "md",
  className = "",
  children,
}) => {
  return (
    <div
      className={[
        "bg-white border border-rule rounded-[2px]",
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
