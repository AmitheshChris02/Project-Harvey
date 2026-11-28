import React from "react";

interface EmptyStateProps {
  /** Optional icon to display above the title */
  icon?: React.ReactNode;
  /** Short title — runtime warning if longer than 60 chars */
  title: string;
  /** Optional body text — runtime warning if longer than 120 chars */
  body?: string;
  /** Optional call-to-action element (button, link, etc.) */
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  body,
  action,
}) => {
  if (title.length > 60) {
    console.warn(
      `[EmptyState] 'title' exceeds 60 characters (${title.length}). Consider shortening it.`
    );
  }

  if (body !== undefined && body.length > 120) {
    console.warn(
      `[EmptyState] 'body' exceeds 120 characters (${body.length}). Consider shortening it.`
    );
  }

  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-14 gap-4">
      {icon && (
        <div className="flex items-center justify-center w-14 h-14 rounded-full bg-gray-100 text-gray-400">
          {icon}
        </div>
      )}

      <div className="flex flex-col items-center gap-1.5 max-w-xs">
        <h3 className="text-sm font-semibold text-[#102c4c] leading-snug">
          {title}
        </h3>

        {body && (
          <p className="text-xs text-gray-500 leading-relaxed">{body}</p>
        )}
      </div>

      {action && <div className="mt-1">{action}</div>}
    </div>
  );
};

export default EmptyState;
