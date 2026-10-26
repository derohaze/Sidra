import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type * as React from "react";

import { cn } from "@/lib/utils";
import { formatDateTime, formatRelative, humanizeLabel, initialsOf } from "@/lib/format";

import type { NavPath } from "./nav";
import type { Tone } from "./tone";
import { toneStyles } from "./tone";

/* ------------------------------------------------------------------ */
/* Identity                                                            */
/* ------------------------------------------------------------------ */

const avatarSizes = {
  xs: "h-7 w-7 text-[12px]",
  sm: "h-8 w-8 text-[13px]",
  md: "h-10 w-10 text-[14px]",
  lg: "h-12 w-12 text-sm",
  xl: "h-16 w-16 text-lg",
} as const;

export function Avatar({
  name,
  tone = "brand",
  size = "md",
  square = false,
  className,
}: {
  name: string;
  tone?: Tone;
  size?: keyof typeof avatarSizes;
  square?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-grid shrink-0 place-items-center font-semibold tracking-tight ring-1 ring-inset ring-current/10",
        square ? "rounded-lg" : "rounded-full",
        avatarSizes[size],
        toneStyles[tone].soft,
        className,
      )}
      aria-hidden="true"
    >
      {initialsOf(name)}
    </span>
  );
}

export function Identity({
  name,
  meta,
  tone = "brand",
  size = "sm",
  square = false,
  className,
}: {
  name: string;
  meta?: ReactNode;
  tone?: Tone;
  size?: keyof typeof avatarSizes;
  square?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <Avatar name={name} tone={tone} size={size} square={square} />
      <span className="min-w-0">
        <span className="block truncate text-[16px] font-medium leading-tight text-foreground">
          {name}
        </span>
        {meta ? (
          <span className="mt-0.5 block truncate text-[14px] leading-tight text-muted-foreground">
            {meta}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Pills                                                               */
/* ------------------------------------------------------------------ */

export type PillTone = Tone | "neutral";

const pillTones: Record<PillTone, string> = {
  brand: "bg-brand-soft text-brand ring-brand/10",
  ember: "bg-ember-soft text-ember ring-ember/15",
  mint: "bg-mint-soft text-mint ring-mint/15",
  rose: "bg-rose-soft text-rose ring-rose/15",
  sky: "bg-sky-soft text-sky ring-sky/15",
  violet: "bg-violet-soft text-violet ring-violet/15",
  neutral: "bg-muted text-muted-foreground ring-border",
};

const dotTones: Record<PillTone, string> = {
  brand: "bg-brand",
  ember: "bg-ember",
  mint: "bg-mint",
  rose: "bg-rose",
  sky: "bg-sky",
  violet: "bg-violet",
  neutral: "bg-muted-foreground/60",
};

export function Pill({
  tone = "neutral",
  dot = false,
  children,
  className,
}: {
  tone?: PillTone;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[13.5px] font-medium leading-5 ring-1 ring-inset",
        pillTones[tone],
        className,
      )}
    >
      {dot ? <span className={cn("h-1.5 w-1.5 rounded-full", dotTones[tone])} /> : null}
      {children}
    </span>
  );
}

const severityTone: Record<string, PillTone> = {
  critical: "rose",
  high: "ember",
  medium: "sky",
  low: "mint",
};

export function SeverityPill({ severity }: { severity: string }) {
  return (
    <Pill tone={severityTone[severity] ?? "neutral"} dot>
      {humanizeLabel(severity)}
    </Pill>
  );
}

const statusTone: Record<string, PillTone> = {
  active: "mint",
  approved: "mint",
  completed: "mint",
  healthy: "mint",
  operational: "mint",
  ok: "mint",
  resolved: "mint",
  actioned: "mint",
  lifted: "mint",
  verified: "mint",
  enabled: "mint",
  on: "mint",
  yes: "mint",
  true: "mint",
  pending: "ember",
  review: "sky",
  under_review: "sky",
  in_review: "sky",
  queued: "sky",
  running: "sky",
  flagged: "ember",
  degraded: "ember",
  appealed: "violet",
  open: "sky",
  dismissed: "neutral",
  no_violation: "neutral",
  duplicate: "neutral",
  expired: "neutral",
  exhausted: "neutral",
  cancelled: "neutral",
  canceled: "neutral",
  closed: "neutral",
  off: "neutral",
  no: "neutral",
  false: "neutral",
  suspended: "rose",
  failed: "rose",
  revoked: "rose",
  reversed: "rose",
  rejected: "rose",
  banned: "rose",
  maintenance: "ember",
  unavailable: "rose",
  deleted: "rose",
};

const statusLabel: Record<string, string> = {
  under_review: "Under review",
  in_review: "In review",
  no_violation: "No violation",
  actioned: "Actioned",
  pending: "Pending",
  review: "Under review",
  resolved: "Resolved",
  dismissed: "Dismissed",
  active: "Active",
  flagged: "Flagged",
  suspended: "Suspended",
  bot: "Bot",
  system: "System",
  expired: "Expired",
  appealed: "Appealed",
  running: "Running",
  queued: "Queued",
  failed: "Failed",
  completed: "Completed",
  approved: "Approved",
  rejected: "Rejected",
  revoked: "Revoked",
  exhausted: "Exhausted",
  healthy: "Healthy",
  degraded: "Degraded",
  maintenance: "Maintenance",
  operational: "Operational",
  ok: "Healthy",
  open: "Open",
  closed: "Closed",
  lifted: "Lifted",
  reversed: "Reversed",
  duplicate: "Duplicate",
  cancelled: "Cancelled",
  canceled: "Cancelled",
  unavailable: "Unavailable",
  enabled: "Enabled",
  disabled: "Disabled",
  yes: "Yes",
  no: "No",
  true: "Yes",
  false: "No",
  user: "User",
  guild: "Guild",
  message: "Message",
  channel: "Channel",
  webhook: "Webhook",
  application: "Application",
};

export function StatusPill({ status, dot = true }: { status: string; dot?: boolean }) {
  const key = status.toLowerCase();
  return (
    <Pill tone={statusTone[key] ?? "neutral"} dot={dot}>
      {statusLabel[key] ?? humanizeLabel(status)}
    </Pill>
  );
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Panel({
  title,
  subtitle,
  icon: Icon,
  tone = "brand",
  action,
  children,
  className,
  bodyClassName,
  padded = true,
  footer,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  tone?: Tone;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  padded?: boolean;
  footer?: ReactNode;
}) {
  return (
    <section
      className={cn(
        "min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card shadow-card",
        className,
      )}
    >
      {title || action ? (
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-3">
            {Icon ? (
              <span
                className={cn(
                  "grid h-7 w-7 shrink-0 place-items-center rounded-md",
                  toneStyles[tone].soft,
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-semibold leading-tight tracking-tight text-foreground">
                {title}
              </h2>
              {subtitle ? (
                <p className="mt-0.5 line-clamp-1 text-[13.5px] leading-tight text-muted-foreground">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>
          {action ? <div className="flex shrink-0 items-center gap-1.5">{action}</div> : null}
        </header>
      ) : null}
      <div className={cn(padded && "p-4", bodyClassName)}>{children}</div>
      {footer ? (
        <div className="border-t border-border/70 bg-muted/20 px-4 py-2.5">{footer}</div>
      ) : null}
    </section>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  backTo,
  backLabel,
  meta,
  className,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  backTo?: NavPath | string;
  backLabel?: string;
  meta?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        {backTo ? (
          <Link
            to={backTo as NavPath}
            className="mb-2 inline-flex items-center gap-1.5 text-[14px] font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3 w-3" />
            {backLabel ?? "Back"}
          </Link>
        ) : null}
        {eyebrow ? (
          <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-brand">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-[25px] font-semibold leading-8 tracking-tight text-foreground">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 max-w-3xl text-[15px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
        {meta ? <div className="mt-2 flex flex-wrap items-center gap-1.5">{meta}</div> : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">{actions}</div>
      ) : null}
    </div>
  );
}

export function SectionTitle({
  title,
  action,
  className,
}: {
  title: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <h2 className="text-[13.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
        {title}
      </h2>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Stats                                                               */
/* ------------------------------------------------------------------ */

function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = 100 / (values.length - 1);
  const points = values
    .map(
      (value, index) =>
        `${(index * step).toFixed(2)},${(26 - ((value - min) / span) * 22).toFixed(2)}`,
    )
    .join(" ");
  const area = `0,28 ${points} 100,28`;

  return (
    <svg
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      className={cn("h-7 w-full", className)}
      aria-hidden="true"
    >
      <polygon points={area} fill="currentColor" opacity="0.1" />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function StatCard({
  label,
  value,
  delta,
  hint,
  icon: Icon,
  series,
  tone = "brand",
  className,
}: {
  label: string;
  value: ReactNode;
  delta?: string;
  hint?: ReactNode;
  icon?: LucideIcon;
  series?: number[];
  tone?: Tone;
  className?: string;
}) {
  const negative = delta?.startsWith("-");
  return (
    <div
      className={cn(
        "group relative min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card p-4 shadow-card",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[14px] font-medium text-muted-foreground">{label}</p>
        {Icon ? (
          <span className={cn("rounded-md p-1.5", toneStyles[tone].soft)}>
            <Icon className="h-4 w-4" />
          </span>
        ) : null}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="text-[26px] font-semibold leading-none tracking-tight tabular-nums text-foreground">
          {value}
        </span>
        {delta ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[13.5px] font-medium",
              negative ? "text-rose" : "text-mint",
            )}
          >
            <ArrowUpRight className={cn("h-2.5 w-2.5", negative && "rotate-90")} />
            {delta}
          </span>
        ) : null}
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        {hint ? <p className="line-clamp-1 text-[13.5px] text-muted-foreground">{hint}</p> : <span />}
        {series ? (
          <div className={cn("w-20 shrink-0", toneStyles[tone].text)}>
            <Sparkline values={series} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

export function SearchField({
  value,
  onChange,
  placeholder = "Search…",
  className,
  shortcut,
  onSubmit,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  shortcut?: string;
  onSubmit?: () => void;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onSubmit) onSubmit();
        }}
        placeholder={placeholder}
        className="h-9 w-full rounded-lg border border-input bg-card pl-9 pr-16 text-[15px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-brand/50 focus:ring-2 focus:ring-brand/15"
      />
      {shortcut ? (
        <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border bg-muted px-1 py-0.5 font-mono text-[12.5px] text-muted-foreground">
          {shortcut}
        </kbd>
      ) : null}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
  scrollable = false,
  ariaLabel,
}: {
  options: { value: T; label: string; count?: number; icon?: LucideIcon }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  scrollable?: boolean;
  ariaLabel?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false });
  const updateScrollEdges = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const next = {
      left: element.scrollLeft > 2,
      right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2,
    };
    setScrollEdges((current) =>
      current.left === next.left && current.right === next.right ? current : next,
    );
  }, []);

  useEffect(() => {
    if (!scrollable) return;
    const element = scrollRef.current;
    if (!element) return;
    updateScrollEdges();
    const observer = new ResizeObserver(updateScrollEdges);
    observer.observe(element);
    Array.from(element.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [options.length, scrollable, updateScrollEdges]);

  const scrollSections = (direction: -1 | 1) => {
    scrollRef.current?.scrollBy({
      left: direction * Math.max(200, scrollRef.current.clientWidth * 0.7),
      behavior: "smooth",
    });
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    if (!element || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    element.scrollLeft += event.deltaY;
  };

  const content = (
    <div
      ref={scrollable ? scrollRef : undefined}
      role="group"
      aria-label={ariaLabel}
      onScroll={scrollable ? updateScrollEdges : undefined}
      onWheel={scrollable ? handleWheel : undefined}
      className={cn(
        scrollable
          ? cn(
              "no-scrollbar flex w-full min-w-0 max-w-full flex-nowrap items-center gap-0.5 overflow-x-auto overscroll-x-contain rounded-lg border border-border/70 bg-muted/50 p-0.5",
              scrollEdges.left && "pl-7",
            )
          : "inline-flex flex-wrap items-center gap-0.5 rounded-lg border border-border/70 bg-muted/50 p-0.5",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[14px] font-medium transition-colors",
              scrollable && "shrink-0 whitespace-nowrap",
              active
                ? "bg-card text-foreground shadow-card"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
            {option.label}
            {typeof option.count === "number" ? (
              <span
                className={cn(
                  "rounded px-1 font-mono text-[12.5px] leading-4 tabular-nums",
                  active ? "bg-muted text-foreground" : "bg-foreground/5 text-muted-foreground",
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (!scrollable) return content;

  return (
    <div className="relative min-w-0">
      {content}
      {scrollEdges.left ? (
        <button
          type="button"
          aria-label="Scroll sections left"
          onClick={() => scrollSections(-1)}
          className="absolute left-0.5 top-1/2 z-10 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md border border-border/70 bg-card/95 text-muted-foreground shadow-card backdrop-blur-sm transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
      ) : null}
      {scrollEdges.right ? (
        <button
          type="button"
          aria-label="Scroll sections right"
          onClick={() => scrollSections(1)}
          className="absolute right-0.5 top-1/2 z-10 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md border border-border/70 bg-card/95 text-muted-foreground shadow-card backdrop-blur-sm transition-colors hover:text-foreground"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export function ProgressBar({
  value,
  tone = "brand",
  className,
}: {
  value: number;
  tone?: Tone | "neutral";
  className?: string;
}) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div
        className={cn("h-full rounded-full transition-all", tone === "neutral" ? "bg-muted-foreground/40" : toneStyles[tone].bar)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-6 py-12 text-center",
        className,
      )}
    >
      <span className="grid h-10 w-10 place-items-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <p className="mt-3 text-[16px] font-medium text-foreground">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-[14px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Status blocks                                                       */
/* ------------------------------------------------------------------ */

const alertStyles = {
  info: {
    wrapper: "border-sky/25 bg-sky-soft/50 text-sky",
    icon: Info,
  },
  success: {
    wrapper: "border-mint/25 bg-mint-soft/50 text-mint",
    icon: CheckCircle2,
  },
  warning: {
    wrapper: "border-ember/25 bg-ember-soft/50 text-ember",
    icon: AlertTriangle,
  },
  danger: {
    wrapper: "border-rose/25 bg-rose-soft/50 text-rose",
    icon: AlertCircle,
  },
} as const;

export function InlineAlert({
  tone = "danger",
  title,
  children,
  action,
  className,
}: {
  tone?: keyof typeof alertStyles;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { wrapper, icon: Icon } = alertStyles[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3.5 py-2.5 text-[14.5px] leading-relaxed",
        wrapper,
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "text-foreground/75")}>{children}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="divide-y divide-border/60" aria-hidden="true">
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-4 px-3 py-2.5">
          <Skeleton className="h-3 w-4/5 max-w-[180px]" />
          {Array.from({ length: columns - 1 }, (_, columnIndex) => (
            <Skeleton key={columnIndex} className="h-3 flex-1" />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Simple table                                                        */
/* ------------------------------------------------------------------ */

export function SimpleTable({
  columns,
  rows,
  empty,
  className,
}: {
  columns: ReactNode[];
  rows: ReactNode[][];
  empty?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 overflow-x-auto", className)}>
      <table className="w-full min-w-[480px] text-left">
        <thead>
          <tr className="border-b border-border/70">
            {columns.map((column, index) => (
              <th key={index} className={thClass}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {rows.length ? (
            rows.map((cells, rowIndex) => (
              <tr key={rowIndex} className="transition-colors hover:bg-muted/30">
                {cells.map((cell, cellIndex) => (
                  <td key={cellIndex} className={cn(tdClass, "text-[15px]")}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={columns.length} className="px-4 py-8 text-center text-[14.5px] text-muted-foreground">
                {empty ?? "No records found."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Detail rows / time                                                  */
/* ------------------------------------------------------------------ */

export function DetailRow({
  icon: Icon,
  label,
  children,
  mono = false,
}: {
  icon?: LucideIcon;
  label: string;
  children: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <span className="flex min-w-0 items-center gap-1.5 text-[14px] text-muted-foreground">
        {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
        {label}
      </span>
      <span
        className={cn(
          "min-w-0 text-right text-[14.5px] font-medium text-foreground [overflow-wrap:anywhere]",
          mono && "font-mono tabular-nums",
        )}
      >
        {children}
      </span>
    </div>
  );
}

export function RelativeTime({ value, className }: { value: unknown; className?: string }) {
  const relative = formatRelative(value);
  const absolute = formatDateTime(value);
  if (!relative) return <span className="text-muted-foreground">—</span>;
  return (
    <time
      dateTime={typeof value === "string" ? value : undefined}
      title={absolute}
      className={cn("whitespace-nowrap text-[14px] text-muted-foreground", className)}
    >
      {relative}
    </time>
  );
}

export const thClass =
  "h-9 whitespace-nowrap px-3.5 text-left text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground";
export const tdClass = "px-3.5 py-3 align-middle text-[15px] text-foreground";
