import React, { useEffect } from "react";
import { FileText, X } from "lucide-react";
import { inr } from "../../utils/format";
import { humanize } from "../../utils/assets";

export const money = (v: number, compact = false) => <span className="tabular-nums">{inr(v, compact)}</span>;

export function Badge({ children, tone = "slate" }: { children: React.ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function statusTone(s: string) {
  if (["VERIFIED", "COMMITTED", "COMPLETED", "ACKNOWLEDGED", "PURCHASED", "ACCEPTED", "OPEN", "ACTIVE"].includes(s)) return "green";
  if (["PENDING", "PENDING_COMMIT", "SUBMITTED", "REQUESTED_TO_CITI", "OFFERED", "FUNDS_HELD", "FUNDS_HOLD_PENDING", "RESERVED", "LEDGER_TRANSFER_PENDING", "SETTLING"].includes(s)) return "amber";
  if (["DISPUTED", "FAILED", "REJECTED", "LEDGER_TRANSFER_FAILED", "FUNDS_HOLD_FAILED", "EXPIRED", "DECLINED", "CANCELLED", "PLEDGED"].includes(s)) return "red";
  if (["INFO", "SETTLED"].includes(s)) return "blue";
  return "slate";
}

const STATUS_LABELS: Record<string, string> = {
  REQUESTED_TO_CITI: "Requested to Citi",
  NONE: "Not requested",
  FREE: "Unencumbered",
  PENDING_COMMIT: "Pending commit",
  DRAFT: "Draft",
};

/** Status badge — colour from the state, readable sentence-case label. */
export function Status({ value, label }: { value: string; label?: string }) {
  return (
    <Badge tone={statusTone(value)}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" aria-hidden />
      {label ?? STATUS_LABELS[value] ?? humanize(value)}
    </Badge>
  );
}

type ButtonProps = {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: "default" | "primary" | "teal" | "danger" | "ghost" | string;
  size?: "md" | "sm";
  block?: boolean;
  disabled?: boolean;
  title?: string;
  type?: "button" | "submit";
  className?: string;
  "aria-label"?: string;
};
export function Button({ children, onClick, kind = "default", size = "md", block = false, disabled = false, title, type = "button", className = "", ...rest }: ButtonProps) {
  const kindClass = kind === "primary" ? "btn-primary" : kind === "teal" ? "btn-teal" : kind === "danger" ? "btn-danger" : kind === "ghost" ? "btn-ghost" : "";
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      aria-label={rest["aria-label"]}
      className={`btn ${kindClass} ${size === "sm" ? "btn-sm" : ""} ${block ? "w-full" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

/** Consistent page heading: title + one-line description on the left, actions on the right. */
export function PageHeader({ title, sub, eyebrow, actions }: { title: React.ReactNode; sub?: React.ReactNode; eyebrow?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="page-header">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <div className="section-title">{title}</div>
        {sub && <div className="text-xs muted mt-0.5">{sub}</div>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ title, sub, action, compact = false }: { title: string; sub: string; action?: React.ReactNode; compact?: boolean }) {
  return (
    <div className={`${compact ? "py-6" : "py-12"} px-4 text-center`}>
      <div className={`mx-auto mb-3 ${compact ? "w-8 h-8" : "w-10 h-10"} rounded-full bg-slate-100 flex items-center justify-center text-slate-500`}>
        <FileText size={compact ? 15 : 18} />
      </div>
      <div className="font-semibold text-sm text-navy">{title}</div>
      <p className={`text-xs muted mt-1 ${action ? "mb-4" : ""}`}>{sub}</p>
      {action}
    </div>
  );
}

export function Skeleton() {
  return <div className="space-y-3">{[1, 2, 3].map((x) => <div key={x} className="skeleton h-14 rounded-lg" />)}</div>;
}

export function Metric({ label, value, delta, icon: Icon }: { label: string; value: string; delta?: string; icon: any }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-medium muted">{label}</div>
          <div className="metric mt-2 truncate">{value}</div>
          {delta && <div className="text-[11px] text-teal-700 mt-1">{delta}</div>}
        </div>
        <div className="w-9 h-9 shrink-0 rounded-lg bg-navy-50 text-navy flex items-center justify-center">
          <Icon size={17} />
        </div>
      </div>
    </Card>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 bg-navy/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center px-5 pt-5 pb-3 border-b border-slate-100">
          <div className="font-bold text-navy">{title}</div>
          <button className="btn btn-ghost btn-sm !px-2" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
