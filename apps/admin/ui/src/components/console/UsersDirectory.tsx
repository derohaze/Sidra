import { Link } from "@tanstack/react-router";
import { Activity, ChevronLeft, ChevronRight, Mail, RefreshCw, Search, Users } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

import { CopyButton, SelectInput } from "@/components/console/controls";
import {
  Avatar,
  InlineAlert,
  PageHeader,
  Pill,
  RelativeTime,
  StatCard,
  TableSkeleton,
} from "@/components/console/primitives";
import type { AdminRecord } from "@/components/console/AdminApiPage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminApi } from "@/lib/use-admin-api";
import { isRecord } from "@/lib/format";

const PAGE_SIZE = 25;
type SearchMode = "q" | "user_id" | "email" | "last_active_ip";

function recordsFrom(data: unknown): AdminRecord[] {
  if (!isRecord(data) || !Array.isArray(data.users)) return [];
  return data.users.filter(isRecord) as AdminRecord[];
}

function statusFor(record: AdminRecord) {
  if (record.temp_banned_until) return { label: "Suspended", tone: "rose" as const };
  if (record.pending_deletion_at) return { label: "Deletion scheduled", tone: "ember" as const };
  try {
    const flags = BigInt(String(record.flags ?? 0));
    if ((flags & (1n << 34n)) !== 0n) return { label: "Deleted", tone: "rose" as const };
    if ((flags & (1n << 36n)) !== 0n) return { label: "Self-deleted", tone: "rose" as const };
    if ((flags & (1n << 38n)) !== 0n) return { label: "Disabled", tone: "ember" as const };
    if ((flags & (1n << 50n)) !== 0n) return { label: "Limited", tone: "ember" as const };
  } catch {
    // Older admin responses may not include a valid flag bitfield.
  }
  return { label: "Active", tone: "mint" as const };
}

function displayName(record: AdminRecord) {
  return String(record.global_name || record.username || "Unknown user");
}

