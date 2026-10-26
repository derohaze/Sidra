import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import {
  formatDateTime,
  formatDisplayValue as formatDisplay,
  humanizeLabel,
  isRecord,
} from "@/lib/format";

import { Pill, StatusPill } from "./primitives";

export type DisplayRecord = Record<string, unknown>;

export { humanizeLabel };

export function formatDisplayValue(value: unknown) {
  return formatDisplay(value);
}

const STATUS_KEYS = new Set([
  "status",
  "state",
  "kind",
  "resolution",
  "outcome",
  "subject_type",
  "report_type",
  "access",
  "notice_status",
  "end_outcome",
]);

function primitive(value: unknown): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground/70">Not set</span>;
  }
  if (typeof value === "boolean") {
    return (
      <Pill tone={value ? "mint" : "neutral"} dot>
        {value ? "Yes" : "No"}
      </Pill>
    );
  }
  if (typeof value === "number") {
    return <span className="tabular-nums">{value.toLocaleString()}</span>;
  }
  if (typeof value === "string") {
    const date = formatDateTime(value);
    if (date) {
      return (
        <time dateTime={value} className="whitespace-nowrap">
          {date}
        </time>
      );
    }
    return <span className="break-words">{formatDisplay(value)}</span>;
  }
  return <span className="break-words">{String(value)}</span>;
}

function DataValue({ field, value }: { field?: string; value: unknown }) {
  if (Array.isArray(value)) {
    if (value.every((entry) => !isRecord(entry) && !Array.isArray(entry))) {
      return value.length ? (
        <div className="flex flex-wrap gap-1">
          {value.map((entry, index) => (
            <Badge
              key={`${String(entry)}-${index}`}
              variant="secondary"
              className="max-w-full truncate rounded px-1.5 py-0 text-[13px] font-normal"
            >
              {formatDisplay(entry)}
            </Badge>
          ))}
        </div>
      ) : (
        <span className="text-muted-foreground/70">None</span>
      );
    }
    return value.length ? (
      <div className="space-y-1.5">
        {value.map((entry, index) => (
          <details
            key={index}
            className="rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5"
          >
            <summary className="cursor-pointer text-[14px] font-medium text-foreground">
              Entry {index + 1}
            </summary>
            <div className="mt-1.5">
              <DataValue value={entry} />
            </div>
          </details>
        ))}
      </div>
    ) : (
      <span className="text-muted-foreground/70">None</span>
    );
  }

  if (isRecord(value)) return <DataFields record={value} dense />;

  if (field && STATUS_KEYS.has(field.toLowerCase()) && typeof value === "string") {
    return <StatusPill status={value} />;
  }

  if (field?.toLowerCase().endsWith("_at") && typeof value === "string") {
    return primitive(value);
  }

  if (
    field &&
    typeof value === "string" &&
    (field === "payload" || field === "result" || field === "metadata") &&
    /^[\[{]/.test(value.trim())
  ) {
    try {
      return (
        <details className="rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5">
          <summary className="cursor-pointer text-[14px] font-medium text-foreground">
            {humanizeLabel(field)}
          </summary>
          <pre className="mt-1.5 max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[13.5px] leading-relaxed text-muted-foreground">
            {JSON.stringify(JSON.parse(value), null, 2)}
          </pre>
        </details>
      );
    } catch {
      // Fall back to plain text when the API returns non-JSON content.
    }
  }

  return primitive(value);
}

function DataFields({ record, dense = false }: { record: DisplayRecord; dense?: boolean }) {
  const fields = Object.entries(record);
  if (!fields.length) {
    return <span className="text-[14px] text-muted-foreground">No details available.</span>;
  }
  return (
    <dl
      className={
        dense
          ? "grid min-w-0 gap-x-5 gap-y-0 sm:grid-cols-2"
          : "grid min-w-0 gap-x-6 gap-y-0 sm:grid-cols-2 xl:grid-cols-3"
      }
    >
      {fields.map(([key, value]) => {
        const nested = isRecord(value) || (Array.isArray(value) && value.some(isRecord));
        const wide = nested || (typeof value === "string" && value.length > 120);
        return (
          <div
            key={key}
            className={`min-w-0 border-b border-border/50 py-2 ${
              wide ? "sm:col-span-2 xl:col-span-3" : ""
            }`}
          >
            <dt className="text-[12.5px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
              {humanizeLabel(key)}
            </dt>
            <dd className="mt-0.5 text-[14.5px] leading-relaxed text-foreground">
              <DataValue field={key} value={value} />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function StructuredData({
  value,
  title,
  className = "",
  plain = false,
}: {
  value: unknown;
  title?: string;
  className?: string;
  plain?: boolean;
}) {
  let content: ReactNode;
  if (Array.isArray(value)) content = <DataValue value={value} />;
  else if (isRecord(value)) content = <DataFields record={value} />;
  else content = <DataValue value={value} />;

  const body = (
    <>
      {title ? (
        <h2 className="mb-1.5 text-[15px] font-semibold tracking-tight text-foreground">{title}</h2>
      ) : null}
      {content}
    </>
  );

  if (plain) return <div className={`min-w-0 ${className}`}>{body}</div>;

  return (
    <section className={`min-w-0 rounded-xl border border-border/80 bg-card p-3 shadow-card ${className}`}>
      {body}
    </section>
  );
}
