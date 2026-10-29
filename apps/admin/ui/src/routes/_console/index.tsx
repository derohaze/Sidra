import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Gavel,
  Lock,
  Radio,
  RefreshCw,
  ScrollText,
  Server,
  ShieldCheck,
  UserPlus,
  Users,
  Workflow,
} from "lucide-react";
import type { ReactNode } from "react";

import {
  ActivityChart,
  CategoryBars,
  StatusDonut,
  type ActivityPoint,
  type CategoryPoint,
  type StatusSlice,
} from "@/components/console/overview-charts";
import {
  AdminPageFrame,
} from "@/components/console/AdminApiPage";
import { hasAvailableAcl } from "@/components/console/nav";
import {
  Avatar,
  EmptyState,
  InlineAlert,
  Panel,
  RelativeTime,
  Skeleton,
  StatCard,
  StatusPill,
} from "@/components/console/primitives";
import { Button } from "@/components/ui/button";
import {
  formatCount,
  formatDuration,
  formatBytes,
  humanizeLabel,
  isRecord,
} from "@/lib/format";
import { useAdminApi } from "@/lib/use-admin-api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_console/")({ component: OverviewPage });

type JsonRecord = Record<string, unknown>;

const CATEGORY_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--muted-foreground)",
];

const JOB_COLORS: Record<string, string> = {
  queued: "var(--chart-4)",
  running: "var(--chart-1)",
  completed: "var(--chart-2)",
  failed: "var(--chart-3)",
  cancelled: "var(--muted-foreground)",
  canceled: "var(--muted-foreground)",
};

function asRecord(value: unknown): JsonRecord {
  return isRecord(value) ? value : {};
}

function asRecords(value: unknown, key?: string): JsonRecord[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return [];
  if (key) {
    const list = value[key];
    if (Array.isArray(list)) return list.filter(isRecord);
  }
  if (Array.isArray(value.items)) return value.items.filter(isRecord);
  return [];
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function totalOf(value: unknown): number | undefined {
  return isRecord(value) ? asNumber(value.total) : undefined;
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function buildDays(length: number) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Array.from({ length }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - (length - 1 - index));
    return {
      date,
      key: dayKey(date),
      label: date.toLocaleDateString(undefined, { weekday: "short" }),
    };
  });
}

function countByDay(records: JsonRecord[], field: string, days: ReturnType<typeof buildDays>) {
  const counts = new Map(days.map((day) => [day.key, 0]));
  for (const record of records) {
    const value = record[field];
    if (typeof value !== "string") continue;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.valueOf())) continue;
    const key = dayKey(parsed);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function adminName(record: JsonRecord) {
  const user = asRecord(record.admin_user);
  return (
    asString(user.global_name) ??
    asString(user.username) ??
    asString(record.admin_user_id) ??
    "Unknown admin"
  );
}

function reportSubject(record: JsonRecord) {
  const reported =
    asString(record.reported_user_global_name) ??
    asString(record.reported_user_username) ??
    asString(record.reported_guild_name);
  if (reported) return reported;
  if (record.reported_guild_id) return `Guild ${record.reported_guild_id}`;
  if (record.reported_user_id) return `User ${record.reported_user_id}`;
  return "Unknown subject";
}

