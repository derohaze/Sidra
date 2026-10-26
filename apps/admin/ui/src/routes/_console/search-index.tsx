import { createFileRoute } from "@tanstack/react-router";
import { Database, RefreshCw, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AdminPageFrame } from "@/components/console/AdminApiPage";
import { Field, SelectInput, TextInput } from "@/components/console/controls";
import { InlineAlert, Panel } from "@/components/console/primitives";
import { StructuredData } from "@/components/console/StructuredData";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/admin-api";
import { humanizeLabel } from "@/lib/format";
import { getAdminApiErrorMessage, useAdminApi } from "@/lib/use-admin-api";

export const Route = createFileRoute("/_console/search-index")({ component: SearchIndexPage });

const indexNames = [
  "guilds",
  "users",
  "reports",
  "audit_logs",
  "channel_messages",
  "guild_members",
  "discovery",
  "threads",
  "all",
] as const;

function SearchIndexPage() {
  const [indexName, setIndexName] = useState<(typeof indexNames)[number]>("all");
  const [guildId, setGuildId] = useState("");
  const [jobId, setJobId] = useState("");
  const [pending, setPending] = useState(false);
  const status = useAdminApi<unknown>(
    jobId ? `/search/index-refreshes/${encodeURIComponent(jobId)}` : "",
    Boolean(jobId),
  );

  async function refresh() {
    setPending(true);
    try {
      const result = await adminApi.post<{ job_id?: string }>(
        `/search/indexes/${indexName}/refreshes`,
        guildId.trim() ? { guild_id: guildId.trim() } : {},
      );
      setJobId(result?.job_id ?? "");
      toast.success("Search index refresh queued", {
        description: result?.job_id ? `Job ${result.job_id}` : undefined,
      });
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <AdminPageFrame
      title="Search index"
      description="Queue search index refreshes and inspect the live job status returned by the backend."
      actions={
        <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={pending}>
          <RefreshCw className="h-3 w-3" />
          Queue refresh
        </Button>
      }
    >
      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Refresh configuration" subtitle="Select an index and optionally scope the refresh to one guild." icon={Search} padded>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void refresh();
            }}
          >
            <Field label="Index" required>
              <SelectInput
                aria-label="Index"
                value={indexName}
                onChange={(event) => setIndexName(event.target.value as (typeof indexNames)[number])}
              >
                {indexNames.map((name) => (
                  <option key={name} value={name}>
                    {humanizeLabel(name)}
                  </option>
                ))}
              </SelectInput>
            </Field>
            <Field label="Guild ID" hint="Optional">
              <TextInput value={guildId} onChange={(event) => setGuildId(event.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={pending}>
                <Database className="h-3 w-3" />
                {pending ? "Queueing…" : "Queue refresh"}
              </Button>
            </div>
          </form>
          <p className="mt-2 border-t border-border/60 pt-2 text-[13px] leading-relaxed text-muted-foreground">
            Refreshes are processed by the background worker. Use the Jobs page to inspect the
            resulting job record if a job ID is not returned.
          </p>
        </Panel>

        <Panel
          title="Refresh status"
          subtitle={jobId ? `Job ${jobId}` : "Queue a refresh to inspect its status"}
          icon={RefreshCw}
          action={
            status.data ? (
              <Button size="xs" variant="ghost" onClick={status.reload} disabled={status.loading}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </Button>
            ) : undefined
          }
          padded
        >
          {status.error ? <InlineAlert tone="danger">{status.error}</InlineAlert> : null}
          {!jobId ? (
            <p className="text-[14px] text-muted-foreground">
              No refresh job has been queued in this session.
            </p>
          ) : status.loading && !status.data ? (
            <p className="text-[14px] text-muted-foreground">Loading job status…</p>
          ) : status.data ? (
            <StructuredData value={status.data} plain />
          ) : (
            <p className="text-[14px] text-muted-foreground">No status details are available.</p>
          )}
        </Panel>
      </div>
    </AdminPageFrame>
  );
}
