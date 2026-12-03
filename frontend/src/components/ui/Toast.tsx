import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import ReactDOM from "react-dom";
import { CheckCircle, XCircle, AlertTriangle, Info, X } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────────────

type Tone = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: string;
  message: string;
  tone: Tone;
  durationMs: number;
}

interface ToastOptions {
  tone?: Tone;
  durationMs?: number;
}

interface ToastContextValue {
  show: (message: string, options?: ToastOptions) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

const TONE_STYLES: Record<Tone, { container: string; icon: React.ReactNode }> = {
  success: {
    container: "bg-white border border-emerald-200 text-emerald-800",
    icon: <CheckCircle size={15} className="text-emerald-500 shrink-0" />,
  },
  error: {
    container: "bg-white border border-red-200 text-red-800",
    icon: <XCircle size={15} className="text-red-500 shrink-0" />,
  },
  warning: {
    container: "bg-white border border-amber-200 text-amber-800",
    icon: <AlertTriangle size={15} className="text-amber-500 shrink-0" />,
  },
  info: {
    container: "bg-white border border-blue-200 text-blue-800",
    icon: <Info size={15} className="text-blue-500 shrink-0" />,
  },
};

function clampDuration(ms?: number): number {
  if (ms === undefined) return 3000;
  return Math.min(Math.max(ms, 3000), 5000);
}

// ─── Single Toast Item ────────────────────────────────────────────────────────

interface ToastItemViewProps {
  item: ToastItem;
  onDismiss: (id: string) => void;
}

const ToastItemView: React.FC<ToastItemViewProps> = ({ item, onDismiss }) => {
  const { container, icon } = TONE_STYLES[item.tone];

  useEffect(() => {
    const timer = setTimeout(() => onDismiss(item.id), item.durationMs);
    return () => clearTimeout(timer);
  }, [item.id, item.durationMs, onDismiss]);

  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-md text-sm font-medium min-w-[260px] max-w-xs ${container}`}
    >
      {icon}
      <span className="flex-1 leading-snug">{item.message}</span>
      <button
        onClick={() => onDismiss(item.id)}
        aria-label="Dismiss notification"
        className="ml-1 p-0.5 rounded opacity-50 hover:opacity-100 transition"
      >
        <X size={13} />
      </button>
    </div>
  );
};

// ─── Toast Renderer (portal) ──────────────────────────────────────────────────

interface ToastRendererProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const ToastRenderer: React.FC<ToastRendererProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return ReactDOM.createPortal(
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2.5 items-end"
    >
      {toasts.map((t) => (
        <ToastItemView key={t.id} item={t} onDismiss={onDismiss} />
      ))}
    </div>,
    document.body
  );
};

// ─── Context ──────────────────────────────────────────────────────────────────

const ToastContext = createContext<ToastContextValue | null>(null);

// ─── Provider ────────────────────────────────────────────────────────────────

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback((message: string, options?: ToastOptions) => {
    counterRef.current += 1;
    const id = `toast-${Date.now()}-${counterRef.current}`;
    const item: ToastItem = {
      id,
      message,
      tone: options?.tone ?? "info",
      durationMs: clampDuration(options?.durationMs),
    };
    setToasts((prev) => [...prev, item]);
  }, []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <ToastRenderer toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
};

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside <ToastProvider>");
  }
  return ctx;
}

export default ToastProvider;
