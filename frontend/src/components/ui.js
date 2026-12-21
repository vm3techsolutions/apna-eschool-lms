"use client";
// Shared UI primitives (Tailwind + Lucide). Brand: orange primary, black text, grey secondary.
import { useEffect } from "react";
import { useDispatch } from "react-redux";
import { X, Loader2, Inbox, ShieldAlert } from "lucide-react";
import { pushToast } from "@/store";
import { errorMessage } from "@/lib/api";

export const cx = (...c) => c.filter(Boolean).join(" ");

export function useToast() {
  const dispatch = useDispatch();
  return {
    success: (message) => dispatch(pushToast({ type: "success", message })),
    error: (e) => dispatch(pushToast({ type: "error", message: typeof e === "string" ? e : errorMessage(e) })),
  };
}

const BTN = {
  primary: "bg-[var(--school)] hover:brightness-95 text-white shadow-sm",
  brand: "bg-brand hover:bg-brand-hover text-white shadow-sm",
  secondary: "bg-white border border-gray-300 hover:bg-gray-50 text-gray-800",
  subtle: "bg-brand-light text-brand-ink hover:bg-[#FFE6CC]",
  danger: "bg-white border border-red-200 text-red-700 hover:bg-red-50",
  ghost: "text-gray-700 hover:bg-gray-100",
};
export function Button({ variant = "primary", size = "md", loading, className, children, ...p }) {
  const sz = size === "sm" ? "px-3 py-1.5 text-sm" : size === "lg" ? "px-6 py-3 text-base" : "px-4 py-2.5 text-sm";
  return (
    <button
      {...p}
      disabled={p.disabled || loading}
      className={cx("inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-[background-color,box-shadow,transform,filter] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none min-h-[40px]", BTN[variant], sz, className)}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className, children, ...p }) {
  return <div {...p} className={cx("bg-white border border-gray-200 rounded-xl p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]", className)}>{children}</div>;
}