function ChartLoading() {
  return (
    <div className="flex h-[240px] flex-col justify-end gap-2">
      <Skeleton className="h-3 w-2/3" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

function QueueItem({
  icon: Icon,
  label,
  hint,
  count,
  to,
  tone = "brand",
}: {
  icon: typeof Activity;
  label: string;
  hint: string;
  count: ReactNode;
  to: string;
  tone?: "brand" | "ember" | "mint" | "rose" | "sky" | "violet";
}) {
  return (
    <li>
      <Link
        to={to as never}
        className="group flex items-center gap-3 rounded-lg px-4 py-3 transition-colors hover:bg-muted/50"
      >
        <span
          className={cn(
            "grid h-8 w-8 shrink-0 place-items-center rounded-md",
            tone === "brand" && "bg-brand-soft text-brand",
            tone === "ember" && "bg-ember-soft text-ember",
            tone === "mint" && "bg-mint-soft text-mint",
            tone === "rose" && "bg-rose-soft text-rose",
            tone === "sky" && "bg-sky-soft text-sky",
            tone === "violet" && "bg-violet-soft text-violet",
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14.5px] font-medium text-foreground">{label}</span>
          <span className="block truncate text-[13px] text-muted-foreground">{hint}</span>
        </span>
        <span className="font-mono text-[17px] font-semibold tabular-nums text-foreground">
          {count}
        </span>
        <ArrowRight className="h-3 w-3 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
      </Link>
    </li>
  );
}

function OverviewPage() {
  const canViewAudit = hasAvailableAcl("audit_log:view");
  const canViewDecisions = hasAvailableAcl("enforcement:view");
  const me = useAdminApi<unknown>("/users/@me");
  const gateway = useAdminApi<unknown>("/gateway/stats");
  const activeJobs = useAdminApi<unknown>("/jobs/active");
  const jobs = useAdminApi<unknown>("/jobs?limit=50");
  const pendingReports = useAdminApi<unknown>(
    "/reports?status=pending&limit=100&sort_by=reported_at&sort_order=desc",
  );
  const recentReports = useAdminApi<unknown>(
    "/reports?limit=100&sort_by=reported_at&sort_order=desc",
  );
  const registrations = useAdminApi<unknown>("/instance/pending-registrations");
  const audit = useAdminApi<unknown>("/audit-logs?limit=50", canViewAudit);
  const decisions = useAdminApi<unknown>(
    "/enforcement-decisions?review_queue=true&limit=50",
    canViewDecisions,
  );
  const users = useAdminApi<unknown>("/users?limit=1&offset=0");
  const guilds = useAdminApi<unknown>("/guilds?limit=1&offset=0");

  const sources = [me, gateway, activeJobs, jobs, pendingReports, recentReports, registrations, audit, decisions, users, guilds];
  const refreshing = sources.some((source) => source.loading);

  const admin = asRecord(asRecord(me.data).user);
  const adminLabel = asString(admin.global_name) ?? asString(admin.username) ?? "Administrator";

  const gatewayData = asRecord(gateway.data);
  const gatewayStatus =
    asString(gatewayData.status) ?? (gateway.error ? "unavailable" : gateway.loading ? "loading" : "unknown");
  const gatewayNodes = asRecords(gatewayData.nodes);
  const memory = asRecord(gatewayData.memory);

  const pendingReportRows = asRecords(pendingReports.data, "reports");
  const reportRows = asRecords(recentReports.data, "reports");
  const registrationRows = asRecords(registrations.data, "pending_registrations");
  const activeJobRows = asRecords(activeJobs.data, "jobs");
  const jobRows = asRecords(jobs.data, "jobs");
  const auditRows = asRecords(audit.data, "logs");
  const decisionRows = asRecords(decisions.data, "decisions");

  const pendingReportTotal = totalOf(pendingReports.data);
  const pendingReportCount = pendingReportTotal ?? pendingReportRows.length;
  const pendingReportCapped = pendingReportTotal === undefined && pendingReportRows.length >= 100;
  const registrationTotal = totalOf(registrations.data) ?? registrationRows.length;
  const activeJobTotal = totalOf(activeJobs.data) ?? activeJobRows.length;
  const decisionTotal = totalOf(decisions.data) ?? decisionRows.length;
  const userTotal = totalOf(users.data);
  const guildTotal = totalOf(guilds.data);
  const auditTotal = totalOf(audit.data) ?? auditRows.length;

  const days = buildDays(7);
  const reportsByDay = countByDay(reportRows, "reported_at", days);
  const actionsByDay = countByDay(auditRows, "created_at", days);
  const activity: ActivityPoint[] = days.map((day) => ({
    label: day.label,
    reports: reportsByDay.get(day.key) ?? 0,
    actions: actionsByDay.get(day.key) ?? 0,
  }));
  const activityTotal = activity.reduce(
    (accumulator, point) => ({
      reports: accumulator.reports + point.reports,
      actions: accumulator.actions + point.actions,
    }),
    { reports: 0, actions: 0 },
  );
  const hasActivity = activity.some((point) => point.reports > 0 || point.actions > 0);

  const categoryMap = new Map<string, number>();
  for (const report of reportRows) {
    const category = asString(report.category) ?? "Uncategorized";
    categoryMap.set(category, (categoryMap.get(category) ?? 0) + 1);
  }
  const sortedCategories = [...categoryMap.entries()].sort((left, right) => right[1] - left[1]);
  const topCategories = sortedCategories.slice(0, 5);
  const otherCategories = sortedCategories.slice(5).reduce((sum, [, count]) => sum + count, 0);
  if (otherCategories > 0) topCategories.push(["Other", otherCategories]);
  const categories: CategoryPoint[] = topCategories.map(([name, value], index) => ({
    name: humanizeLabel(name),
    value,
    color: CATEGORY_COLORS[index] ?? "var(--muted-foreground)",
  }));

  const jobStatusMap = new Map<string, number>();
  for (const job of jobRows) {
    const status = asString(job.status)?.toLowerCase() ?? "unknown";
    jobStatusMap.set(status, (jobStatusMap.get(status) ?? 0) + 1);
  }
  const jobSlices: StatusSlice[] = [...jobStatusMap.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([status, value]) => ({
      name: humanizeLabel(status),
      value,
      color: JOB_COLORS[status] ?? "var(--chart-5)",
    }));
  const hasJobs = jobRows.length > 0;

  const failedSources = [
    {
      label: "Reports",
      error: pendingReports.error ?? recentReports.error,
      reload: () => {
        pendingReports.reload();
        recentReports.reload();
      },
    },
    { label: "Registrations", error: registrations.error, reload: registrations.reload },
    {
      label: "Jobs",
      error: jobs.error ?? activeJobs.error,
      reload: () => {
        jobs.reload();
        activeJobs.reload();
      },
    },
    { label: "Gateway", error: gateway.error, reload: gateway.reload },
    ...(canViewAudit
      ? [{ label: "Audit log", error: audit.error, reload: audit.reload }]
      : []),
    ...(canViewDecisions
      ? [{ label: "Decisions", error: decisions.error, reload: decisions.reload }]
      : []),
  ].filter((source): source is { label: string; error: string; reload: () => void } => Boolean(source.error));

  function reloadAll() {
    for (const source of sources) source.reload();
  }

  return (
    <AdminPageFrame
      title="Overview"
      eyebrow="Control center"
      contentClassName="flex flex-col gap-4"
      description="Your live snapshot of moderation, approvals, background work, and system health."
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={reloadAll}
          disabled={refreshing}
          className="rounded-lg shadow-sm"
        >
          <RefreshCw className={cn("h-3 w-3", refreshing && "animate-spin")} />
          Refresh live data
        </Button>
      }
      meta={
        <>
          <span className="inline-flex items-center gap-1.5">
            <Avatar name={adminLabel} size="xs" />
            <span className="text-[13.5px] text-muted-foreground">
              Signed in as <span className="font-medium text-foreground">{adminLabel}</span>
            </span>
          </span>
          <span className="text-muted-foreground/30">·</span>
          <StatusPill status={gatewayStatus} />
          <span className="text-muted-foreground/30">·</span>
          <span className="text-[13.5px] text-muted-foreground">Real-time data from the admin API</span>
        </>
      }
    >
      {failedSources.length ? (
        <InlineAlert
          tone="warning"
          title={`${failedSources.length === 1 ? "A live source is" : `${failedSources.length} live sources are`} unavailable`}
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => failedSources.forEach((source) => source.reload())}
              className="rounded-lg shadow-sm"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </Button>
          }
        >
          <p>
            {failedSources.map((source) => source.label).join(", ")}. Other sections keep showing live
            data.
          </p>
          <details className="mt-1.5 text-[13.5px]">
            <summary className="cursor-pointer font-medium text-foreground/80">
              Show error details
            </summary>
            <ul className="mt-1 space-y-0.5">
              {failedSources.map((source) => (
                <li key={source.label}>
                  <span className="font-medium">{source.label}:</span> {source.error}
                </li>
              ))}
            </ul>
          </details>
        </InlineAlert>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          to="/reports"
          className="min-w-0 rounded-2xl transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <StatCard
            label="Open reports"
            value={
              pendingReports.loading && !pendingReports.data ? (
                <Skeleton className="h-6 w-12" />
              ) : pendingReports.error ? (
                "—"
              ) : pendingReportCapped ? (
                `${pendingReportCount}+`
              ) : (
                formatCount(pendingReportCount)
              )
            }
            hint={
              pendingReports.error
                ? "Queue unavailable"
                : pendingReportCapped
                  ? "100 or more awaiting review"
                  : "Awaiting moderator review"
            }
            icon={ShieldCheck}
            tone="ember"
            className="rounded-2xl border-0 bg-muted/75 p-5 shadow-none transition-colors hover:bg-muted"
          />
        </Link>
        <Link
          to="/pending-registrations"
          className="min-w-0 rounded-2xl transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <StatCard
            label="Pending registrations"
            value={
              registrations.loading && !registrations.data ? (
                <Skeleton className="h-6 w-12" />
              ) : registrations.error ? (
                "—"
              ) : (
                formatCount(registrationTotal)
              )
            }
            hint={registrations.error ? "Queue unavailable" : "Accounts waiting for approval"}
            icon={UserPlus}
            tone="sky"
            className="rounded-2xl border-0 bg-muted/75 p-5 shadow-none transition-colors hover:bg-muted"
          />
        </Link>
        <Link
          to="/jobs"
          className="min-w-0 rounded-2xl transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <StatCard
            label="Active jobs"
            value={
              activeJobs.loading && !activeJobs.data ? (
                <Skeleton className="h-6 w-12" />
              ) : activeJobs.error ? (
                "—"
              ) : (
                formatCount(activeJobTotal)
              )
            }
            hint={activeJobs.error ? "Queue unavailable" : "Running or queued background work"}
            icon={Workflow}
            tone="violet"
            className="rounded-2xl border-0 bg-muted/75 p-5 shadow-none transition-colors hover:bg-muted"
          />
        </Link>
        <Link
          to="/gateway"
          className="min-w-0 rounded-2xl transition-transform hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <StatCard
            label="Gateway sessions"
            value={
              gateway.loading && !gateway.data ? (
                <Skeleton className="h-6 w-16" />
              ) : gateway.error ? (
                "—"
              ) : (
                formatCount(gatewayData.sessions)
              )
            }
            hint={
              gateway.error
                ? "Gateway unavailable"
                : `${formatCount(gatewayData.guilds)} guilds · ${formatCount(gatewayData.presences)} presences`
            }
            icon={Radio}
            tone="mint"
            className="rounded-2xl border-0 bg-muted/75 p-5 shadow-none transition-colors hover:bg-muted"
          />
        </Link>
      </section>

      <section className="order-2 grid gap-4 xl:grid-cols-4">
        <Panel
          title="Moderation activity"
          subtitle="Reports filed and admin actions recorded over the last 7 days"
          icon={BarChart3}
          tone="brand"
          className="rounded-2xl xl:col-span-2"
          action={
            <span className="rounded-full bg-muted px-2 py-1 font-mono text-[12.5px] text-muted-foreground">
              7 days
            </span>
          }
        >
          {recentReports.error ? (
            <InlineAlert tone="danger">{recentReports.error}</InlineAlert>
          ) : recentReports.loading && !recentReports.data ? (
            <ChartLoading />
          ) : hasActivity ? (
            <>
              <ActivityChart data={activity} />
              <div className="mt-1 flex flex-wrap items-center gap-4 border-t border-border/60 pt-2">
                <span className="flex items-center gap-1.5 text-[13.5px] text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--chart-2)" }} />
                  Reports filed
                  <span className="font-mono tabular-nums text-foreground">{activityTotal.reports}</span>
                </span>
                <span className="flex items-center gap-1.5 text-[13.5px] text-muted-foreground">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--chart-1)" }} />
                  Admin actions
                  <span className="font-mono tabular-nums text-foreground">{activityTotal.actions}</span>
                </span>
                <span className="ml-auto text-[12.5px] text-muted-foreground/70">
                  Latest 100 records per source
                </span>
              </div>
            </>
          ) : (
            <EmptyState
              icon={Activity}
              title="No recent activity"
              description="No reports or admin actions were recorded in the last seven days."
            />
          )}
        </Panel>

        <Panel
          title="Reports by category"
          subtitle="Distribution across the latest reports"
          icon={ShieldCheck}
          tone="ember"
          className="rounded-2xl"
        >
          {recentReports.error ? (
            <InlineAlert tone="danger">{recentReports.error}</InlineAlert>
          ) : recentReports.loading && !recentReports.data ? (
            <ChartLoading />
          ) : categories.length ? (
            <>
              <CategoryBars data={categories} />
              <p className="mt-1 border-t border-border/60 pt-2 text-[12.5px] text-muted-foreground/70">
                Based on {reportRows.length} recent {reportRows.length === 1 ? "report" : "reports"}.
              </p>
            </>
          ) : (
            <EmptyState
              icon={ShieldCheck}
              title="No reports yet"
              description="The report search API returned no recent reports."
            />
          )}
        </Panel>

        <Panel
          title="Platform scale"
          subtitle="Live totals from the instance"
          icon={Users}
          tone="sky"
          className="rounded-2xl"
        >
          <ul className="divide-y divide-border/60">
            <li className="flex items-center gap-2 py-2 first:pt-0">
              <Users className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="flex-1 text-[14px] text-muted-foreground">Accounts</span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {users.error ? "—" : formatCount(userTotal)}
              </span>
            </li>
            <li className="flex items-center gap-2 py-2">
              <Server className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="flex-1 text-[14px] text-muted-foreground">Guilds</span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {guilds.error ? "—" : formatCount(guildTotal)}
              </span>
            </li>
            <li className="flex items-center gap-2 py-2">
              <ScrollText className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="flex-1 text-[14px] text-muted-foreground">Audit events</span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {!canViewAudit || audit.error ? "—" : formatCount(auditTotal)}
              </span>
            </li>
            <li className="flex items-center gap-2 py-2 last:pb-0">
              <Gavel className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="flex-1 text-[14px] text-muted-foreground">Review queue</span>
              <span className="font-mono text-[15px] font-medium tabular-nums">
                {!canViewDecisions || decisions.error ? "—" : formatCount(decisionTotal)}
              </span>
            </li>
          </ul>
          <div className="mt-2 flex gap-2 border-t border-border/60 pt-2">
            <Link to="/users" className="text-[13px] font-medium text-brand hover:underline">
              Browse users
            </Link>
            <span className="text-muted-foreground/30">·</span>
            <Link to="/guilds" className="text-[13px] font-medium text-brand hover:underline">
              Browse guilds
            </Link>
          </div>
        </Panel>
      </section>

      <section className="order-1 grid gap-4 lg:grid-cols-3">
        <Panel
          title="Queues"
          subtitle="Work that needs attention"
          icon={Workflow}
          tone="violet"
          className="rounded-2xl"
          padded={false}
        >
          <ul className="divide-y divide-border/60">
            <QueueItem
              icon={ShieldCheck}
              label="Open reports"
              hint="Awaiting moderator review"
              count={
                pendingReports.error
                  ? "—"
                  : pendingReportCapped
                    ? `${pendingReportCount}+`
                    : formatCount(pendingReportCount)
              }
              to="/reports"
              tone="ember"
            />
            <QueueItem
              icon={UserPlus}
              label="Pending registrations"
              hint="Accounts waiting for approval"
              count={registrations.error ? "—" : formatCount(registrationTotal)}
              to="/pending-registrations"
              tone="sky"
            />
            <QueueItem
              icon={Workflow}
              label="Active jobs"
              hint="Running or queued background work"
              count={activeJobs.error ? "—" : formatCount(activeJobTotal)}
              to="/jobs"
              tone="violet"
            />
            {canViewDecisions ? (
              <QueueItem
                icon={Gavel}
                label="Decision review"
                hint="Automated decisions awaiting a person"
                count={decisions.error ? "—" : formatCount(decisionTotal)}
                to="/decisions"
                tone="brand"
              />
            ) : null}
          </ul>
        </Panel>

        <Panel
          title="Gateway health"
          subtitle="Live cluster metrics"
          icon={Radio}
          tone="mint"
          className="rounded-2xl"
          action={<StatusPill status={gatewayStatus} />}
        >
          {gateway.error ? (
            <InlineAlert tone="danger">{gateway.error}</InlineAlert>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5">
                  <p className="text-[12.5px] uppercase tracking-wide text-muted-foreground">Sessions</p>
                  <p className="mt-0.5 font-mono text-[17px] font-semibold tabular-nums">
                    {formatCount(gatewayData.sessions)}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5">
                  <p className="text-[12.5px] uppercase tracking-wide text-muted-foreground">Guilds</p>
                  <p className="mt-0.5 font-mono text-[17px] font-semibold tabular-nums">
                    {formatCount(gatewayData.guilds)}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5">
                  <p className="text-[12.5px] uppercase tracking-wide text-muted-foreground">Presences</p>
                  <p className="mt-0.5 font-mono text-[17px] font-semibold tabular-nums">
                    {formatCount(gatewayData.presences)}
                  </p>
                </div>
                <div className="rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5">
                  <p className="text-[12.5px] uppercase tracking-wide text-muted-foreground">Calls</p>
                  <p className="mt-0.5 font-mono text-[17px] font-semibold tabular-nums">
                    {formatCount(gatewayData.calls)}
                  </p>
                </div>
              </div>
              <dl className="mt-2 space-y-1 border-t border-border/60 pt-2 text-[13.5px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Memory</dt>
                  <dd className="font-medium">{formatBytes(memory.total)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Nodes</dt>
                  <dd className="font-medium">{formatCount(gatewayData.node_count)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Uptime</dt>
                  <dd className="font-medium">{formatDuration(gatewayData.uptime_seconds)}</dd>
                </div>
              </dl>
              <div className="mt-2 border-t border-border/60 pt-2">
                {gatewayNodes.length ? (
                  <ul className="space-y-1">
                    {gatewayNodes.slice(0, 3).map((node, index) => (
                      <li key={String(node.node_id ?? index)} className="flex items-center gap-2">
                        <StatusPill status={asString(node.status) ?? "unknown"} dot={false} />
                        <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-muted-foreground">
                          {asString(node.node_id) ?? `Node ${index + 1}`}
                        </span>
                        <span className="text-[13px] tabular-nums text-muted-foreground">
                          {formatCount(node.sessions)} sessions
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">No node-level metrics returned.</p>
                )}
              </div>
              <Link
                to="/gateway"
                className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline"
              >
                Open gateway <ArrowRight className="h-2.5 w-2.5" />
              </Link>
            </>
          )}
        </Panel>

        <Panel
          title="Jobs by status"
          subtitle="Latest 50 jobs in the ledger"
          icon={Workflow}
          tone="brand"
          className="rounded-2xl"
        >
          {jobs.error ? (
            <InlineAlert tone="danger">{jobs.error}</InlineAlert>
          ) : jobs.loading && !jobs.data ? (
            <ChartLoading />
          ) : hasJobs ? (
            <StatusDonut data={jobSlices} total={jobRows.length} />
          ) : (
            <EmptyState
              icon={Workflow}
              title="No jobs found"
              description="The job ledger returned no recent entries."
            />
          )}
        </Panel>
      </section>

      <section className="order-3 grid gap-4 xl:grid-cols-2">
        <Panel
          title="Recent admin activity"
          subtitle="Latest actions recorded in the audit log"
          icon={ScrollText}
          tone="violet"
          className="rounded-2xl"
          padded={false}
          action={
            canViewAudit ? (
              <Button asChild size="xs" variant="ghost">
                <Link to="/audit">
                  Full log <ArrowRight className="h-2.5 w-2.5" />
                </Link>
              </Button>
            ) : undefined
          }
        >
          {!canViewAudit ? (
            <EmptyState
              icon={Lock}
              title="Permission required"
              description="Your admin account cannot view the audit log. Ask an owner for the audit_log:view permission."
            />
          ) : audit.error ? (
            <div className="p-3">
              <InlineAlert tone="danger">{audit.error}</InlineAlert>
            </div>
          ) : audit.loading && !audit.data ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="h-8 w-full" />
              ))}
            </div>
          ) : auditRows.length ? (
            <ul className="divide-y divide-border/60">
              {auditRows.slice(0, 6).map((log, index) => {
                const name = adminName(log);
                const action = humanizeLabel(asString(log.action) ?? "action");
                const targetType = asString(log.target_type);
                const targetId = asString(log.target_id);
                return (
                  <li key={String(log.log_id ?? index)} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar name={name} size="xs" tone="violet" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14.5px]">
                        <span className="font-medium text-foreground">{name}</span>{" "}
                        <span className="text-muted-foreground">{action.toLowerCase()}</span>
                      </p>
                      <p className="truncate text-[12.5px] text-muted-foreground">
                        {targetType ? humanizeLabel(targetType) : "Instance"}
                        {targetId ? ` · ${targetId}` : ""}
                      </p>
                    </div>
                    <RelativeTime value={log.created_at} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={ScrollText}
              title="No admin actions yet"
              description="The audit log returned no recent entries."
            />
          )}
        </Panel>

        <Panel
          title="Latest reports"
          subtitle="Most recent submissions from the report API"
          icon={ShieldCheck}
          tone="ember"
          className="rounded-2xl"
          padded={false}
          action={
            <Button asChild size="xs" variant="ghost">
              <Link to="/reports">
                Report queue <ArrowRight className="h-2.5 w-2.5" />
              </Link>
            </Button>
          }
        >
          {recentReports.error ? (
            <div className="p-3">
              <InlineAlert tone="danger">{recentReports.error}</InlineAlert>
            </div>
          ) : recentReports.loading && !recentReports.data ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton key={index} className="h-8 w-full" />
              ))}
            </div>
          ) : reportRows.length ? (
            <ul className="divide-y divide-border/60">
              {reportRows.slice(0, 6).map((report, index) => {
                const reportId = asString(report.report_id);
                return (
                  <li key={reportId ?? index}>
                    <Link
                      to={reportId ? (`/reports/${encodeURIComponent(reportId)}` as never) : "/reports"}
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/30"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[14.5px] font-medium text-foreground">
                            {humanizeLabel(asString(report.category) ?? "Uncategorized")}
                          </span>
                          {asString(report.status) ? (
                            <StatusPill status={asString(report.status) as string} dot={false} />
                          ) : null}
                        </div>
                        <p className="truncate text-[12.5px] text-muted-foreground">
                          {reportSubject(report)}
                          {reportId ? ` · #${reportId}` : ""}
                        </p>
                      </div>
                      <RelativeTime value={report.reported_at} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              icon={ShieldCheck}
              title="No reports found"
              description="The report search API returned no recent submissions."
            />
          )}
        </Panel>
      </section>
    </AdminPageFrame>
  );
}
