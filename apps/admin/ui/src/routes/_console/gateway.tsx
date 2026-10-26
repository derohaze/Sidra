import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  AudioLines,
  Database,
  MemoryStick,
  Radio,
  RefreshCw,
  Server,
  Users,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { AdminActionForm, AdminPageFrame } from "@/components/console/AdminApiPage";
import { SelectInput } from "@/components/console/controls";
import {
  EmptyState,
  InlineAlert,
  Panel,
  Segmented,
  SimpleTable,
  Skeleton,
  StatCard,
  StatusPill,
} from "@/components/console/primitives";
import { Button } from "@/components/ui/button";
import { formatBytes, formatCount, formatDuration, formatNodeId, isRecord } from "@/lib/format";
import { useAdminApi } from "@/lib/use-admin-api";

export const Route = createFileRoute("/_console/gateway")({ component: GatewayPage });

type ApiRecord = Record<string, unknown>;

const LEADERBOARD_LIMITS = [100, 200, 300, 500, 1000];

function asRecord(value: unknown): ApiRecord {
  return isRecord(value) ? value : {};
}

function asRecords(value: unknown): ApiRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function GatewayPage() {
  const [leaderboardLimit, setLeaderboardLimit] = useState(() => {
    const requestedLimit = Number(new URLSearchParams(window.location.search).get("leaderboard_limit"));
    return LEADERBOARD_LIMITS.includes(requestedLimit) ? requestedLimit : 100;
  });
  const [appliedLimit, setAppliedLimit] = useState(leaderboardLimit);
  const [nodeView, setNodeView] = useState<"aggregate" | "nodes">("aggregate");
  const nodeStats = useAdminApi<ApiRecord>("/gateway/stats");
  const voiceStats = useAdminApi<ApiRecord>("/gateway/voice-state-counts");
  const memoryStats = useAdminApi<ApiRecord>(`/gateway/memory-stats?limit=${appliedLimit}`);

  function applyLeaderboardLimit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedLimit(leaderboardLimit);
  }

  const stats = asRecord(nodeStats.data);
  const memory = asRecord(stats.memory);
  const nodes = asRecords(stats.nodes);
  const voice = asRecord(voiceStats.data);
  const regions = asRecords(voice.regions);
  const servers = asRecords(voice.servers);
  const memoryGuilds = asRecords(asRecord(memoryStats.data).guilds);
  const refreshing = nodeStats.loading || voiceStats.loading || memoryStats.loading;

  function refreshAll() {
    nodeStats.reload();
    voiceStats.reload();
    memoryStats.reload();
  }

  return (
    <AdminPageFrame
      title="Gateway"
      description="Inspect live gateway and voice counts, rank guilds by memory use and request guild reloads."
      actions={
        <Button size="sm" variant="outline" onClick={refreshAll} disabled={refreshing}>
          <RefreshCw className={refreshing ? "h-3 w-3 animate-spin" : "h-3 w-3"} />
          Refresh all
        </Button>
      }
      meta={<StatusPill status={stringValue(stats.status) ?? (nodeStats.error ? "unavailable" : "loading")} />}
    >
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Sessions"
          value={nodeStats.loading && !nodeStats.data ? <Skeleton className="h-6 w-14" /> : formatCount(stats.sessions)}
          hint={`${formatCount(stats.session_resumes_total)} resumes`}
          icon={Radio}
          tone="brand"
        />
        <StatCard
          label="Guilds"
          value={nodeStats.loading && !nodeStats.data ? <Skeleton className="h-6 w-14" /> : formatCount(stats.guilds)}
          hint="Connected guilds"
          icon={Server}
          tone="sky"
        />
        <StatCard
          label="Presences"
          value={nodeStats.loading && !nodeStats.data ? <Skeleton className="h-6 w-14" /> : formatCount(stats.presences)}
          hint={`${formatCount(stats.calls)} active calls`}
          icon={Users}
          tone="mint"
        />
        <StatCard
          label="Cluster memory"
          value={nodeStats.loading && !nodeStats.data ? <Skeleton className="h-6 w-16" /> : formatBytes(memory.total)}
          hint={`${formatCount(stats.node_count)} nodes · uptime ${formatDuration(stats.uptime_seconds)}`}
          icon={MemoryStick}
          tone="violet"
        />
      </section>

      {nodeStats.error ? (
        <InlineAlert tone="danger" title="Gateway statistics unavailable">
          {nodeStats.error}
        </InlineAlert>
      ) : null}

      <Panel
        title="Gateway cluster"
        subtitle="Aggregate metrics and per-node distribution"
        icon={Activity}
        action={
          <Segmented
            value={nodeView}
            onChange={setNodeView}
            options={[
              { value: "aggregate", label: "Aggregate" },
              { value: "nodes", label: "Nodes" },
            ]}
          />
        }
        padded={nodeView === "nodes"}
      >
        {nodeStats.loading && !nodeStats.data ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        ) : nodeView === "aggregate" ? (
          <div className="grid gap-2 p-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "Sessions", value: formatCount(stats.sessions), icon: Radio },
              { label: "Guilds", value: formatCount(stats.guilds), icon: Server },
              { label: "Presences", value: formatCount(stats.presences), icon: Users },
              { label: "Calls", value: formatCount(stats.calls), icon: AudioLines },
              { label: "Nodes", value: formatCount(stats.node_count), icon: Database },
              { label: "Dispatches", value: formatCount(stats.websocket_dispatches_total), icon: Activity },
              { label: "Dropped", value: formatCount(stats.websocket_dispatch_drops_total), icon: Activity },
              { label: "Uptime", value: formatDuration(stats.uptime_seconds), icon: RefreshCw },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-lg border border-border/70 bg-muted/15 px-3 py-2">
                <p className="flex items-center gap-1 text-[12.5px] uppercase tracking-wide text-muted-foreground">
                  <Icon className="h-3 w-3" /> {label}
                </p>
                <p className="mt-1 font-mono text-[18px] font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </div>
        ) : (
          <SimpleTable
            columns={["Node", "Status", "Sessions", "Guilds", "Presences", "Calls", "RAM"]}
            empty="The admin API returned no node records."
            rows={nodes.map((node, index) => [
              <span className="font-mono text-[13.5px]">{formatNodeId(node.node_id, index)}</span>,
              <StatusPill status={stringValue(node.status) ?? "unknown"} />,
              formatCount(node.sessions),
              formatCount(node.guilds),
              formatCount(node.presences),
              formatCount(node.calls),
              formatBytes(asRecord(node.memory).total),
            ])}
          />
        )}
      </Panel>

      <section className="grid gap-3 xl:grid-cols-2">
        <Panel title="Voice state distribution" subtitle="Live counts by region and server" icon={AudioLines} padded={false}>
          {voiceStats.error ? (
            <div className="p-3">
              <InlineAlert tone="danger">{voiceStats.error}</InlineAlert>
            </div>
          ) : voiceStats.loading && !voiceStats.data ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-8 w-full" />
              ))}
            </div>
          ) : (
            <>
              <div className="grid gap-2 border-b border-border/70 p-3 sm:grid-cols-3">
                {[
                  ["Voice states", formatCount(voice.total_voice_states)],
                  ["Regions", formatCount(regions.length)],
                  ["Servers", formatCount(servers.length)],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-border/70 px-2.5 py-2">
                    <p className="text-[12.5px] uppercase tracking-wide text-muted-foreground">{label}</p>
                    <p className="mt-0.5 font-mono text-[17px] font-semibold tabular-nums">{value}</p>
                  </div>
                ))}
              </div>
              <div className="grid gap-3 p-3">
                <div className="min-w-0 overflow-hidden rounded-lg border border-border/70">
                  <h3 className="border-b border-border/70 bg-muted/30 px-3 py-2 text-[13.5px] font-semibold">
                    By region
                  </h3>
                  <SimpleTable
                    columns={["Region", "States"]}
                    empty="No active regions."
                    rows={regions.map((row) => [
                      stringValue(row.region_id) ?? "—",
                      formatCount(row.voice_state_count),
                    ])}
                  />
                </div>
                <div className="min-w-0 overflow-hidden rounded-lg border border-border/70">
                  <h3 className="border-b border-border/70 bg-muted/30 px-3 py-2 text-[13.5px] font-semibold">
                    By server
                  </h3>
                  <SimpleTable
                    columns={["Server", "States"]}
                    empty="No active servers."
                    rows={servers.map((row) => [
                      stringValue(row.server_id) ?? "—",
                      formatCount(row.voice_state_count),
                    ])}
                  />
                </div>
              </div>
            </>
          )}
        </Panel>

        <Panel
          title="Guild memory leaderboard"
          subtitle="Guilds ranked by live gateway memory use"
          icon={MemoryStick}
          padded={false}
        >
          <form
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5"
            onSubmit={applyLeaderboardLimit}
          >
            <p className="text-[13px] text-muted-foreground">Show the top guilds by live memory</p>
            <div className="flex items-center gap-1.5">
              <SelectInput
                aria-label="Guild count"
                value={leaderboardLimit}
                onChange={(event) => setLeaderboardLimit(Number(event.target.value))}
                className="h-8 w-28 text-[13.5px]"
              >
                {LEADERBOARD_LIMITS.map((option) => (
                  <option key={option} value={option}>
                    Top {option}
                  </option>
                ))}
              </SelectInput>
              <Button type="submit" size="sm" variant="outline" disabled={memoryStats.loading}>
                Apply
              </Button>
            </div>
          </form>
          {memoryStats.error ? (
            <div className="p-3">
              <InlineAlert tone="danger">{memoryStats.error}</InlineAlert>
            </div>
          ) : memoryStats.loading && !memoryStats.data ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} className="h-8 w-full" />
              ))}
            </div>
          ) : memoryGuilds.length ? (
            <SimpleTable
              columns={["Guild", "Node", "Memory", "Members / sessions"]}
              rows={memoryGuilds.map((guild, index) => {
                const guildId = stringValue(guild.guild_id);
                const guildName = stringValue(guild.guild_name) ?? "Unknown guild";
                return [
                  guildId ? (
                    <Link
                      key={guildId}
                      to={`/guilds/${encodeURIComponent(guildId)}` as never}
                      className="block min-w-0"
                    >
                      <span className="block truncate font-medium text-brand hover:underline">
                        {guildName}
                      </span>
                      <span className="block truncate font-mono text-[12.5px] text-muted-foreground">
                        {guildId}
                      </span>
                    </Link>
                  ) : (
                    guildName
                  ),
                  formatNodeId(guild.node_id, index),
                  formatBytes(guild.memory),
                  <span key={`${guildId}-activity`} className="whitespace-nowrap">
                    {formatCount(guild.member_count)} members · {formatCount(guild.session_count)}{" "}
                    sessions
                  </span>,
                ];
              })}
            />
          ) : (
            <EmptyState
              icon={MemoryStick}
              title="No guilds in memory"
              description="The admin API returned no guilds for the current leaderboard limit."
            />
          )}
        </Panel>
      </section>

      <AdminActionForm
        title="Reload guilds"
        description="Leave guild IDs blank to request a reload of every guild."
        icon={RefreshCw}
        endpoint="/gateway/reloads"
        fields={[
          {
            name: "guild_ids",
            label: "Specific guild IDs",
            type: "textarea",
            placeholder: "Enter one ID per line",
          },
          { name: "audit_reason", label: "Audit reason" },
        ]}
        submitLabel="Request reload"
        buildBody={(values: Record<string, string>) =>
          values.guild_ids.trim()
            ? {
                guild_ids: values.guild_ids
                  .split(/[\n,]/)
                  .map((id) => id.trim())
                  .filter(Boolean),
              }
            : {}
        }
      />
    </AdminPageFrame>
  );
}