const BADGE = {
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  inactive: "bg-gray-100 text-gray-600 border-gray-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  brand: "bg-brand-light text-brand-ink border-brand-border",
  info: "bg-sky-50 text-sky-700 border-sky-200",
};
const STATUS_TONE = { ACTIVE: "active", PUBLISHED: "active", PAID: "active", APPROVED: "active", Paid: "active", active: "active", READY: "active", PENDING: "pending", INVITED: "pending", IN_REVIEW: "pending", DRAFT: "inactive", CREATED: "pending", PENDING_APPROVAL: "pending", available_to_buy: "brand", SUSPENDED: "danger", FAILED: "danger", REJECTED: "danger", DEACTIVATED: "danger", expired: "danger", locked: "inactive", INACTIVE: "inactive", UNPUBLISHED: "inactive", ARCHIVED: "inactive", NEW: "brand", "Not purchased": "inactive", REVOKED: "danger" };
export function Badge({ tone, children, ...p }) {
  return <span {...p} className={cx("inline-flex items-center border px-2.5 py-0.5 rounded-full text-xs font-medium whitespace-nowrap", BADGE[tone || "inactive"])}>{children}</span>;
}
export function StatusBadge({ status, ...p }) {
  return <Badge tone={STATUS_TONE[status] || "inactive"} {...p}>{String(status).replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Badge>;
}

export function Field({ label, hint, error, children, className }) {
  return (
    <label className={cx("block", className)}>
      {label && <span className="block text-sm font-medium text-gray-800 mb-1.5">{label}</span>}
      {children}
      {hint && !error && <span className="block text-xs text-grey mt-1">{hint}</span>}
      {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
    </label>
  );
}
const INPUT = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm placeholder:text-gray-400 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 transition-[border-color,box-shadow]";
export function Input(p) { return <input {...p} className={cx(INPUT, p.className)} />; }
export function Textarea(p) { return <textarea rows={4} {...p} className={cx(INPUT, p.className)} />; }
export function Select({ options = [], placeholder, ...p }) {
  return (
    <select {...p} className={cx(INPUT, "pr-8", p.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (typeof o === "string" ? <option key={o} value={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}
export function Toggle({ checked, onChange, label, ...p }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer select-none">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} {...p}
        className={cx("relative w-10 h-6 rounded-full transition-colors", checked ? "bg-brand" : "bg-gray-300")}>
        <span className={cx("absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform", checked && "translate-x-4")} />
      </button>
      <span className="text-sm text-gray-800">{label}</span>
    </label>
  );
}

export function Modal({ open, onClose, title, children, footer, wide, testid = "modal" }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]" onClick={onClose}>
      <div data-testid={testid} onClick={(e) => e.stopPropagation()} className={cx("animate-fade-up bg-white rounded-xl shadow-xl w-full max-h-[90vh] flex flex-col", wide ? "max-w-4xl" : "max-w-lg")}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h3 className="font-semibold text-lg">{title}</h3>
          <button aria-label="Close" data-testid={`${testid}-close`} onClick={onClose} className="p-1 rounded hover:bg-gray-100"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-gray-100 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function Table({ columns, rows, empty = "Nothing here yet", testid = "table", rowKey = "id", onRowClick }) {
  return (
    <div className="w-full overflow-x-auto bg-white border border-gray-200 rounded-xl" data-testid={testid}>
      <table className="w-full text-sm">
        <thead>
          <tr>{columns.map((c) => <th key={c.key} className="bg-gray-50/80 text-xs font-semibold text-gray-500 uppercase tracking-wider py-3 px-4 text-left border-b border-gray-200 whitespace-nowrap">{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={columns.length} className="py-10 text-center text-grey"><Inbox className="w-6 h-6 mx-auto mb-2 text-gray-300" />{empty}</td></tr>}
          {rows.map((r, i) => (
            <tr key={r[rowKey] ?? i} data-testid={`${testid}-row`} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx("border-b border-gray-100 last:border-0 hover:bg-gray-50/60 transition-colors", onRowClick && "cursor-pointer")}>
              {columns.map((c) => <td key={c.key} className="py-3 px-4 text-gray-800 align-middle">{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatCard({ label, value, icon: Icon, hint, testid }) {
  return (
    <div data-testid={testid} className="bg-white border border-gray-200 rounded-xl p-4 flex items-start justify-between">
      <div>
        <p className="text-xs font-medium text-grey uppercase tracking-wide">{label}</p>
        <p className="font-heading text-2xl font-bold mt-1.5" data-testid={testid ? `${testid}-value` : undefined}>{value}</p>
        {hint && <p className="text-xs text-grey mt-1">{hint}</p>}
      </div>
      {Icon && <div className="w-9 h-9 rounded-lg bg-brand-light flex items-center justify-center"><Icon className="w-4 h-4 text-brand" /></div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-6">
      <div>
        <h1 className="text-2xl md:text-[28px] font-bold" data-testid="page-title">{title}</h1>
        {subtitle && <p className="text-sm text-grey mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Progress({ value = 0, className }) {
  return (
    <div className={cx("h-1.5 rounded-full bg-gray-100 overflow-hidden", className)}>
      <div className="h-full rounded-full bg-[var(--school)] transition-[width] duration-500" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Loading({ label = "Loading…" }) {
  return <div className="flex items-center gap-2 text-sm text-grey py-10 justify-center" data-testid="loading"><Loader2 className="w-4 h-4 animate-spin" />{label}</div>;
}
export function Empty({ title, text, action }) {
  return (
    <div className="text-center py-12 border border-dashed border-gray-200 rounded-xl" data-testid="empty-state">
      <Inbox className="w-8 h-8 mx-auto text-gray-300" />
      <p className="font-medium mt-2">{title}</p>
      {text && <p className="text-sm text-grey mt-1">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function ErrorBox({ error }) {
  if (!error) return null;
  const denied = error.status === 403;
  return (
    <div className={cx("flex items-start gap-2 rounded-lg border px-4 py-3 text-sm", denied ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-red-50 border-red-200 text-red-700")} data-testid={denied ? "permission-denied" : "error-state"}>
      <ShieldAlert className="w-4 h-4 mt-0.5" />
      <span>{denied ? "You don't have permission to view this. " : "Couldn't load data. "}{error.data?.detail || ""}</span>
    </div>
  );
}

export function Tabs({ tabs, value, onChange, testid = "tabs" }) {
  return (
    <div className="flex gap-1 border-b border-gray-200 mb-5 overflow-x-auto" data-testid={testid}>
      {tabs.map((t) => (
        <button key={t.value} data-testid={`${testid}-${t.value}`} onClick={() => onChange(t.value)}
          className={cx("px-4 py-2.5 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition-colors", value === t.value ? "border-brand text-brand-ink" : "border-transparent text-gray-600 hover:text-black")}>
          {t.label}{t.count !== undefined && <span className="ml-1.5 text-xs bg-gray-100 rounded-full px-1.5">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// Shows whether an invitation/activation email was delivered (server reports emailSent / emailError).
export function EmailNotice({ data, days }) {
  if (!data) return null;
  return data.emailSent
    ? <p className="text-sm text-emerald-700" data-testid="invite-email-sent">An activation email was sent. You can also share this link (valid {days}):</p>
    : <p className="text-sm text-amber-700" data-testid="invite-email-not-sent">The email could not be sent{data.emailError ? ` (${data.emailError})` : ""}. Share this activation link yourself (valid {days}):</p>;
}
