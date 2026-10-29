import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronRight,
  ListFilter,
  RefreshCw,
  Search,
  SearchX,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { ConfigurationEditor } from "@/components/console/ConfigurationEditor";
import { confirmAction } from "@/components/console/confirm";
import { CopyButton, Field, SelectInput, TextArea, ToggleGrid } from "@/components/console/controls";
import {
  Avatar,
  EmptyState,
  InlineAlert,
  PageHeader,
  Panel,
  Pill,
  ProgressBar,
  RelativeTime,
  StatusPill,
  TableSkeleton,
  type PillTone,
} from "@/components/console/primitives";
import { StructuredData, formatDisplayValue, humanizeLabel } from "@/components/console/StructuredData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatDateTime, formatRelative, isRecord } from "@/lib/format";
import { getAdminApiErrorMessage, useAdminApi, useAdminMutation } from "@/lib/use-admin-api";
import { cn } from "@/lib/utils";

export type AdminRecord = Record<string, unknown>;

export type AdminColumn = {
  key: string;
  label: string;
  format?: (record: AdminRecord) => ReactNode;
  className?: string;
  align?: "left" | "right" | "center";
  mono?: boolean;
};

function pickConfigKeys(value: unknown, allowedKeys?: string[], allowedKeysByPath?: Record<string, string[]>, path = ""): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => pickConfigKeys(entry, allowedKeys, allowedKeysByPath, path ? `${path}[]` : "[]"));
  }
  if (!isRecord(value)) return value;
  const keys = allowedKeysByPath?.[path] ?? (path === "" ? allowedKeys : undefined);
  if (!keys) return value;
  return Object.fromEntries(
    keys
      .filter((key) => key in value)
      .map((key) => [key, pickConfigKeys(value[key], allowedKeys, allowedKeysByPath, path ? `${path}.${key}` : key)]),
  );
}

export type AdminRowAction = {
  label: string;
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  endpoint: (record: AdminRecord) => string;
  body?: (record: AdminRecord) => unknown;
  auditReason?: string;
  confirm?: string;
};

export type AdminRowLink = {
  label: string;
  href: (record: AdminRecord) => string;
};

export type AdminActionField = {
  name: string;
  label: string;
  type?:
    | "text"
    | "number"
    | "password"
    | "textarea"
    | "checkboxes"
    | "toggles"
    | "switch"
    | "select";
  required?: boolean;
  placeholder?: string;
  options?: string[];
  optionLabels?: Record<string, string>;
  defaultValue?: string;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
  visibleWhen?: { field: string; value: string } | { all: Array<{ field: string; value: string }> };
};

type DetailContext = {
  reload: () => void;
};

function getValue(record: AdminRecord, key: string): unknown {
  if (!key.includes(".")) return record[key];
  let current: unknown = record;
  for (const part of key.split(".")) {
    if (!isRecord(current)) return undefined;
    current = current[part];
  }
  return current;
}

function recordIdentifier(record: AdminRecord, index: number) {
  return String(
    record.id ??
      record.key_id ??
      record.user_id ??
      record.guild_id ??
      record.report_id ??
      record.decision_id ??
      record.job_id ??
      record.archive_id ??
      record.application_id ??
      record.log_id ??
      index,
  );
}

function extractRows(data: unknown, key: string): AdminRecord[] {
  if (Array.isArray(data)) return data.filter(isRecord);
  if (!isRecord(data)) return [];
  const rows = data[key];
  if (Array.isArray(rows)) return rows.filter(isRecord);
  if (isRecord(rows)) {
    return Object.entries(rows).map(([id, value]) => (isRecord(value) ? { id, ...value } : { id, value }));
  }
  return [];
}

function extractRecord(data: unknown, recordKey?: string): AdminRecord | undefined {
  if (!isRecord(data)) return undefined;
  if (recordKey) {
    const value = data[recordKey];
    if (isRecord(value)) return value;
    if (Array.isArray(value) && isRecord(value[0])) return value[0];
  }
  const keys = Object.keys(data);
  if (keys.length === 1) {
    const only = data[keys[0] ?? ""];
    if (isRecord(only)) return only;
  }
  return data;
}

function nestedName(value: unknown) {
  if (!isRecord(value)) return undefined;
  const name = value.global_name ?? value.username ?? value.name ?? value.guild_name;
  return typeof name === "string" && name.trim() ? name : undefined;
}

