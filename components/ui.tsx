"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Copy, Loader2, X } from "lucide-react";
import { cn, TONE_CLASSES, type Tone } from "@/lib/ui";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin", className)} aria-hidden="true" />;
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-mist-500" role="status" aria-live="polite">
      <Spinner className="h-6 w-6 text-lavender-500" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string | null; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="break-words">{message}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="mt-2 text-xs font-semibold underline underline-offset-2">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

export function Notice({
  tone = "green",
  children,
  title,
}: {
  tone?: "green" | "lavender" | "amber";
  children: ReactNode;
  title?: string;
}) {
  const classes =
    tone === "green"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : tone === "amber"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : "border-lavender-200 bg-lavender-50 text-plum-700";
  return (
    <div role="status" className={cn("flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm", classes)}>
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        <div className="break-words">{children}</div>
      </div>
    </div>
  );
}

export function Badge({ tone = "lavender", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("badge", TONE_CLASSES[tone], className)}>{children}</span>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("card p-5 sm:p-6", className)}>{children}</section>;
}

export function PageHeading({
  eyebrow,
  title,
  description,
  back,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 sm:mb-8">
      {back && (
        <Link href={back.href} className="mb-4 inline-flex items-center gap-1.5 text-sm text-mist-500 transition hover:text-plum-700">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-lavender-600">{eyebrow}</p>}
          <h1 className="font-display text-2xl leading-tight text-plum-700 sm:text-3xl">{title}</h1>
          {description && <div className="mt-2 max-w-2xl text-sm leading-relaxed text-mist-600">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl2 border border-dashed border-lavender-200 bg-warmwhite/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 text-lavender-500">{icon}</div>}
      <h3 className="font-display text-lg text-plum-700">{title}</h3>
      {children && <div className="mt-2 max-w-md text-sm leading-relaxed text-mist-600">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
  optional,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
  optional?: boolean;
}) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {label}
        {optional && <span className="ml-1 font-normal text-mist-400">(optional)</span>}
      </label>
      {children}
      {error ? <p className="mt-1.5 text-xs text-rose-700">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function CopyButton({ value, label = "Copy link", className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.setAttribute("readonly", "");
        ta.style.position = "absolute";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" onClick={copy} className={cn("btn-secondary btn-sm", className)}>
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {copied ? "Copied" : label}
    </button>
  );
}

/** Accessible confirm dialog. Renders nothing when closed. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", onKey);
    const first = panelRef.current?.querySelector<HTMLElement>("button:not([disabled]), [href], input, textarea");
    first?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-plum-800/35 p-4 backdrop-blur-sm sm:items-center" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel(); }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="fade-up w-full max-w-md rounded-xl2 border border-lavender-100 bg-warmwhite p-5 shadow-letter sm:p-6"
      >
        <div className="mb-2 flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-display text-xl text-plum-700">
            {title}
          </h2>
          <button type="button" onClick={onCancel} disabled={busy} className="rounded-full p-2 text-mist-500 transition hover:bg-lavender-100 hover:text-plum-700" aria-label="Close">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {children && <div className="mb-5 text-sm leading-relaxed text-mist-600">{children}</div>}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={cn(tone === "danger" ? "btn-danger" : "btn-primary")}
            onClick={() => void onConfirm()}
            disabled={busy}
          >
            {busy && <Spinner />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Shared shell for inner pages that require an authenticated participant session. */
export function SignedOut({ message }: { message?: string }) {
  return (
    <EmptyState title="Please sign in to continue" icon={<AlertCircle className="h-6 w-6" />}>
      <p>{message || "This page belongs to a private event. Sign in with the email you registered with."}</p>
      <div className="mt-4">
        <Link href="/login" className="btn-primary">
          Sign in
        </Link>
      </div>
    </EmptyState>
  );
}
