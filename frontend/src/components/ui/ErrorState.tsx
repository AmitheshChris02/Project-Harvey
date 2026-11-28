import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

interface ErrorStateProps {
  /** Human-readable error message */
  message: string;
  /** If provided, renders a Retry button that calls this function */
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({ message, onRetry }) => {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-14 gap-4">
      <div className="flex items-center justify-center w-14 h-14 rounded-full bg-red-50">
        <AlertCircle size={28} className="text-red-500" />
      </div>

      <div className="flex flex-col items-center gap-1 max-w-xs">
        <h3 className="text-sm font-semibold text-[#102c4c]">
          Something went wrong
        </h3>
        <p className="text-xs text-gray-500 leading-relaxed">{message}</p>
      </div>

      {onRetry && (
        <button
          onClick={onRetry}
          aria-label="Retry"
          className="btn btn-primary flex items-center gap-1.5 mt-1 text-xs"
        >
          <RefreshCw size={13} />
          Retry
        </button>
      )}
    </div>
  );
};

export default ErrorState;