const STATUS_FIELDS = new Set([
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

function SmartValue({ field, value }: { field: string; value: unknown }) {
  const lower = field.toLowerCase();

  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground/70">—</span>;
  }

  if (isRecord(value)) {
    const name = nestedName(value) ?? String(value.id ?? "");
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5">
        {name ? <span className="truncate font-medium">{name}</span> : null}
        {value.id && name !== String(value.id) ? (
          <span className="font-mono text-[13px] text-muted-foreground">{String(value.id)}</span>
        ) : null}
      </span>
    );
  }

  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-muted-foreground/70">None</span>;
    if (value.every((entry) => !isRecord(entry) && !Array.isArray(entry))) {
      return (
        <span className="flex flex-wrap gap-1">
          {value.slice(0, 3).map((entry, index) => (
            <Pill key={`${String(entry)}-${index}`} tone="neutral">
              {formatDisplayValue(entry)}
            </Pill>
          ))}
          {value.length > 3 ? <Pill tone="neutral">+{value.length - 3}</Pill> : null}
        </span>
      );
    }
    return <span className="text-muted-foreground">{value.length} entries</span>;
  }

  if (typeof value === "boolean") {
    return (
      <Pill tone={value ? "mint" : "neutral"} dot>
        {value ? "Yes" : "No"}
      </Pill>
    );
  }

  if (lower === "progress_percent" && typeof value === "number") {
    return (
      <span className="flex min-w-[100px] items-center gap-2">
        <ProgressBar value={value} className="w-16" tone={value >= 100 ? "mint" : "brand"} />
        <span className="w-8 text-right text-[13.5px] tabular-nums text-muted-foreground">
          {Math.round(value)}%
        </span>
      </span>
    );
  }

  if (STATUS_FIELDS.has(lower)) return <StatusPill status={String(value)} />;

  if (lower.endsWith("_at") || lower === "created" || lower === "timestamp") {
    const relative = formatRelative(value);
    if (relative) {
      return (
        <time dateTime={typeof value === "string" ? value : undefined} title={formatDateTime(value)}>
          {relative}
        </time>
      );
    }
  }

  if (lower.endsWith("_id") || lower === "id") {
    return (
      <span className="font-mono text-[13.5px] tabular-nums text-muted-foreground">
        {String(value)}
      </span>
    );
  }

  if (typeof value === "number") return <span className="tabular-nums">{value.toLocaleString()}</span>;

  if (typeof value === "string") {
    if (value.length > 90) return <span className="line-clamp-2">{value}</span>;
    if (lower === "email") return <span className="break-all">{value}</span>;
    return <span>{formatDisplayValue(value)}</span>;
  }

  return <span>{String(value)}</span>;
}

/* ------------------------------------------------------------------ */
/* Page frame                                                          */
/* ------------------------------------------------------------------ */

export function AdminPageFrame({
  title,
  description,
  children,
  actions,
  eyebrow,
  meta,
  contentClassName,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
  meta?: ReactNode;
  contentClassName?: string;
}) {
  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <PageHeader
        title={title}
        description={description}
        actions={actions}
        eyebrow={eyebrow}
        meta={meta}
      />
      {contentClassName ? <div className={contentClassName}>{children}</div> : children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Data table page                                                     */
/* ------------------------------------------------------------------ */

const COMMON_FILTER_OPTIONS: Record<string, string[]> = {
	status: ["pending", "resolved"],
	report_type: ["message", "user", "guild"],
  subject_type: ["user", "guild"],
  target_type: ["user", "guild", "channel", "message", "application", "admin_api_key"],
  access: ["read", "write"],
  sort_order: ["desc", "asc"],
  review_queue: ["true", "false"],
  include_expired: ["false", "true"],
};

const FILTER_LABELS: Record<string, string> = {
  q: "Search",
  review_queue: "Review queue",
  subject_type: "Subject type",
  subject_id: "Subject ID",
  admin_user_id: "Admin user ID",
  target_type: "Target type",
  target_id: "Target ID",
  last_active_ip: "Last active IP",
};

function filterLabel(key: string) {
  return FILTER_LABELS[key] ?? humanizeLabel(key);
}

function FilterInput({
  filterKey,
  value,
  options,
  onChange,
}: {
  filterKey: string;
  value: string;
  options?: string[];
  onChange: (value: string) => void;
}) {
  if (options?.length) {
    return (
      <SelectInput
        aria-label={humanizeLabel(filterKey)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8"
      >
        <option value="">All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {humanizeLabel(option)}
          </option>
        ))}
      </SelectInput>
    );
  }
  return (
    <Input
      aria-label={humanizeLabel(filterKey)}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={humanizeLabel(filterKey)}
      className={filterKey === "q" ? "pl-7" : undefined}
    />
  );
}

