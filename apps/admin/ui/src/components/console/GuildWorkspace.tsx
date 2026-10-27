import {
  Archive,
  Ban,
  CalendarDays,
  Database,
  Flame,
  Hash,
  Image,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Smile,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminActionForm, AdminApiTablePage, type AdminRecord } from "@/components/console/AdminApiPage";
import { GUILD_FEATURE_OPTIONS } from "@/components/console/admin-options";
import { confirmAction } from "@/components/console/confirm";
import { ToggleGrid } from "@/components/console/controls";
import { MODERATION_BASIS_FIELDS, buildModerationBasis } from "@/components/console/moderation-form";
import { InlineAlert, Panel, Pill } from "@/components/console/primitives";
import { StructuredData } from "@/components/console/StructuredData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAdminApiErrorMessage, useAdminMutation } from "@/lib/use-admin-api";

function FeatureTogglePanel({
  current,
  endpoint,
  reload,
}: {
  current: unknown;
  endpoint: string;
  reload: () => void;
}) {
  const initial = useMemo(() => {
    const values = Array.isArray(current) ? current.map((entry) => String(entry)) : [];
    return new Set(values);
  }, [current]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  const [auditReason, setAuditReason] = useState("");
  const { pending, run } = useAdminMutation();

  useEffect(() => {
    setSelected(new Set(initial));
  }, [initial]);

  const added = GUILD_FEATURE_OPTIONS.filter(
    (feature) => selected.has(feature) && !initial.has(feature),
  );
  const removed = GUILD_FEATURE_OPTIONS.filter(
    (feature) => !selected.has(feature) && initial.has(feature),
  );
  const changed = added.length + removed.length > 0;

  async function save() {
    if (!changed) {
      toast.info("No feature changes to save.");
      return;
    }
    if (!auditReason.trim()) {
      toast.error("Add an audit reason before changing guild features.");
      return;
    }
    try {
      await run(
        "PATCH",
        endpoint,
        { add_features: added, remove_features: removed },
        auditReason,
      );
      toast.success("Guild features updated", {
        description: `${added.length} enabled · ${removed.length} disabled`,
      });
      setAuditReason("");
      reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  return (
    <Panel
      title="Guild features"
      subtitle="Switch premium and platform capabilities on or off. Only the changed features are sent."
      icon={Sparkles}
      action={
        <Pill tone={selected.size ? "brand" : "neutral"} dot>
          {selected.size} on
        </Pill>
      }
      padded
    >
      <ToggleGrid
        options={[...GUILD_FEATURE_OPTIONS]}
        values={[...selected]}
        columns={3}
        maxHeight="19rem"
        onChange={(next) => setSelected(new Set(next))}
      />
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="grid min-w-[180px] flex-1 gap-1">
          <span className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            Audit reason
          </span>
          <Input
            value={auditReason}
            onChange={(event) => setAuditReason(event.target.value)}
            placeholder="Why are these features changing?"
          />
        </label>
        <Button size="sm" onClick={() => void save()} disabled={pending || !changed}>
          {pending ? "Saving…" : "Save feature changes"}
        </Button>
        {changed ? (
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(initial))}>
            Reset
          </Button>
        ) : null}
      </div>
      {changed ? (
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          {added.length} to enable · {removed.length} to disable.
        </p>
      ) : null}
    </Panel>
  );
}

function GuildOperations({ endpoint, reload }: { endpoint: string; reload: () => void }) {
  const { pending, run } = useAdminMutation();

  async function operate(operation: "reloads" | "shutdowns") {
    if (operation === "shutdowns") {
      const confirmed = await confirmAction({
        title: "Shut down guild",
        description: "This disconnects every member from the guild and affects live sessions.",
        confirmLabel: "Shut down guild",
        tone: "danger",
      });
      if (!confirmed) return;
    }
    try {
      await run("POST", `${endpoint}/${operation}`);
      toast.success(
        operation === "reloads" ? "Guild reload requested" : "Guild shutdown requested",
      );
      reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  return (
    <Panel title="Live operations" subtitle="Apply changes to the running guild process" icon={RefreshCw} padded>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={pending} onClick={() => void operate("reloads")}>
          <RefreshCw className="h-3 w-3" /> Reload guild
        </Button>
        <Button variant="destructive" disabled={pending} onClick={() => void operate("shutdowns")}>
          <Flame className="h-3 w-3" /> Shut down guild
        </Button>
      </div>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
        Reloading re-fetches guild settings. Shutting down disconnects connected members and should be
        used only when the guild is unavailable or compromised.
      </p>
    </Panel>
  );
}

export function GuildWorkspace({
  record,
  endpoint,
  reload,
}: {
  record: AdminRecord;
  endpoint: string;
  reload: () => void;
}) {
  const guildId = encodeURIComponent(String(record.id ?? ""));
  const featureCount = Array.isArray(record.features) ? record.features.length : 0;

  return (
    <div className="space-y-3">
      <Tabs defaultValue="overview" className="min-w-0">
        <TabsList className="no-scrollbar h-9 w-full justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5">
          {[
            ["overview", "Overview"],
            ["settings", "Settings"],
            ["moderation", "Moderation"],
            ["features", "Features"],
            ["content", "Content"],
            ["related", "Related records"],
          ].map(([value, label]) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-8 shrink-0 rounded-md px-2.5 text-[14px] data-[state=active]:bg-card data-[state=active]:shadow-card"
            >
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="mt-3 space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-border/80 bg-card p-3 shadow-card">
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Community
              </p>
              <p className="mt-2 text-[21px] font-semibold tabular-nums">
                {typeof record.member_count === "number" ? record.member_count.toLocaleString() : "—"}
              </p>
              <p className="text-[13px] text-muted-foreground">members</p>
            </div>
            <div className="rounded-xl border border-border/80 bg-card p-3 shadow-card">
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Features
              </p>
              <p className="mt-2 text-[21px] font-semibold tabular-nums">{featureCount}</p>
              <p className="text-[13px] text-muted-foreground">enabled capabilities</p>
            </div>
            <div className="rounded-xl border border-border/80 bg-card p-3 shadow-card">
              <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                Content state
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Pill tone={record.nsfw === true ? "rose" : "mint"} dot>
                  {record.nsfw === true ? "Adult content" : "Safe for all"}
                </Pill>
                <Pill tone="neutral">
                  Owner {String(record.owner_username ?? record.owner_id ?? "unknown")}
                </Pill>
              </div>
            </div>
          </div>
          <GuildOperations endpoint={endpoint} reload={reload} />
          <Panel title="Guild record" subtitle="Complete payload returned by the admin API" padded>
            <StructuredData value={record} plain />
          </Panel>
        </TabsContent>

        <TabsContent value="settings" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <AdminActionForm
              title="Update guild settings"
              icon={Settings2}
              endpoint={endpoint}
              method="PATCH"
              submitLabel="Save guild settings"
              onSuccess={reload}
              fields={[
                { name: "name", label: "Name" },
                { name: "nsfw", label: "Adult content", type: "switch" },
                {
                  name: "content_warning_level",
                  label: "Content warning level",
                  type: "select",
                  options: ["0", "1"],
                  optionLabels: { "0": "Inherit", "1": "Show a content warning" },
                },
                { name: "content_warning_text", label: "Content warning text" },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({
                ...(values.name ? { name: values.name } : {}),
                ...(values.nsfw !== undefined ? { nsfw: values.nsfw === "true" } : {}),
                ...(values.content_warning_level !== undefined
                  ? { content_warning_level: Number(values.content_warning_level) }
                  : {}),
                ...(values.content_warning_text !== undefined
                  ? { content_warning_text: values.content_warning_text || null }
                  : {}),
              })}
            />
            <AdminActionForm
              title="Update vanity URL"
              icon={Hash}
              endpoint={endpoint}
              method="PATCH"
              submitLabel="Save vanity URL"
              onSuccess={reload}
              fields={[
                { name: "vanity_url_code", label: "Vanity URL code (leave blank to remove)" },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ vanity_url_code: values.vanity_url_code.trim() || null })}
            />
            <AdminActionForm
              title="Create guild archive"
              icon={Archive}
              endpoint={`${endpoint}/archives`}
              submitLabel="Queue archive"
              onSuccess={reload}
              fields={[
                {
                  name: "include_attachments",
                  label: "Include attachments",
                  type: "switch",
                  defaultValue: "false",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ include_attachments: values.include_attachments === "true" })}
            />
          </div>
        </TabsContent>

        <TabsContent value="moderation" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <AdminActionForm
              title="Add a member"
              icon={UserPlus}
              endpoint={(values) => `${endpoint}/members/${encodeURIComponent(values.user_id)}`}
              method="PUT"
              submitLabel="Add member"
              onSuccess={reload}
              fields={[
                { name: "user_id", label: "User ID", required: true },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={() => undefined}
            />
            <AdminActionForm
              title="Ban a member"
              icon={Ban}
              tone="rose"
              submitTone="danger"
              endpoint={(values) => `${endpoint}/bans/${encodeURIComponent(values.user_id)}`}
              method="PUT"
              submitLabel="Ban member"
              onSuccess={reload}
              fields={[
                { name: "user_id", label: "User ID", required: true },
                { name: "reason", label: "Reason" },
                { name: "ban_duration_seconds", label: "Duration in seconds (optional)", type: "number" },
                { name: "delete_message_days", label: "Delete messages from past days", type: "number" },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({
                reason: values.reason || undefined,
                ...(values.ban_duration_seconds
                  ? { ban_duration_seconds: Number(values.ban_duration_seconds) }
                  : {}),
                ...(values.delete_message_days
                  ? { delete_message_days: Number(values.delete_message_days) }
                  : {}),
              })}
              confirm="Ban this user from the guild?"
            />
            <AdminActionForm
              title="Kick a member"
              icon={Users}
              endpoint={(values) => `${endpoint}/members/${encodeURIComponent(values.user_id)}`}
              method="DELETE"
              submitLabel="Kick member"
              onSuccess={reload}
              fields={[
                { name: "user_id", label: "User ID", required: true },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={() => undefined}
              confirm="Remove this user from the guild?"
            />
            <AdminActionForm
              title="Transfer guild ownership"
              icon={ShieldCheck}
              tone="ember"
              endpoint={endpoint}
              method="PATCH"
              submitLabel="Transfer ownership"
              onSuccess={reload}
              fields={[
                { name: "new_owner_id", label: "New owner user ID", required: true },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({ new_owner_id: values.new_owner_id })}
              confirm="Transfer ownership of this guild?"
            />
            <AdminActionForm
              title="Purge guild assets"
              icon={Image}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/assets`}
              method="DELETE"
              submitLabel="Purge assets"
              onSuccess={reload}
              fields={[
                {
                  name: "ids",
                  label: "Asset IDs",
                  type: "textarea",
                  placeholder: "Enter one ID per line",
                  required: true,
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({
                ids: values.ids
                  .split(/[\n,]/)
                  .map((value) => value.trim())
                  .filter(Boolean),
              })}
              confirm="Purge the selected guild assets?"
            />
            <AdminActionForm
              title="Delete guild"
              icon={Trash2}
              tone="rose"
              submitTone="danger"
              endpoint={endpoint}
              method="DELETE"
              submitLabel="Delete guild"
              onSuccess={reload}
              fields={[
                ...MODERATION_BASIS_FIELDS.map((field) =>
                  field.name === "basis_type"
                    ? { ...field, options: ["holder_request", "enforcement"] }
                    : field,
                ),
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({ basis: buildModerationBasis(values) })}
              confirm="Delete this guild? This operation cannot be undone."
            />
          </div>
        </TabsContent>

        <TabsContent value="features" className="mt-3">
          <FeatureTogglePanel current={record.features} endpoint={endpoint} reload={reload} />
        </TabsContent>

        <TabsContent value="content" className="mt-3 space-y-2">
          <AdminApiTablePage
            embedded
            title="Threads"
            description="Guild threads returned by the admin API."
            endpoint={`${endpoint}/threads`}
            recordsKey="threads"
            columns={[
              { key: "id", label: "Thread ID" },
              { key: "name", label: "Name" },
              { key: "type", label: "Type" },
            ]}
            icon={Hash}
          />
          <div className="grid gap-2 md:grid-cols-2">
            <AdminApiTablePage
              embedded
              title="Emojis"
              description="Custom emojis available in this guild."
              endpoint={`${endpoint}/emojis`}
              recordsKey="emojis"
              columns={[
                { key: "id", label: "Emoji ID" },
                { key: "name", label: "Name" },
                { key: "animated", label: "Animated" },
              ]}
              icon={Smile}
            />
            <AdminApiTablePage
              embedded
              title="Stickers"
              description="Custom stickers available in this guild."
              endpoint={`${endpoint}/stickers`}
              recordsKey="stickers"
              columns={[
                { key: "id", label: "Sticker ID" },
                { key: "name", label: "Name" },
                { key: "format_type", label: "Format" },
              ]}
              icon={Image}
            />
          </div>
          <AdminApiTablePage
            embedded
            title="Guild audit log"
            description="Recent changes recorded for this guild."
            endpoint={`${endpoint}/audit-logs?limit=50`}
            recordsKey="audit_log_entries"
            columns={[
              { key: "action_type", label: "Action" },
              { key: "user_id", label: "Actor" },
              { key: "target_id", label: "Target" },
              { key: "reason", label: "Reason" },
            ]}
          />
        </TabsContent>

        <TabsContent value="related" className="mt-3 space-y-2">
          <AdminApiTablePage
            embedded
            title="Members"
            description="Guild members returned by the admin API."
            endpoint={`${endpoint}/members?limit=100&offset=0`}
            recordsKey="members"
            columns={[
              { key: "user", label: "User" },
              { key: "nick", label: "Nickname" },
              { key: "joined_at", label: "Joined" },
            ]}
            rowActions={[
              {
                label: "Remove",
                method: "DELETE",
                endpoint: (item) =>
                  `${endpoint}/members/${encodeURIComponent(
                    String((item.user as Record<string, unknown> | undefined)?.id ?? item.user_id),
                  )}`,
                confirm: "Remove this member from the guild?",
              },
            ]}
            icon={Users}
          />
          <div className="grid gap-2 md:grid-cols-2">
            <AdminApiTablePage
              embedded
              title="Applications"
              description="OAuth applications whose bots belong to this guild."
              endpoint={`/applications?guild_id=${guildId}`}
              recordsKey="applications"
              columns={[
                { key: "id", label: "Application ID" },
                { key: "name", label: "Name" },
                { key: "owner_username", label: "Owner" },
                { key: "bot_username", label: "Bot" },
              ]}
              detailPath={(item) => `/applications/${encodeURIComponent(String(item.id))}`}
              icon={Database}
            />
            <AdminApiTablePage
              embedded
              title="Archives"
              description="Archive requests for this guild."
              endpoint={`/archives?subject_type=guild&subject_id=${guildId}&include_expired=false`}
              recordsKey="archives"
              columns={[
                { key: "archive_id", label: "Archive ID" },
                { key: "requested_at", label: "Requested" },
                { key: "status", label: "Status" },
                { key: "progress_percent", label: "Progress" },
              ]}
              icon={Archive}
            />
          </div>
          <AdminApiTablePage
            embedded
            title="Reports about this guild"
            description="Reports filed about this guild."
            endpoint={`/reports?reported_guild_id=${guildId}`}
            recordsKey="reports"
            columns={[
              { key: "report_id", label: "Report ID" },
              { key: "reported_at", label: "Reported at" },
              { key: "reporter_username", label: "Reporter" },
              { key: "category", label: "Category" },
              { key: "status", label: "Status" },
            ]}
            pagination={{ pageSize: 25 }}
            detailPath={(item) => `/reports/${encodeURIComponent(String(item.report_id))}`}
          />
          <AdminApiTablePage
            embedded
            title="Admin audit logs"
            description="Administrative write actions recorded against this guild."
            endpoint={`/audit-logs?target_id=${guildId}&target_type=guild&access=write`}
            recordsKey="logs"
            columns={[
              { key: "created_at", label: "Time" },
              { key: "admin_user_id", label: "Admin" },
              { key: "action", label: "Action" },
              { key: "audit_log_reason", label: "Reason" },
            ]}
            pagination={{ pageSize: 50 }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