export function UsersDirectory() {
  const [mode, setMode] = useState<SearchMode>("q");
  const [queryDraft, setQueryDraft] = useState("");
  const [applied, setApplied] = useState<{ mode: SearchMode; query: string }>({ mode: "q", query: "" });
  const [page, setPage] = useState(0);
  const searchUrl = useMemo(() => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
    if (applied.query) params.set(applied.mode, applied.query);
    return `/users?${params.toString()}`;
  }, [applied, page]);
  const { data, error, loading, reload } = useAdminApi<unknown>(searchUrl);
  const records = recordsFrom(data);
  const total = isRecord(data) && typeof data.total === "number" ? data.total : records.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const firstResult = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const lastResult = Math.min((page + 1) * PAGE_SIZE, total);

  function searchUsers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied({ mode, query: queryDraft.trim() });
    setPage(0);
  }

  function clearSearch() {
    setQueryDraft("");
    setMode("q");
    setApplied({ mode: "q", query: "" });
    setPage(0);
  }

  const searchPlaceholder =
    mode === "user_id" ? "Exact user ID" : mode === "email" ? "Exact email address" : mode === "last_active_ip" ? "Exact IP address" : "Username or display name";

  return (
    <div className="mx-auto w-full max-w-[1560px] space-y-4">
      <PageHeader
        eyebrow="Admin · Directory"
        title="Users"
        description="Find an account, review its status, and open the full user workspace."
        actions={
          <Button type="button" size="sm" variant="outline" onClick={reload} disabled={loading}>
            <RefreshCw className={loading ? "animate-spin" : undefined} /> Refresh
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Matching accounts" value={total.toLocaleString()} hint={applied.query ? `Search by ${applied.mode === "q" ? "name or display name" : applied.mode === "user_id" ? "exact user ID" : applied.mode === "email" ? "email" : "IP address"}` : "All indexed accounts"} icon={Users} />
        <StatCard label="Visible on this page" value={records.length} hint={`Showing ${firstResult.toLocaleString()}–${lastResult.toLocaleString()}`} icon={Activity} tone="sky" />
        <StatCard label="Page" value={`${page + 1} / ${pages}`} hint={`${PAGE_SIZE} accounts per page`} icon={Search} tone="violet" />
      </div>

      <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
        <div className="border-b border-border/70 bg-gradient-to-r from-brand-soft/35 via-card to-card px-4 py-4 sm:px-5">
          <div className="mb-3">
            <h2 className="text-[16px] font-semibold text-foreground">Search the directory</h2>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">Search names or IDs, or switch to an exact email or IP lookup.</p>
          </div>
          <form className="grid gap-2 sm:grid-cols-[190px_minmax(0,1fr)_auto_auto]" onSubmit={searchUsers}>
            <SelectInput
              aria-label="Search users by"
              value={mode}
              onChange={(event) => setMode(event.target.value as SearchMode)}
            >
              <option value="q">Name or user ID</option>
              <option value="user_id">Exact user ID</option>
              <option value="email">Email address</option>
              <option value="last_active_ip">Last active IP</option>
            </SelectInput>
            <Input
              value={queryDraft}
              onChange={(event) => setQueryDraft(event.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
            />
            <Button type="submit" disabled={loading}>
              <Search /> Search
            </Button>
            {applied.query ? (
              <Button type="button" variant="outline" onClick={clearSearch}>
                Clear
              </Button>
            ) : null}
          </form>
        </div>

        {error ? (
          <div className="p-4"><InlineAlert tone="danger" title="Could not load users">{error}</InlineAlert></div>
        ) : null}
        {loading && !data ? <TableSkeleton rows={6} columns={4} /> : null}
        {!loading && !error && records.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-muted text-muted-foreground"><Users className="h-5 w-5" /></span>
            <h3 className="mt-3 text-[15px] font-semibold text-foreground">No users found</h3>
            <p className="mt-1 text-[13.5px] text-muted-foreground">Try a different search or clear the current filter.</p>
          </div>
        ) : null}

        {records.length ? (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] text-left">
                <thead className="bg-muted/25">
                  <tr className="border-b border-border/70">
                    <th className="h-10 px-4 text-[12px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Account</th>
                    <th className="h-10 px-4 text-[12px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Email</th>
                    <th className="h-10 px-4 text-[12px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Status</th>
                    <th className="h-10 px-4 text-[12px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Last active</th>
                    <th className="w-28 px-4 text-right text-[12px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {records.map((record, index) => {
                    const id = String(record.id ?? record.user_id ?? index);
                    const name = displayName(record);
                    const username = String(record.username ?? "unknown");
                    const status = statusFor(record);
                    return (
                      <tr key={id} className="group transition-colors hover:bg-muted/25">
                        <td className="px-4 py-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <Avatar name={name} size="md" tone={record.bot === true ? "violet" : "brand"} />
                            <div className="min-w-0">
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="truncate text-[14.5px] font-semibold text-foreground">{name}</span>
                                {record.bot === true ? <Pill tone="violet">Bot</Pill> : null}
                                {record.system === true ? <Pill tone="neutral">System</Pill> : null}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
                                <span className="truncate">@{username}{record.discriminator ? `#${String(record.discriminator).padStart(4, "0")}` : ""}</span>
                                <span aria-hidden="true">·</span>
                                <CopyButton value={id} label="Copy user ID" />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="max-w-[250px] px-4 py-3">
                          {typeof record.email === "string" && record.email ? (
                            <div className="flex min-w-0 items-center gap-2">
                              <Mail className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate text-[13.5px] text-foreground" title={record.email}>{record.email}</span>
                              {record.email_verified === true ? <Pill tone="mint">Verified</Pill> : null}
                            </div>
                          ) : <span className="text-[13.5px] text-muted-foreground">Not available</span>}
                        </td>
                        <td className="px-4 py-3"><Pill tone={status.tone} dot>{status.label}</Pill></td>
                        <td className="px-4 py-3 text-[13.5px] text-muted-foreground">
                          {record.last_active_at ? <RelativeTime value={record.last_active_at} /> : "No activity recorded"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button asChild size="sm" variant="ghost" className="text-brand hover:bg-brand-soft/45">
                            <Link to={`/users/${encodeURIComponent(id)}` as never}>Open <ChevronRight /></Link>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-border/60 md:hidden">
              {records.map((record, index) => {
                const id = String(record.id ?? record.user_id ?? index);
                const name = displayName(record);
                const status = statusFor(record);
                return (
                  <article key={id} className="space-y-3 p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={name} size="md" tone={record.bot === true ? "violet" : "brand"} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14.5px] font-semibold text-foreground">{name}</p>
                        <p className="truncate text-[13px] text-muted-foreground">@{String(record.username ?? "unknown")}</p>
                      </div>
                      <Pill tone={status.tone} dot>{status.label}</Pill>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[13px]">
                      <div className="min-w-0"><p className="text-muted-foreground">Email</p><p className="mt-0.5 break-words text-foreground">{String(record.email ?? "Not available")}</p></div>
                      <div><p className="text-muted-foreground">Last active</p><p className="mt-0.5 text-foreground">{record.last_active_at ? <RelativeTime value={record.last_active_at} /> : "No activity"}</p></div>
                    </div>
                    <div className="flex items-center justify-between border-t border-border/60 pt-2">
                      <CopyButton value={id} label="Copy user ID" />
                      <Button asChild size="sm" variant="outline"><Link to={`/users/${encodeURIComponent(id)}` as never}>Open profile <ChevronRight /></Link></Button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/10 px-4 py-3">
          <p className="text-[13px] text-muted-foreground">
            Showing <span className="font-medium text-foreground">{firstResult}–{lastResult}</span> of <span className="font-medium text-foreground">{total.toLocaleString()}</span> accounts
          </p>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page === 0 || loading} onClick={() => setPage((value) => Math.max(0, value - 1))}>
              <ChevronLeft /> Previous
            </Button>
            <span className="min-w-[58px] text-center font-mono text-[12.5px] text-muted-foreground">{page + 1} / {pages}</span>
            <Button size="sm" variant="outline" disabled={loading || (page + 1) * PAGE_SIZE >= total} onClick={() => setPage((value) => value + 1)}>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