export function AdminApiTablePage({
  title,
  description,
  endpoint,
  recordsKey,
  columns,
  searchParam,
  searchParams,
  detailPath,
  rowLink,
  rowActions = [],
  pagination,
  embedded = false,
  filterOptions,
  requiredFilters,
  emptyTitle = "No records found",
  emptyDescription = "Try changing your search or filters.",
  blockedTitle = "Choose a subject to continue",
  blockedDescription = "This endpoint only lists records for one account or community. Pick a subject type and enter its ID.",
  icon: Icon,
}: {
  title: string;
  description?: string;
  endpoint: string;
  recordsKey: string;
  columns?: AdminColumn[];
  searchParam?: string;
  searchParams?: string[];
  detailPath?: (record: AdminRecord) => string;
  rowLink?: AdminRowLink;
  rowActions?: AdminRowAction[];
  pagination?: {
    pageSize: number;
    totalKey?: string;
    offsetParam?: string;
    cursorKey?: string;
    nextCursorKey?: string;
    nextCursorParams?: Record<string, string>;
  };
  embedded?: boolean;
  filterOptions?: Record<string, string[]>;
  requiredFilters?: string[];
  emptyTitle?: string;
  emptyDescription?: string;
  blockedTitle?: string;
  blockedDescription?: string;
  icon?: LucideIcon;
}) {
  const filters = searchParams ?? (searchParam ? [searchParam] : []);
  const [searchDrafts, setSearchDrafts] = useState<Record<string, string>>({});
  const [search, setSearch] = useState<Record<string, string>>({});
  const missingRequired = requiredFilters?.filter((key) => !search[key]) ?? [];
  const blocked = missingRequired.length > 0;
  const [page, setPage] = useState(0);
  const [cursor, setCursor] = useState<{ before?: string; after?: string; api?: Record<string, string> }>({});
  const [cursorHistory, setCursorHistory] = useState<Array<{ before?: string; after?: string; api?: Record<string, string> }>>([]);
  const searchUrl = useMemo(() => {
    const url = new URL(endpoint, window.location.origin);
    for (const [key, value] of Object.entries(search)) {
      if (value) url.searchParams.set(key, value);
    }
    if (pagination) {
      url.searchParams.set("limit", String(pagination.pageSize));
      if (pagination.cursorKey) {
        if (cursor.before) url.searchParams.set("before", cursor.before);
        if (cursor.after) url.searchParams.set("after", cursor.after);
      } else if (cursor.api) {
        for (const [key, value] of Object.entries(cursor.api)) url.searchParams.set(key, value);
      } else {
        url.searchParams.set(pagination.offsetParam ?? "offset", String(page * pagination.pageSize));
      }
    }
    return `${url.pathname}${url.search}`;
  }, [cursor, endpoint, page, pagination, search]);
  const { data, error, loading, reload } = useAdminApi<unknown>(searchUrl, !blocked);
  const { pending, run } = useAdminMutation();
  const records = extractRows(data, recordsKey);
  const cursorKey = pagination?.cursorKey;
  const lastCursor = cursorKey ? String(records.at(-1)?.[cursorKey] ?? "") : "";
  const nextApiCursor = (() => {
    if (!pagination?.nextCursorParams || !isRecord(data)) return undefined;
    const cursorValue = data[pagination.nextCursorKey ?? "next_cursor"];
    if (!isRecord(cursorValue)) return undefined;
    return Object.fromEntries(
      Object.entries(pagination.nextCursorParams).flatMap(([field, parameter]) => {
        const value = cursorValue[field];
        return typeof value === "string" && value ? [[parameter, value]] : [];
      }),
    );
  })();
  const visibleColumns: AdminColumn[] =
    columns ?? Object.keys(records[0] ?? {}).slice(0, 5).map((key) => ({ key, label: humanizeLabel(key) }));
  const totalValue = isRecord(data) && pagination ? data[pagination.totalKey ?? "total"] : undefined;
  const total = typeof totalValue === "number" ? totalValue : records.length;
  const hasActions = Boolean(detailPath || rowLink || rowActions.length);
  const activeFilterCount = Object.values(search).filter(Boolean).length;
  const isFiltered = activeFilterCount > 0 || Boolean(searchDrafts.q);

  async function execute(action: AdminRowAction, record: AdminRecord) {
    if (action.confirm) {
      const confirmed = await confirmAction({
        title: action.label,
        description: action.confirm,
        confirmLabel: action.label,
        tone: action.method === "DELETE" ? "danger" : "default",
      });
      if (!confirmed) return;
    }
    try {
      await run(action.method, action.endpoint(record), action.body?.(record), action.auditReason);
      toast.success(`${action.label} completed`);
      reload();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    }
  }

  function resetFilters() {
    setSearchDrafts({});
    setSearch({});
    setPage(0);
    setCursor({});
    setCursorHistory([]);
  }

  const refreshButton = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={reload}
      disabled={loading}
      aria-label={`Refresh ${title}`}
    >
      <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
      Refresh
    </Button>
  );

  const toolbar = filters.length ? (
    <div className="border-b border-border/70 px-3 py-2">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(
            Object.fromEntries(
              filters.map((key) => [key, searchDrafts[key]?.trim() ?? ""]).filter(([, value]) => value),
            ),
          );
          setPage(0);
          setCursor({});
          setCursorHistory([]);
        }}
      >
        {filters.map((key) => (
          <label key={key} className="grid min-w-[150px] flex-1 gap-1">
            <span className="text-[12.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
              {filterLabel(key)}
            </span>
            <span className="relative block">
              {key === "q" ? (
                <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
              ) : null}
              <FilterInput
                filterKey={key}
                value={searchDrafts[key] ?? ""}
                options={filterOptions?.[key] ?? COMMON_FILTER_OPTIONS[key]}
                onChange={(value) =>
                  setSearchDrafts((current) => ({ ...current, [key]: value }))
                }
              />
            </span>
          </label>
        ))}
        <div className="flex items-center gap-1.5 pb-px">
          <Button type="submit" size="sm">
            Apply
          </Button>
          {activeFilterCount ? (
            <Button type="button" size="sm" variant="ghost" onClick={resetFilters}>
              Clear
            </Button>
          ) : null}
        </div>
      </form>
    </div>
  ) : null;

  const content = (
    <>
      {toolbar}
      {blocked ? (
        <EmptyState icon={ListFilter} title={blockedTitle} description={blockedDescription} />
      ) : null}
      {!blocked && error ? (
        <div className="p-3">
          <InlineAlert tone="danger" title="Could not load records">
            {error}
          </InlineAlert>
        </div>
      ) : null}
      {!blocked && loading && !data ? (
        <TableSkeleton rows={6} columns={Math.max(3, visibleColumns.length)} />
      ) : null}
      {!blocked && !loading && !error && records.length === 0 ? (
        <EmptyState icon={SearchX} title={emptyTitle} description={emptyDescription} />
      ) : null}
      {!blocked && records.length ? (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[640px] text-left">
              <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur">
                <tr className="border-b border-border/70">
                  {visibleColumns.map((column) => (
                    <th
                      key={column.key}
                      className={cn(
                        "h-9 whitespace-nowrap px-3.5 text-left text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground",
                        column.align === "right" && "text-right",
                        column.align === "center" && "text-center",
                        column.className,
                      )}
                    >
                      {column.label}
                    </th>
                  ))}
                  {hasActions ? (
                    <th className="h-9 w-28 px-3.5 text-right text-[12.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                      Open
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {records.map((record, index) => {
                  const id = recordIdentifier(record, index);
                  return (
                    <tr key={id} className="group transition-colors hover:bg-muted/25">
                      {visibleColumns.map((column) => (
                        <td
                          key={column.key}
                          className={cn(
                            "max-w-[380px] px-3.5 py-3 align-middle text-[15px] text-foreground",
                            column.align === "right" && "text-right tabular-nums",
                            column.align === "center" && "text-center",
                            column.className,
                          )}
                        >
                          <span className="block truncate" title={formatDisplayValue(getValue(record, column.key))}>
                            {column.format ? (
                              column.format(record)
                            ) : (
                              <SmartValue field={column.key} value={getValue(record, column.key)} />
                            )}
                          </span>
                        </td>
                      ))}
                      {hasActions ? (
                        <td className="px-3.5 py-2.5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {rowActions.map((action) => (
                              <Button
                                key={action.label}
                                size="xs"
                                variant="outline"
                                disabled={pending}
                                className={cn(
                                  action.method === "DELETE" &&
                                    "border-rose/25 text-rose hover:border-rose/40 hover:bg-rose-soft/50",
                                )}
                                onClick={() => void execute(action, record)}
                              >
                                {action.label}
                              </Button>
                            ))}
                            {rowLink ? (
                              <a
                                href={rowLink.href(record)}
                                className="inline-flex h-7 items-center gap-0.5 rounded-md px-2 text-[13.5px] font-medium text-brand hover:bg-brand-soft/50"
                              >
                                {rowLink.label}
                              </a>
                            ) : null}
                            {detailPath ? (
                              <Button asChild size="icon-sm" variant="ghost" aria-label="Open record">
                                <Link to={detailPath(record) as never}>
                                  <ChevronRight className="h-3.5 w-3.5" />
                                </Link>
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-border/60 md:hidden">
            {records.map((record, index) => {
              const id = recordIdentifier(record, index);
              return (
                <article key={id} className="space-y-3 p-4">
                  <dl className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2">
                    {visibleColumns.map((column) => (
                      <div key={column.key} className="min-w-0">
                        <dt className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {column.label}
                        </dt>
                        <dd className="mt-0.5 break-words text-[14.5px] text-foreground">
                          {column.format ? column.format(record) : <SmartValue field={column.key} value={getValue(record, column.key)} />}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {hasActions ? (
                    <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2">
                      {detailPath ? (
                        <Button asChild size="xs" variant="outline">
                          <Link to={detailPath(record) as never}>View details</Link>
                        </Button>
                      ) : null}
                      {rowLink ? (
                        <Button asChild size="xs" variant="outline">
                          <a href={rowLink.href(record)}>{rowLink.label}</a>
                        </Button>
                      ) : null}
                      {rowActions.map((action) => (
                        <Button
                          key={action.label}
                          size="xs"
                          variant="outline"
                          disabled={pending}
                          onClick={() => void execute(action, record)}
                        >
                          {action.label}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </>
      ) : null}

      {blocked ? null : (
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-2.5">
        <p className="text-[13.5px] text-muted-foreground">
          {typeof totalValue === "number" ? (
            <>
              <span className="font-medium text-foreground">{total.toLocaleString()}</span> records
            </>
          ) : (
            <>
              <span className="font-medium text-foreground">{records.length}</span>{" "}
              {records.length === 1 ? "record" : "records"} on this page
            </>
          )}
          {activeFilterCount ? <span className="ml-1.5 text-muted-foreground/80">filtered</span> : null}
        </p>
        {cursorKey || pagination?.nextCursorParams ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              disabled={cursorHistory.length === 0 || loading}
              onClick={() => {
                setCursor(cursorHistory[cursorHistory.length - 1] ?? {});
                setCursorHistory((history) => history.slice(0, -1));
              }}
            >
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              disabled={
                loading ||
                (cursorKey
                  ? records.length < (pagination?.pageSize ?? 25) || !lastCursor
                  : !nextApiCursor || Object.keys(nextApiCursor).length !== Object.keys(pagination?.nextCursorParams ?? {}).length)
              }
              onClick={() => {
                setCursorHistory((history) => [...history, cursor]);
                setCursor(cursorKey ? { before: lastCursor } : { api: nextApiCursor });
              }}
            >
              Next
            </Button>
          </div>
        ) : pagination && typeof totalValue === "number" ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              disabled={page === 0 || loading}
              onClick={() => setPage((current) => Math.max(0, current - 1))}
            >
              Previous
            </Button>
            <span className="px-1 font-mono text-[13.5px] text-muted-foreground">
              {page + 1} / {Math.max(1, Math.ceil(total / pagination.pageSize))}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8"
              disabled={loading || (page + 1) * pagination.pageSize >= total}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>
      )}
    </>
  );

  if (embedded) {
    return (
      <Panel
        title={title}
        subtitle={description}
        icon={Icon}
        action={refreshButton}
        padded={false}
        className="min-w-0"
      >
        {content}
      </Panel>
    );
  }

  return (
    <AdminPageFrame title={title} description={description} actions={refreshButton}>
      <section className="min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
        {content}
      </section>
    </AdminPageFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Record summary                                                      */
/* ------------------------------------------------------------------ */

function recordTitle(record: AdminRecord) {
  const candidates = [
    record.global_name,
    record.name,
    record.username,
    record.guild_name,
    record.subject_name,
    record.application_name,
    record.title,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  if (record.report_id) return `Report ${String(record.report_id)}`;
  if (record.decision_id) return `Decision ${String(record.decision_id)}`;
  if (record.archive_id) return `Archive ${String(record.archive_id)}`;
  if (record.job_id) return `Job ${String(record.job_id)}`;
  if (record.application_id) return `Application ${String(record.application_id)}`;
  return "Record";
}

function RecordSummary({ record }: { record: AdminRecord }) {
  const name = recordTitle(record);
  const id = String(
    record.id ??
      record.user_id ??
      record.guild_id ??
      record.report_id ??
      record.decision_id ??
      record.job_id ??
      record.archive_id ??
      record.application_id ??
      "",
  );
  const isUser = typeof record.username === "string" || typeof record.global_name === "string";
  const isGuild = typeof record.guild_name === "string" || typeof record.member_count === "number";
  const status = typeof record.status === "string" ? record.status : undefined;
  const created = record.created_at ?? record.reported_at ?? record.requested_at ?? record.decoded_at;
  const meta: ReactNode[] = [];
  if (status) meta.push(<StatusPill key="status" status={status} />);
  if (record.bot === true) meta.push(<Pill key="bot" tone="brand">Bot</Pill>);
  if (record.system === true) meta.push(<Pill key="system" tone="violet">System</Pill>);
  if (record.nsfw === true) meta.push(<Pill key="nsfw" tone="rose">NSFW</Pill>);
  if (record.email_verified === true) meta.push(<Pill key="email" tone="mint">Email verified</Pill>);
  if (typeof record.category === "string" && record.category) {
    meta.push(<Pill key="category" tone="sky">{humanizeLabel(record.category)}</Pill>);
  }
  if (typeof record.owner_username === "string" && record.owner_username) {
    meta.push(<Pill key="owner" tone="neutral">Owner {record.owner_username}</Pill>);
  }
  if (typeof record.member_count === "number") {
    meta.push(<Pill key="members" tone="neutral">{record.member_count.toLocaleString()} members</Pill>);
  }
  if (typeof record.job_id === "string" && record.status) {
    meta.push(<Pill key="job" tone="neutral">Job {record.job_id}</Pill>);
  }
  if (created) {
    meta.push(<RelativeTime key="created" value={created} />);
  }

  return (
    <section className="flex flex-wrap items-center gap-3.5 rounded-xl border border-border/80 bg-card p-4 shadow-card">
      <Avatar
        name={name}
        size="md"
        square={!isUser}
        tone={isGuild ? "sky" : isUser ? "brand" : "violet"}
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="max-w-full truncate text-[18px] font-semibold tracking-tight text-foreground">
            {name}
          </h2>
          {meta}
        </div>
        {id ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13.5px] text-muted-foreground">{id}</span>
            <CopyButton value={id} label="Copy ID" />
          </div>
        ) : null}
        {typeof record.email === "string" && record.email ? (
          <p className="mt-0.5 break-all text-[13.5px] text-muted-foreground">{record.email}</p>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Detail page                                                         */
/* ------------------------------------------------------------------ */

export function AdminApiDetailPage({
  title,
  description,
  endpoint,
  recordKey,
  children,
  hideDetails = false,
  render,
  actions,
  detailsTitle = "Record details",
}: {
  title: string;
  description?: string;
  endpoint: string;
  recordKey?: string;
  children?: ReactNode;
  hideDetails?: boolean;
  render?: (record: AdminRecord, context: DetailContext) => ReactNode;
  actions?: ReactNode;
  detailsTitle?: string;
}) {
  const { data, error, loading, reload } = useAdminApi<unknown>(endpoint);
  const record = extractRecord(data, recordKey);

  return (
    <AdminPageFrame
      title={title}
      description={description}
      actions={
        <>
          {actions}
          <Button type="button" size="sm" variant="outline" onClick={reload} disabled={loading}>
            <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
            Refresh
          </Button>
        </>
      }
    >
      {error ? (
        <InlineAlert tone="danger" title="Could not load this record">
          {error}
        </InlineAlert>
      ) : null}
      {loading && !data ? (
        <div className="space-y-2 rounded-xl border border-border/80 bg-card p-3.5">
          <div className="h-9 w-9 animate-pulse rounded-full bg-muted" />
          <div className="h-3 w-40 animate-pulse rounded bg-muted" />
          <div className="h-2.5 w-64 animate-pulse rounded bg-muted" />
        </div>
      ) : null}
      {record ? (
        <>
          <RecordSummary record={record} />
          {!hideDetails ? (
            <Panel title={detailsTitle} padded>
              <StructuredData value={record} plain />
            </Panel>
          ) : null}
          {render?.(record, { reload })}
          {children}
        </>
      ) : null}
      {!loading && !error && !record ? (
        <EmptyState
          icon={SearchX}
          title="Record not found"
          description="The admin API returned no data for this record."
        />
      ) : null}
    </AdminPageFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Action form                                                         */
/* ------------------------------------------------------------------ */

function initialFormValues(fields: AdminActionField[]) {
  return Object.fromEntries(
    fields.flatMap((field) => (field.defaultValue === undefined ? [] : [[field.name, field.defaultValue]])),
  );
}

function isFieldVisible(field: AdminActionField, values: Record<string, string>) {
  if (!field.visibleWhen) return true;
  if ("all" in field.visibleWhen) {
    return field.visibleWhen.all.every(({ field: key, value }) => values[key] === value);
  }
  return values[field.visibleWhen.field] === field.visibleWhen.value;
}

const TOGGLE_FIELD_TYPES = new Set(["checkboxes", "toggles"]);

export function AdminActionForm({
  title,
  description,
  endpoint,
  method = "POST",
  fields,
  submitLabel,
  buildBody,
  successMessage,
  auditReasonField = "audit_reason",
  confirm,
  icon: Icon,
  tone = "brand",
  submitTone = "default",
  onSuccess,
}: {
  title: string;
  description?: string;
  endpoint: string | ((values: Record<string, string>) => string);
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  fields: AdminActionField[];
  submitLabel: string;
  buildBody?: (values: Record<string, string>) => unknown;
  successMessage?: string;
  auditReasonField?: string;
  confirm?: string;
  icon?: LucideIcon;
  tone?: "brand" | "ember" | "rose" | "mint" | "sky" | "violet";
  submitTone?: "default" | "danger";
  onSuccess?: () => void;
}) {
  const [initial] = useState<Record<string, string>>(() => initialFormValues(fields));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [result, setResult] = useState<unknown>();
  const { pending, run } = useAdminMutation();

  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const visibleFields = fields.filter((field) => isFieldVisible(field, values));
    const missingToggle = visibleFields.find(
      (field) =>
        TOGGLE_FIELD_TYPES.has(field.type ?? "") &&
        field.required &&
        !(values[field.name] ?? "").split(",").filter(Boolean).length,
    );
    if (missingToggle) {
      toast.error(`Select at least one option for ${missingToggle.label}.`);
      return;
    }
    const missingValue = visibleFields.find(
      (field) =>
        field.required &&
        !TOGGLE_FIELD_TYPES.has(field.type ?? "") &&
        field.type !== "switch" &&
        !(values[field.name] ?? "").trim(),
    );
    if (missingValue) {
      toast.error(`${missingValue.label} is required.`);
      return;
    }
    if (confirm) {
      const confirmed = await confirmAction({
        title,
        description: confirm,
        confirmLabel: submitLabel,
        tone: method === "DELETE" || submitTone === "danger" ? "danger" : "default",
      });
      if (!confirmed) return;
    }
    const path = typeof endpoint === "function" ? endpoint(values) : endpoint;
    const { [auditReasonField]: auditReason, ...bodyValues } = values;
    try {
      const response = await run(
        method,
        path,
        buildBody ? buildBody(bodyValues) : bodyValues,
        auditReason,
      );
      setResult(response);
      toast.success(successMessage ?? `${title} completed`);
      setValues(initial);
      onSuccess?.();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    }
  }

  return (
    <Panel
      title={title}
      subtitle={description}
      icon={Icon}
      tone={tone}
      padded={false}
      className="min-w-0"
    >
      <form className="grid min-w-0 gap-3.5 p-4 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
        {fields.filter((field) => isFieldVisible(field, values)).map((field) => {
          if (TOGGLE_FIELD_TYPES.has(field.type ?? "")) {
            const selected = (values[field.name] ?? "").split(",").filter(Boolean);
            return (
              <fieldset key={`${field.name}-${field.label}`} className="min-w-0 sm:col-span-2">
                <legend className="mb-1 flex w-full items-center justify-between gap-2">
                  <span
                    className={cn(
                      "text-[13.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground",
                      field.required && "field-required",
                    )}
                  >
                    {field.label}
                  </span>
                  <span className="text-[13px] text-muted-foreground">{selected.length} on</span>
                </legend>
                <ToggleGrid
                  options={field.options ?? []}
                  optionLabels={field.optionLabels}
                  values={selected}
                  columns={field.options && field.options.length > 12 ? 3 : 2}
                  maxHeight="15rem"
                  onChange={(next) =>
                    setValues((current) => ({ ...current, [field.name]: next.join(",") }))
                  }
                />
              </fieldset>
            );
          }

          if (field.type === "switch") {
            const hasValue = values[field.name] !== undefined;
            return (
              <div
                key={`${field.name}-${field.label}`}
                className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border/70 bg-card px-3 py-2 sm:col-span-2"
              >
                <div className="min-w-0">
                  <p className="text-[14.5px] font-medium text-foreground">{field.label}</p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {!hasValue ? "No change" : values[field.name] === "true" ? "Enabled" : "Disabled"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {hasValue && field.defaultValue === undefined && !field.required ? (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        setValues((current) => {
                          const next = { ...current };
                          delete next[field.name];
                          return next;
                        })
                      }
                    >
                      Clear
                    </Button>
                  ) : null}
                  <Switch
                    checked={values[field.name] === "true"}
                    onCheckedChange={(checked) =>
                      setValues((current) => ({ ...current, [field.name]: String(checked) }))
                    }
                    aria-label={field.label}
                  />
                </div>
              </div>
            );
          }

          if (field.type === "select") {
            return (
              <label key={`${field.name}-${field.label}`} className="grid min-w-0 gap-1">
                <span
                  className={cn(
                    "text-[13.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground",
                    field.required && "field-required",
                  )}
                >
                  {field.label}
                </span>
                <SelectInput
                  aria-label={field.label}
                  required={field.required}
                  value={values[field.name] ?? ""}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                >
                  <option value="" disabled>
                    {field.placeholder ?? "Select an option"}
                  </option>
                  {(field.options ?? []).map((option) => (
                    <option key={option} value={option}>
                      {field.optionLabels?.[option] ?? humanizeLabel(option)}
                    </option>
                  ))}
                </SelectInput>
              </label>
            );
          }

          if (field.type === "textarea") {
            return (
              <label key={`${field.name}-${field.label}`} className="grid min-w-0 gap-1 sm:col-span-2">
                <span
                  className={cn(
                    "text-[13.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground",
                    field.required && "field-required",
                  )}
                >
                  {field.label}
                </span>
                <TextArea
                  required={field.required}
                  value={values[field.name] ?? ""}
                  placeholder={field.placeholder}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                />
              </label>
            );
          }

          return (
            <label key={`${field.name}-${field.label}`} className="grid min-w-0 gap-1">
              <span className="flex items-center justify-between gap-2 text-[13.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                <span className={cn(field.required && "field-required")}>{field.label}</span>
                {field.hint ? (
                  <span className="truncate text-[12.5px] font-normal normal-case tracking-normal text-muted-foreground/80">
                    {field.hint}
                  </span>
                ) : null}
              </span>
              <Input
                required={field.required}
                type={
                  field.type === "number"
                    ? "number"
                    : field.type === "password"
                      ? "password"
                      : "text"
                }
                min={field.min}
                max={field.max}
                step={field.step}
                value={values[field.name] ?? ""}
                placeholder={field.placeholder}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [field.name]: event.target.value }))
                }
              />
            </label>
          );
        })}

        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <Button
            type="submit"
            variant={submitTone === "danger" ? "destructive" : "default"}
            disabled={pending}
          >
            {pending ? "Sending…" : submitLabel}
          </Button>
          {dirty ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setValues(initial);
                setResult(undefined);
              }}
              disabled={pending}
            >
              Reset
            </Button>
          ) : null}
          {!values[auditReasonField]?.trim() && fields.some((field) => field.name === auditReasonField) ? (
            <span className="text-[13px] text-muted-foreground">
              An audit reason is sent with this action when provided.
            </span>
          ) : null}
        </div>
      </form>
      {result !== undefined ? (
        <div className="border-t border-border/70 p-4">
          <StructuredData value={result} title="Response" />
        </div>
      ) : null}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* JSON configuration page                                             */
/* ------------------------------------------------------------------ */

export function AdminJsonConfigPage({
  title,
  description,
  endpoint,
  recordKey,
  method,
  bodyKey,
  allowedKeys,
  allowedKeysByPath,
  resettableKeysByPath,
  embedded = false,
}: {
  title: string;
  description: string;
  endpoint: string;
  recordKey?: string;
  method: "PATCH" | "PUT";
  bodyKey?: string;
  allowedKeys?: string[];
  allowedKeysByPath?: Record<string, string[]>;
  resettableKeysByPath?: Record<string, string[]>;
  embedded?: boolean;
}) {
  const { data, error, loading, reload } = useAdminApi<unknown>(endpoint);
  const [draft, setDraft] = useState<unknown>();
  const { pending, run } = useAdminMutation();

  const savedDraft = useMemo(() => {
    if (!data) return undefined;
    const config = isRecord(data) && recordKey && recordKey in data ? data[recordKey] : data;
    return pickConfigKeys(config, allowedKeys, allowedKeysByPath);
  }, [allowedKeys, allowedKeysByPath, data, recordKey]);

  useEffect(() => {
    if (savedDraft !== undefined) setDraft(savedDraft);
  }, [savedDraft]);

  const hasChanges = JSON.stringify(draft) !== JSON.stringify(savedDraft);

  async function save() {
    if (!hasChanges) {
      toast.info("No changes to save.");
      return;
    }
    try {
      const editable = pickConfigKeys(draft, allowedKeys, allowedKeysByPath);
      const body = bodyKey ? { [bodyKey]: editable } : editable;
      await run(method, endpoint, body);
      toast.success(`${title} saved`);
      reload();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    }
  }

  const content = (
    <>
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      <Panel
        title={title}
        subtitle={description}
        action={
          <>
            <Button type="button" size="sm" variant="outline" onClick={reload} disabled={loading}>
              Reload
            </Button>
            <Button onClick={() => void save()} disabled={pending || loading || !data || draft === undefined || !hasChanges}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </>
        }
        padded
      >
        {loading && !data ? <TableSkeleton rows={6} columns={2} /> : null}
        {draft !== undefined ? (
          <ConfigurationEditor
            value={draft}
            onChange={setDraft}
            allowedKeys={allowedKeys}
            allowedKeysByPath={allowedKeysByPath}
            resettableKeysByPath={resettableKeysByPath}
          />
        ) : null}
      </Panel>
    </>
  );

  if (embedded) return <div className="min-w-0 space-y-3">{content}</div>;
  return (
    <AdminPageFrame title={title} description={description}>
      {content}
    </AdminPageFrame>
  );
}

/* ------------------------------------------------------------------ */
/* Billing helpers                                                     */
/* ------------------------------------------------------------------ */

const BILLING_UPDATE_KEYS = [
  "enabled",
  "stripe_secret_key",
  "stripe_webhook_secret",
  "automatic_tax",
  "tax_id_collection",
  "terms_consent_required",
  "default_currency",
  "prices",
  "country_currencies",
  "legacy_prices",
];
const BILLING_PRICE_KEYS = ["monthly", "yearly", "gift_1_month", "gift_1_year"];
const PREMIUM_BRANDING_KEYS = ["premium_product_name", "premium_info_url"];

function pickKeys(record: AdminRecord, keys: string[]) {
  return Object.fromEntries(keys.filter((key) => key in record).map((key) => [key, record[key]]));
}

function billingUpdateDraft(config: unknown) {
  if (!isRecord(config)) return {};
  const billing = isRecord(config.billing) ? config.billing : {};
  const prices = isRecord(billing.prices)
    ? Object.fromEntries(
        Object.entries(billing.prices).map(([currency, price]) => [
          currency,
          isRecord(price) ? pickKeys(price, BILLING_PRICE_KEYS) : price,
        ]),
      )
    : billing.prices;
  const billingDraft = pickKeys(billing, BILLING_UPDATE_KEYS.filter((key) => key !== "prices"));
  if ("prices" in billing) billingDraft.prices = prices;

  const appPublic = isRecord(config.app_public) ? config.app_public : {};
  const branding = isRecord(appPublic.branding)
    ? pickKeys(appPublic.branding, PREMIUM_BRANDING_KEYS)
    : {};
  return {
    billing: billingDraft,
    ...(Object.keys(branding).length ? { app_public: { branding } } : {}),
  };
}

function billingUpdatePayload(value: unknown) {
  if (!isRecord(value)) throw new Error("Add billing or premium settings before saving.");
  const update: AdminRecord = {};
  if (isRecord(value.billing)) {
    const billing = pickKeys(value.billing, BILLING_UPDATE_KEYS.filter((key) => key !== "prices"));
    if ("prices" in value.billing) {
      const prices = value.billing.prices;
      billing.prices = isRecord(prices)
        ? Object.fromEntries(
            Object.entries(prices).map(([currency, price]) => [
              currency,
              isRecord(price) ? pickKeys(price, BILLING_PRICE_KEYS) : price,
            ]),
          )
        : prices;
    }
    if (Object.keys(billing).length) update.billing = billing;
  }
  if (isRecord(value.app_public) && isRecord(value.app_public.branding)) {
    const branding = pickKeys(value.app_public.branding, PREMIUM_BRANDING_KEYS);
    if (Object.keys(branding).length) update.app_public = { branding };
  }
  if (!Object.keys(update).length) {
    throw new Error("Add at least one billing or premium setting before saving.");
  }
  return update;
}

function BillingReadiness({ billing }: { billing: AdminRecord }) {
  const statusItems: Array<{ label: string; value: string; tone: PillTone }> = [
    {
      label: "Billing",
      value: billing.billing_active === true ? "Active" : "Inactive",
      tone: billing.billing_active === true ? "mint" : "neutral",
    },
    {
      label: "Stripe",
      value: billing.stripe_serviceable === true ? "Serviceable" : "Needs attention",
      tone: billing.stripe_serviceable === true ? "mint" : "ember",
    },
    {
      label: "Secret key",
      value: billing.stripe_secret_key_set === true ? "Configured" : "Missing",
      tone: billing.stripe_secret_key_set === true ? "mint" : "rose",
    },
    {
      label: "Webhook secret",
      value: billing.stripe_webhook_secret_set === true ? "Configured" : "Missing",
      tone: billing.stripe_webhook_secret_set === true ? "mint" : "rose",
    },
    {
      label: "Catalog mode",
      value: typeof billing.catalog_mode === "string" ? humanizeLabel(billing.catalog_mode) : "—",
      tone: "neutral",
    },
  ];

  return (
    <Panel title="Billing readiness" subtitle="Live status returned by the billing API." padded>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {statusItems.map((item) => (
          <div key={item.label} className="rounded-lg border border-border/70 px-3 py-2">
            <p className="text-[13px] font-medium uppercase tracking-wide text-muted-foreground">
              {item.label}
            </p>
            <div className="mt-1">
              <Pill tone={item.tone} dot>
                {item.value}
              </Pill>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 rounded-lg border border-border/70 px-3 py-2">
        <p className="text-[13px] font-medium uppercase tracking-wide text-muted-foreground">
          Stripe webhook URL
        </p>
        <code className="mt-1 block break-all font-mono text-[14px] text-foreground">
          {typeof billing.webhook_url === "string" ? billing.webhook_url : "—"}
        </code>
      </div>
    </Panel>
  );
}

export function AdminBillingConfigPage({ embedded = false }: { embedded?: boolean }) {
  const { data, error, loading, reload } = useAdminApi<unknown>("/instance/config");
  const [draft, setDraft] = useState<unknown>();
  const { pending, run } = useAdminMutation();
  const config = isRecord(data) ? data : {};
  const billing = isRecord(config.billing) ? config.billing : {};
  const savedDraft = useMemo(() => (data ? billingUpdateDraft(data) : undefined), [data]);

  useEffect(() => {
    if (savedDraft !== undefined) setDraft(savedDraft);
  }, [savedDraft]);

  const hasChanges = JSON.stringify(draft) !== JSON.stringify(savedDraft);

  async function save() {
    if (!hasChanges) {
      toast.info("No changes to save.");
      return;
    }
    try {
      await run("PATCH", "/instance/config", billingUpdatePayload(draft));
      toast.success("Premium and billing settings saved");
      reload();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    }
  }

  const content = (
    <>
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {data ? <BillingReadiness billing={billing} /> : null}
      <Panel
        title="Writable billing configuration"
        subtitle="Only supported billing and premium branding fields are sent to the admin API."
        action={
          <>
            <Button type="button" size="sm" variant="outline" onClick={reload} disabled={loading}>
              Reload
            </Button>
            <Button onClick={() => void save()} disabled={pending || loading || !data || draft === undefined || !hasChanges}>
              {pending ? "Saving…" : "Save billing settings"}
            </Button>
          </>
        }
        padded
      >
        {loading && !data ? <TableSkeleton rows={5} columns={2} /> : null}
        {draft !== undefined ? <ConfigurationEditor value={draft} onChange={setDraft} /> : null}
      </Panel>
    </>
  );

  if (embedded) return <div className="min-w-0 space-y-3">{content}</div>;
  return (
    <AdminPageFrame
      title="Premium and billing"
      description="Review live billing readiness and edit the writable billing configuration. Stripe secrets are never returned by the API."
    >
      {content}
    </AdminPageFrame>
  );
}
