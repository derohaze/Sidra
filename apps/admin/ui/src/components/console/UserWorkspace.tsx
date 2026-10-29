import {
  AlertTriangle,
  Archive,
  Ban,
  Bot,
  Braces,
  CalendarDays,
  Crown,
  Database,
  Flag,
  KeyRound,
  Link2,
  Mail,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminActionForm, AdminApiTablePage, type AdminRecord } from "@/components/console/AdminApiPage";
import {
  PREMIUM_FLAG_OPTIONS,
  PREMIUM_FLAG_DESCRIPTIONS,
  USER_FLAG_LABELS,
  USER_FLAG_DESCRIPTIONS,
  USER_FLAG_VALUES,
} from "@/components/console/admin-options";
import { confirmAction } from "@/components/console/confirm";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ENFORCEMENT_DECISION_FIELDS,
  MODERATION_BASIS_FIELDS,
  buildEnforcementDecision,
  buildModerationBasis,
  splitFormList,
} from "@/components/console/moderation-form";
import { ToggleGrid } from "@/components/console/controls";
import { InlineAlert, Panel, Pill, RelativeTime } from "@/components/console/primitives";
import { StructuredData } from "@/components/console/StructuredData";
import {
  getAdminApiErrorMessage,
  useAdminApi,
  useAdminMutation,
} from "@/lib/use-admin-api";
import { cn } from "@/lib/utils";
import { canTogglePremiumFlag, canToggleUserFlag, encodePremiumFlagChanges } from "@/lib/admin-values";

function splitIds(value = "") {
  return value
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function flagSet(flags: unknown) {
  const selected = new Set<string>();
  try {
    const mask = BigInt(String(flags ?? 0));
    for (const [value] of [...USER_FLAG_VALUES.map((entry) => [entry]), ...PREMIUM_FLAG_OPTIONS.map(([entry]) => [entry])]) {
      if (value && (mask & BigInt(value)) === BigInt(value)) selected.add(value);
    }
  } catch {
    // Ignore malformed masks returned by an older backend.
  }
  return selected;
}

const USER_FLAG_HELP: Record<string, string> = {
  ...USER_FLAG_DESCRIPTIONS,
  "1": "Marks this as a Sidra staff account and shows its Staff profile badge. Admin permissions are managed separately.",
  "4": "Marks this account as a partner and shows the Partner profile badge.",
  "8": "Marks this account as a bug hunter and shows the Bug Hunter profile badge.",
  "8589934592": "Raises the account's global request limits. It reduces throttling but does not bypass limits entirely.",
  "16": "Lets a friendly bot accept incoming friend requests automatically.",
  "32": "Makes a friendly bot hold friend requests for manual approval.",
  "64": "Marks this account for spam enforcement. Use Moderation so the decision and notice are recorded before setting or clearing it.",
  "128": "Hides profile details from other users. Admins can still review the account.",
  "17179869184": "Marks the account as deleted. Use the account deletion workflow to change this state.",
  "68719476736": "Records that the user requested account deletion. The deletion workflow manages this lifecycle state.",
  "274877906944": "Disables sign-in and account access. Suspension workflows own this flag.",
  "549755813888": "Internal lifecycle marker set after the user's first session; the platform normally manages it automatically.",
  "140737488355328": "Exempts this account from request rate limits. This is broader than the elevated rate limit flag.",
  "281474976710656": "Blocks the account from filing reports. Enforcement decisions own this flag.",
  "562949953421312": "Records that the account passed the age check for not-underage access. Change it only after verification.",
  "1125899906842624": "Applies the platform's account limitations to this user. Use the moderation workflow to change it.",
  "2251799813685248": "Hides the premium onboarding prompt after the user dismisses it.",
  "9007199254740992": "Marks this account for app-store review flows and reviewer access.",
  "144115188075855872": "Hides the public Staff marker without removing the account's staff status.",
  "1152921504606846976": "Records adult age verification through the supported verification flow.",
  "4611686018427387904": "Permanently exempts this account from account limitation checks.",
};

const PREMIUM_FLAG_HELP: Record<string, string> = {
  ...PREMIUM_FLAG_DESCRIPTIONS,
  "1": "Marks premium accounts whose legacy username discriminator is tracked by the platform.",
  "2": "Hides the premium badge, its date, and its lifetime sequence from the user's profile.",
  "4": "Shows a masked subscription-style badge for a lifetime premium account.",
  "8": "Hides the date when the user became premium.",
  "16": "Hides the lifetime premium sequence number.",
  "32": "Records that expired premium member perks have already been sanitized.",
  "64": "Blocks premium purchases. Use the purchase enforcement workflow to enable this restriction.",
  "128": "Forces premium entitlement on for this account regardless of its subscription state.",
  "256": "Disables premium entitlements and perks, even when the account has premium status.",
};

function ToggleFlagPanel({
  title,
  description,
  endpoint,
  current,
  options,
  optionLabels,
  optionDescriptions,
  reload,
  icon,
  canToggle = () => true,
  serializeChanges,
}: {
  title: string;
  description: string;
  endpoint: string;
  current: unknown;
  options: string[];
  optionLabels?: Record<string, string>;
  optionDescriptions?: Record<string, string>;
  reload: () => void;
  icon: typeof Flag;
  canToggle: (flag: string, enabled: boolean) => boolean;
  serializeChanges?: (added: string[], removed: string[]) => { add_flags: unknown[]; remove_flags: unknown[] };
}) {
  const initial = useMemo(() => {
    const set = flagSet(current);
    return new Set(options.filter((value) => set.has(value)));
  }, [current, options]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  const { pending, run } = useAdminMutation();

  useEffect(() => {
    setSelected(new Set(initial));
  }, [initial]);

  const added = options.filter((value) => selected.has(value) && !initial.has(value));
  const removed = options.filter((value) => !selected.has(value) && initial.has(value));
  const changed = added.length + removed.length > 0;
  const disabledOptions = options.filter((value) => !canToggle(value, initial.has(value)));

  async function save() {
    if (!changed) {
      toast.info("No flag changes to save.");
      return;
    }
    try {
      await run(
        "PATCH",
        endpoint,
        {
          ...(serializeChanges?.(added, removed) ?? { add_flags: added, remove_flags: removed }),
        },
      );
      toast.success(`${title} updated`, {
        description: `${added.length} turned on · ${removed.length} turned off`,
      });
      reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  return (
    <Panel
      title={title}
      subtitle={description}
      icon={icon}
      tone="brand"
      action={
        <Pill tone={selected.size ? "brand" : "neutral"} dot>
          {selected.size} on
        </Pill>
      }
      padded
    >
      <ToggleGrid
        options={options}
        optionLabels={optionLabels}
        optionDescriptions={optionDescriptions}
        values={[...selected]}
        columns={2}
        maxHeight="34rem"
        disabledOptions={disabledOptions}
        onChange={(next) => setSelected(new Set(next))}
      />
      {disabledOptions.length ? (
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          Locked flags are controlled by their moderation or purchase workflow; their descriptions explain where to change them.
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => void save()} disabled={pending || !changed}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        {changed ? (
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set(initial))} disabled={pending}>
            Reset
          </Button>
        ) : null}
      </div>
      {changed ? (
        <p className="mt-1.5 text-[13px] text-muted-foreground">
          {added.length} to enable · {removed.length} to disable. Unchanged flags are left alone.
        </p>
      ) : null}
    </Panel>
  );
}

function JsonPanel({ title, endpoint }: { title: string; endpoint: string }) {
  const { data, error, loading, reload } = useAdminApi<unknown>(endpoint);
  return (
    <Panel
      title={title}
      action={
        <Button size="xs" variant="ghost" onClick={reload} disabled={loading}>
          <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} /> Refresh
        </Button>
      }
      padded
    >
      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {loading && !data ? <p className="text-[14px] text-muted-foreground">Loading…</p> : null}
      {data !== undefined ? <StructuredData value={data} plain /> : null}
    </Panel>
  );
}

export function UserWorkspace({
  record,
  endpoint,
  reload,
}: {
  record: AdminRecord;
  endpoint: string;
  reload: () => void;
}) {
  const [tab, setTab] = useState("overview");
  const flags = record.flags;
  const premiumFlags = record.premium_flags;
  const activeFlags = useMemo(() => flagSet(flags), [flags]);
  const hasMfa = record.has_totp === true;
  const emailVerified = record.email_verified === true;
  const premiumFlagValues = useMemo(
    () => PREMIUM_FLAG_OPTIONS.map(([value]) => value),
    [],
  );
  const premiumFlagLabels = useMemo(() => Object.fromEntries(PREMIUM_FLAG_OPTIONS), []);
  const recordId = String(record.id ?? record.user_id ?? "");
  const accountStatus = record.temp_banned_until
    ? { label: "Suspended", tone: "rose" as const }
    : activeFlags.has("17179869184")
      ? { label: "Deleted", tone: "rose" as const }
      : activeFlags.has("68719476736")
        ? { label: "Self-deleted", tone: "rose" as const }
        : record.pending_deletion_at
          ? { label: "Deletion scheduled", tone: "ember" as const }
          : activeFlags.has("274877906944")
            ? { label: "Disabled", tone: "ember" as const }
            : activeFlags.has("1125899906842624")
              ? { label: "Limited", tone: "ember" as const }
              : { label: "Active", tone: "mint" as const };

  return (
    <div className="space-y-3">
      <Tabs value={tab} onValueChange={setTab} className="min-w-0">
        <TabsList className="no-scrollbar h-9 w-full justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5">
          {[
            ["overview", "Overview"],
            ["account", "Account"],
            ["moderation", "Moderation"],
            ["security", "Security"],
            ["flags", "Flags"],
            ["data", "Data & relationships"],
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
          <div className="grid gap-3 xl:grid-cols-[1.25fr_1fr]">
            <Panel title="Profile details" subtitle="Identity and contact information" icon={UserRound} padded>
              <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                {[
                  ["Username", `@${String(record.username ?? "—")}`],
                  ["Display name", String(record.global_name ?? "Not set")],
                  ["Email", typeof record.email === "string" && record.email ? record.email : "Restricted or not set"],
                  ["User ID", recordId || "—"],
                  ["Locale", String(record.locale ?? "Not set")],
                  ["Last active", record.last_active_at ? <RelativeTime value={record.last_active_at} /> : "No activity recorded"],
                ].map(([label, value]) => (
                  <div key={String(label)} className="min-w-0">
                    <dt className="text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words text-[14px] font-medium text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
            </Panel>

            <Panel title="Account security" subtitle="Sign-in and verification status" icon={ShieldCheck} padded>
              <div className="flex flex-wrap gap-1.5">
                <Pill tone={emailVerified ? "mint" : "ember"} dot>{emailVerified ? "Email verified" : "Email unverified"}</Pill>
                <Pill tone={hasMfa ? "mint" : "neutral"} dot>{hasMfa ? "MFA enabled" : "MFA off"}</Pill>
                <Pill tone={record.has_password === true ? "mint" : "neutral"} dot>
                  {record.has_password === true ? "Password set" : "No password"}
                </Pill>
                <Pill tone={record.claimed === true ? "brand" : "neutral"}>
                  {record.claimed === true ? "Claimed account" : "Unclaimed account"}
                </Pill>
                <Pill tone={record.bot === true ? "brand" : "neutral"}>{record.bot === true ? "Bot" : "Human"}</Pill>
                {record.system === true ? <Pill tone="violet">System account</Pill> : null}
              </div>
              <p className="mt-3 text-[13.5px] text-muted-foreground">
                {Array.isArray(record.authenticator_types) ? record.authenticator_types.length : 0} authenticator methods configured.
              </p>
            </Panel>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <Panel title="Moderation" icon={AlertTriangle} padded>
              <div className="space-y-2 text-[13.5px]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Account state</span>
                  <Pill tone={accountStatus.tone} dot>{accountStatus.label}</Pill>
                </div>
                <p><span className="text-muted-foreground">Suspended until:</span> {String(record.temp_banned_until ?? "—")}</p>
                <p><span className="text-muted-foreground">Deletion scheduled:</span> {String(record.pending_deletion_at ?? "—")}</p>
                <p className="break-all"><span className="text-muted-foreground">Decision:</span> {String(record.enforcement_decision_id ?? "—")}</p>
              </div>
            </Panel>
            <Panel title="Premium" icon={Crown} padded>
              <p className="text-[15px] font-semibold text-foreground">
                {record.premium_type === 2 ? "Lifetime" : record.premium_type === 1 ? "Subscription" : "No premium"}
              </p>
              <p className="mt-1 text-[13.5px] text-muted-foreground">
                {record.premium_since ? <>Since <RelativeTime value={record.premium_since} /></> : "No active premium start date"}
              </p>
              {record.premium_until ? <p className="mt-1 text-[13.5px] text-muted-foreground">Ends {String(record.premium_until)}</p> : null}
            </Panel>
            <Panel title="Admin access" icon={KeyRound} padded>
              <p className="text-[15px] font-semibold text-foreground">
                {Array.isArray(record.acls) ? record.acls.length : 0} permissions
              </p>
              <p className="mt-1 text-[13.5px] text-muted-foreground">
                {Array.isArray(record.traits) ? record.traits.length : 0} account traits
              </p>
              <p className="mt-1 text-[13.5px] text-muted-foreground">
                {USER_FLAG_VALUES.filter((value) => activeFlags.has(value)).length} account flags enabled
              </p>
            </Panel>
          </div>

          <details className="rounded-xl border border-border/80 bg-card shadow-card">
            <summary className="cursor-pointer px-4 py-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground">
              View raw API record
            </summary>
            <div className="border-t border-border/70 p-4"><StructuredData value={record} plain /></div>
          </details>
        </TabsContent>

        <TabsContent value="account" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <AdminActionForm
              title="Update username"
              icon={Pencil}
              endpoint={`${endpoint}/username`}
              method="PATCH"
              submitLabel="Update username"
              onSuccess={reload}
              fields={[
                { name: "username", label: "Username", required: true },
                { name: "discriminator", label: "Legacy discriminator" },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({
                username: values.username,
                discriminator: values.discriminator || undefined,
              })}
            />
            <AdminActionForm
              title="Update email"
              icon={Mail}
              endpoint={`${endpoint}/email`}
              method="PATCH"
              submitLabel="Update email"
              onSuccess={reload}
              fields={[
                { name: "email", label: "New email address", required: true },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ email: values.email })}
            />
            <AdminActionForm
              title="Set date of birth"
              icon={CalendarDays}
              endpoint={`${endpoint}/date-of-birth`}
              method="PATCH"
              submitLabel="Update date of birth"
              onSuccess={reload}
              fields={[
                { name: "date_of_birth", label: "Date (YYYY-MM-DD)", required: true },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ date_of_birth: values.date_of_birth })}
            />
            <AdminActionForm
              title="Account traits"
              icon={Braces}
              endpoint={`${endpoint}/traits`}
              method="PUT"
              submitLabel="Save traits"
              onSuccess={reload}
              fields={[
                {
                  name: "traits",
                  label: "Account traits",
                  type: "textarea",
                  placeholder: "Enter one trait per line",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ traits: splitFormList(values.traits ?? "") })}
            />
            <AdminActionForm
              title="Admin permissions"
              icon={ShieldCheck}
              endpoint={`${endpoint}/acls`}
              method="PUT"
              submitLabel="Save ACLs"
              onSuccess={reload}
              fields={[
                {
                  name: "acls",
                  label: "Admin permissions",
                  type: "textarea",
                  placeholder: "Enter one permission per line",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ acls: splitFormList(values.acls ?? "") })}
            />
            <AdminActionForm
              title="Clear profile fields"
              icon={Trash2}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/profile-fields`}
              method="DELETE"
              submitLabel="Clear fields"
              onSuccess={reload}
              fields={[
                {
                  name: "fields",
                  label: "Fields to clear",
                  type: "toggles",
                  options: ["avatar", "banner", "bio", "pronouns", "global_name"],
                  optionLabels: {
                    avatar: "Profile photo",
                    banner: "Profile banner",
                    bio: "Biography",
                    pronouns: "Pronouns",
                    global_name: "Display name",
                  },
                  required: true,
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({
                fields: splitFormList(values.fields),
                basis: { type: "housekeeping" },
              })}
              confirm="Clear the selected profile fields for this user?"
            />
            <AdminActionForm
              title="System account status"
              icon={Bot}
              endpoint={`${endpoint}/system-status`}
              method="PUT"
              submitLabel="Update system status"
              onSuccess={reload}
              fields={[
                {
                  name: "system",
                  label: "System account",
                  type: "switch",
                  defaultValue: record.system === true ? "true" : "false",
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({ system: values.system === "true" })}
            />
            <AdminActionForm
              title="Bot account status"
              icon={Bot}
              endpoint={`${endpoint}/bot-status`}
              method="PUT"
              submitLabel="Update bot status"
              onSuccess={reload}
              fields={[
                {
                  name: "bot",
                  label: "Bot account",
                  type: "switch",
                  defaultValue: record.bot === true ? "true" : "false",
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({ bot: values.bot === "true" })}
            />
          </div>
        </TabsContent>

        <TabsContent value="moderation" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <AdminActionForm
              title="Issue warning"
              icon={AlertTriangle}
              tone="ember"
              endpoint={`${endpoint}/warnings`}
              submitLabel="Issue warning"
              onSuccess={reload}
              fields={[
                { name: "reason_code", label: "Reason code", type: "number", required: true },
                { name: "statement", label: "Decision statement", type: "textarea", required: true },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({
                decision: {
                  reason_code: Number(values.reason_code),
                  source: "own_review",
                  automation: "none",
                  statement: values.statement,
                },
              })}
            />
            <AdminActionForm
              title="Suspend account"
              icon={Ban}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/ban`}
              method="PUT"
              submitLabel="Apply suspension"
              onSuccess={reload}
              fields={[
                {
                  name: "duration_hours",
                  label: "Duration in hours (0 is permanent)",
                  type: "number",
                  required: true,
                },
                { name: "reason_code", label: "Reason code", type: "number", required: true },
                { name: "statement", label: "Decision statement", type: "textarea", required: true },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({
                duration_hours: Number(values.duration_hours),
                decision: {
                  reason_code: Number(values.reason_code),
                  source: "own_review",
                  automation: "none",
                  statement: values.statement,
                },
              })}
            />
            <AdminActionForm
              title="Schedule account deletion"
              icon={CalendarDays}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/deletion`}
              method="PUT"
              submitLabel="Schedule deletion"
              onSuccess={reload}
              fields={[
                { name: "days_until_deletion", label: "Days until deletion", type: "number", required: true },
                ...MODERATION_BASIS_FIELDS,
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({
                days_until_deletion: Number(values.days_until_deletion),
                basis: buildModerationBasis(values),
              })}
              confirm="Schedule deletion for this user account?"
            />
            <AdminActionForm
              title="Apply feature limit"
              icon={ShieldCheck}
              tone="ember"
              endpoint={`${endpoint}/feature-limits`}
              method="PUT"
              submitLabel="Apply limit"
              onSuccess={reload}
              fields={[
                {
                  name: "limit",
                  label: "Feature to limit",
                  type: "select",
                  options: ["direct_messages", "reports", "purchases"],
                  required: true,
                },
                {
                  name: "ends_at",
                  label: "Limit end time (UTC)",
                  placeholder: "Optional ISO date and time",
                  visibleWhen: { field: "limit", value: "reports" },
                },
                ...ENFORCEMENT_DECISION_FIELDS,
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({
                limit: values.limit,
                ...(values.ends_at ? { ends_at: values.ends_at } : {}),
                decision: buildEnforcementDecision(values),
              })}
              confirm="Apply this account feature limit?"
            />
            <AdminActionForm
              title="Block avatar hash"
              icon={UserRound}
              tone="rose"
              endpoint={`${endpoint}/avatar-block`}
              submitLabel="Block avatar hash"
              onSuccess={reload}
              fields={[
                { name: "reason", label: "Reason" },
                { name: "notes", label: "Notes" },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({
                reason: values.reason,
                notes: values.notes || undefined,
              })}
            />
            <AdminActionForm
              title="Delete all user messages"
              icon={Trash2}
              tone="rose"
              submitTone="danger"
              endpoint={(values) => `${endpoint}/messages?dry_run=${values.dry_run === "true"}`}
              method="DELETE"
              submitLabel="Run message deletion"
              onSuccess={reload}
              fields={[
                { name: "dry_run", label: "Preview only", type: "switch", defaultValue: "true" },
                ...MODERATION_BASIS_FIELDS.map((field) => {
                  const conditions =
                    !field.visibleWhen
                      ? []
                      : "all" in field.visibleWhen
                        ? field.visibleWhen.all
                        : [field.visibleWhen];
                  return {
                    ...field,
                    visibleWhen: { all: [{ field: "dry_run", value: "false" }, ...conditions] },
                  };
                }),
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) =>
                values.dry_run === "true" ? undefined : { basis: buildModerationBasis(values) }
              }
              confirm="Run this message deletion operation?"
            />
            <AdminActionForm
              title="Shred selected messages"
              icon={Trash2}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/message-shreds`}
              submitLabel="Queue message removal"
              onSuccess={reload}
              fields={[
                {
                  name: "channel_ids",
                  label: "Channel IDs",
                  type: "textarea",
                  required: true,
                  placeholder: "One ID per line",
                },
                {
                  name: "message_ids",
                  label: "Message IDs",
                  type: "textarea",
                  required: true,
                  placeholder: "Match the order of channel IDs",
                },
                ...MODERATION_BASIS_FIELDS,
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => {
                const channelIds = splitFormList(values.channel_ids);
                const messageIds = splitFormList(values.message_ids);
                if (!channelIds.length || channelIds.length !== messageIds.length) {
                  throw new Error("Enter one message ID for every channel ID.");
                }
                return {
                  entries: channelIds.map((channel_id, index) => ({
                    channel_id,
                    message_id: messageIds[index],
                  })),
                  basis: buildModerationBasis(values),
                };
              }}
              confirm="Queue removal of the listed messages?"
            />
            <AdminActionForm
              title="Cancel scheduled deletion"
              icon={CalendarDays}
              endpoint={`${endpoint}/deletion`}
              method="DELETE"
              submitLabel="Cancel scheduled deletion"
              onSuccess={reload}
              fields={[
                {
                  name: "expected_pending_deletion_at",
                  label: "Scheduled deletion time (ISO 8601)",
                  required: true,
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={(values) => ({
                expected_pending_deletion_at: values.expected_pending_deletion_at,
              })}
              confirm="Cancel the scheduled account deletion?"
            />
            <AdminActionForm
              title="Cancel pending message deletion"
              icon={Trash2}
              endpoint={`${endpoint}/message-deletion`}
              method="DELETE"
              submitLabel="Cancel message deletion"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason", required: true }]}
              buildBody={() => undefined}
              confirm="Cancel pending deletion of this user's messages?"
            />
          </div>
        </TabsContent>

        <TabsContent value="security" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <AdminActionForm
              title="Send verification email"
              icon={Send}
              endpoint={`${endpoint}/verification-email`}
              submitLabel="Send verification email"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason" }]}
              buildBody={() => undefined}
            />
            <AdminActionForm
              title="Mark email verified"
              icon={ShieldCheck}
              tone="mint"
              endpoint={`${endpoint}/email-verification`}
              method="PUT"
              submitLabel="Mark verified"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason", required: true }]}
              buildBody={() => undefined}
              confirm="Mark this user's email address as verified?"
            />
            <AdminActionForm
              title="Send password reset"
              icon={Mail}
              endpoint={`${endpoint}/password-reset`}
              submitLabel="Send reset email"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason" }]}
              buildBody={() => undefined}
              confirm="Send a password reset email to this user?"
            />
            <AdminActionForm
              title="Create password reset link"
              icon={Link2}
              endpoint={`${endpoint}/password-reset-link`}
              submitLabel="Create reset link"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason" }]}
              buildBody={() => undefined}
            />
            <AdminActionForm
              title="Disable multi-factor authentication"
              icon={Smartphone}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/mfa`}
              method="DELETE"
              submitLabel="Disable MFA"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason", required: true }]}
              buildBody={() => undefined}
              confirm="Disable multi-factor authentication for this user?"
            />
            <AdminActionForm
              title="Revoke recovery kit"
              icon={KeyRound}
              tone="rose"
              submitTone="danger"
              endpoint={`${endpoint}/recovery-kit`}
              method="DELETE"
              submitLabel="Revoke recovery kit"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason", required: true }]}
              buildBody={() => undefined}
              confirm="Revoke this user's recovery kit?"
            />
          </div>
        </TabsContent>

        <TabsContent value="flags" className="mt-3 space-y-3">
          <ToggleFlagPanel
            title="Account flags"
            description="Switch individual account flags on or off. The API receives only the changed flags."
            endpoint={`${endpoint}/flags`}
            current={flags}
            options={USER_FLAG_VALUES}
            optionLabels={USER_FLAG_LABELS}
            optionDescriptions={USER_FLAG_HELP}
            reload={reload}
            icon={Flag}
            canToggle={(flag, enabled) => canToggleUserFlag(flag, enabled, Boolean(record.temp_banned_until))}
          />
          <ToggleFlagPanel
            title="Premium flags"
            description="Premium account capabilities and badge behaviour."
            endpoint={`${endpoint}/premium-flags`}
            current={premiumFlags}
            options={premiumFlagValues}
            optionLabels={premiumFlagLabels}
            optionDescriptions={PREMIUM_FLAG_HELP}
            reload={reload}
            icon={Crown}
            canToggle={canTogglePremiumFlag}
            serializeChanges={(added, removed) =>
              encodePremiumFlagChanges(added, removed, new Set(premiumFlagValues))
            }
          />
        </TabsContent>

        <TabsContent value="data" className="mt-3">
          <div className="grid gap-3 md:grid-cols-2">
            <AdminActionForm
              title="Request user archive"
              icon={Archive}
              endpoint={`${endpoint}/archives`}
              submitLabel="Request archive"
              onSuccess={reload}
              fields={[
                { name: "include_attachments", label: "Include attachments", type: "switch", defaultValue: "false" },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              buildBody={(values) => ({ include_attachments: values.include_attachments === "true" })}
            />
            <AdminActionForm
              title="Refresh store purchases"
              icon={RefreshCw}
              endpoint={`${endpoint}/store-purchases/refresh`}
              submitLabel="Refresh purchase history"
              onSuccess={reload}
              fields={[{ name: "audit_reason", label: "Audit reason" }]}
              buildBody={() => undefined}
            />
            <AdminActionForm
              title="Remove relationship"
              icon={Link2}
              endpoint={(values) =>
                `${endpoint}/relationships/${encodeURIComponent(values.target_user_id)}?category=${encodeURIComponent(values.category)}`
              }
              method="DELETE"
              submitLabel="Remove relationship"
              onSuccess={reload}
              fields={[
                { name: "target_user_id", label: "Related user ID", required: true },
                {
                  name: "category",
                  label: "Relationship category",
                  type: "select",
                  options: ["friend", "incoming_request", "outgoing_request", "blocked"],
                  required: true,
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={() => undefined}
              confirm="Remove this relationship?"
            />
            <AdminActionForm
              title="Remove an entire relationship category"
              icon={Trash2}
              tone="rose"
              submitTone="danger"
              endpoint={(values) =>
                `${endpoint}/relationships?category=${encodeURIComponent(values.category)}`
              }
              method="DELETE"
              submitLabel="Remove relationships"
              onSuccess={reload}
              fields={[
                {
                  name: "category",
                  label: "Relationship category",
                  type: "select",
                  options: ["friend", "incoming_request", "outgoing_request", "blocked"],
                  required: true,
                },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              buildBody={() => undefined}
              confirm="Remove every relationship in this category?"
            />
          </div>
        </TabsContent>
      </Tabs>

      <Panel title="Related records" subtitle="Guilds, sessions, reports, archives and audit history for this account" padded={false}>
        <Tabs defaultValue="guilds" className="min-w-0">
          <div className="border-b border-border/70 p-2">
            <TabsList className="no-scrollbar h-9 w-full justify-start gap-0.5 overflow-x-auto bg-transparent p-0">
              {[
                ["guilds", "Guilds"],
                ["sessions", "Sessions"],
                ["passkeys", "Passkeys"],
                ["reports", "Reports"],
                ["archives", "Archives"],
                ["audit", "Audit"],
                ["dms", "DMs"],
                ["purchases", "Purchases"],
                ["relationships", "Relationships"],
                ["changelog", "Change log"],
              ].map(([value, label]) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="h-8 shrink-0 rounded-md px-2 text-[13.5px] data-[state=active]:bg-card data-[state=active]:shadow-card"
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value="guilds" className="mt-0">
            <AdminApiTablePage
              embedded
              title="Guild memberships"
              description="Guilds this account belongs to."
              endpoint={`${endpoint}/guilds?limit=50`}
              recordsKey="guilds"
              columns={[
                { key: "id", label: "Guild ID" },
                { key: "name", label: "Guild" },
                { key: "owner_id", label: "Owner ID" },
              ]}
            />
          </TabsContent>
          <TabsContent value="sessions" className="mt-0">
            <AdminApiTablePage
              embedded
              title="Sessions"
              description="Active account sessions and their last observed activity."
              endpoint={`${endpoint}/sessions`}
              recordsKey="sessions"
              columns={[
                { key: "session_id_hash", label: "Session" },
                { key: "client_platform", label: "Platform" },
                { key: "client_ip", label: "IP" },
                { key: "approx_last_used_at", label: "Last used" },
              ]}
              rowActions={[
                {
                  label: "Terminate all",
                  method: "DELETE",
                  endpoint: () => `${endpoint}/sessions`,
                  confirm: "Terminate every session for this user?",
                },
              ]}
            />
          </TabsContent>
          <TabsContent value="passkeys" className="mt-0">
            <AdminApiTablePage
              embedded
              title="WebAuthn credentials"
              description="Registered passkeys and security keys."
              endpoint={`${endpoint}/webauthn-credentials`}
              recordsKey="credentials"
              columns={[
                { key: "credential_id", label: "Credential" },
                { key: "name", label: "Name" },
                { key: "created_at", label: "Created" },
                { key: "last_used_at", label: "Last used" },
              ]}
              rowActions={[
                {
                  label: "Delete",
                  method: "DELETE",
                  endpoint: (item) =>
                    `${endpoint}/webauthn-credentials/${encodeURIComponent(String(item.id ?? item.credential_id))}`,
                  confirm: "Delete this WebAuthn credential?",
                },
              ]}
            />
          </TabsContent>
          <TabsContent value="reports" className="mt-0 space-y-2">
            <AdminApiTablePage
              embedded
              title="Reports sent by this account"
              description="Reports submitted by this user."
              endpoint={`/reports?reporter_id=${encodeURIComponent(recordId)}`}
              recordsKey="reports"
              columns={[
                { key: "report_id", label: "Report ID" },
                { key: "reported_at", label: "Reported at" },
                { key: "report_type", label: "Type" },
                { key: "category", label: "Category" },
                { key: "status", label: "Status" },
              ]}
              pagination={{ pageSize: 25 }}
              detailPath={(item) => `/reports/${encodeURIComponent(String(item.report_id))}`}
            />
            <AdminApiTablePage
              embedded
              title="Reports against this account"
              description="Reports filed about this user."
              endpoint={`/reports?reported_user_id=${encodeURIComponent(recordId)}`}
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
          </TabsContent>
          <TabsContent value="archives" className="mt-0">
            <AdminApiTablePage
              embedded
              title="User archives"
              description="Archive requests, progress and download expiry."
              endpoint={`/archives?subject_type=user&subject_id=${encodeURIComponent(recordId)}&include_expired=false`}
              recordsKey="archives"
              columns={[
                { key: "archive_id", label: "Archive ID" },
                { key: "requested_at", label: "Requested" },
                { key: "status", label: "Status" },
                { key: "progress_percent", label: "Progress" },
                { key: "download_url_expires_at", label: "Download expires" },
              ]}
            />
          </TabsContent>
          <TabsContent value="audit" className="mt-0">
            <AdminApiTablePage
              embedded
              title="Admin audit logs"
              description="Administrative write actions recorded against this account."
              endpoint={`/audit-logs?target_id=${encodeURIComponent(recordId)}&target_type=user&access=write`}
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
          <TabsContent value="dms" className="mt-0 space-y-2">
            <AdminApiTablePage
              embedded
              title="Direct messages"
              description="Historical one-to-one DM channels for this user."
              endpoint={`${endpoint}/dm-channels?type=dm`}
              recordsKey="channels"
              columns={[
                { key: "channel_id", label: "Channel ID" },
                { key: "is_open", label: "Open" },
                { key: "last_message_id", label: "Last message" },
                { key: "recipients", label: "Participants" },
              ]}
              pagination={{ pageSize: 50, cursorKey: "channel_id" }}
              rowLink={{
                label: "View messages",
                href: (item) =>
                  `/messages?channel_id=${encodeURIComponent(String(item.channel_id))}&context_limit=50`,
              }}
            />
            <AdminApiTablePage
              embedded
              title="Group DMs"
              description="Group conversations, participants, owner and status."
              endpoint={`${endpoint}/dm-channels?type=group_dm`}
              recordsKey="channels"
              columns={[
                { key: "channel_id", label: "Channel ID" },
                { key: "name", label: "Name" },
                { key: "owner_id", label: "Owner ID" },
                { key: "is_open", label: "Open" },
                { key: "recipients", label: "Participants" },
              ]}
              rowLink={{
                label: "View messages",
                href: (item) =>
                  `/messages?channel_id=${encodeURIComponent(String(item.channel_id))}&context_limit=50`,
              }}
            />
          </TabsContent>
          <TabsContent value="purchases" className="mt-0">
            <AdminApiTablePage
              embedded
              title="Store purchases"
              description="Purchases returned by the billing API."
              endpoint={`${endpoint}/store-purchases`}
              recordsKey="purchases"
              columns={[
                { key: "id", label: "Purchase ID" },
                { key: "product_id", label: "Product" },
                { key: "created_at", label: "Created" },
                { key: "status", label: "Status" },
              ]}
            />
          </TabsContent>
          <TabsContent value="relationships" className="mt-0">
            <JsonPanel title="Relationships" endpoint={`${endpoint}/relationships`} />
            <JsonPanel title="Network block candidates" endpoint={`${endpoint}/network-block-candidates`} />
          </TabsContent>
          <TabsContent value="changelog" className="mt-0">
            <AdminApiTablePage
              embedded
              title="Change log"
              description="Recent account changes recorded by the backend."
              endpoint={`${endpoint}/change-log?limit=50`}
              recordsKey="entries"
              columns={[
                { key: "action", label: "Action" },
                { key: "actor_id", label: "Actor" },
                { key: "created_at", label: "Time" },
              ]}
            />
          </TabsContent>
        </Tabs>
      </Panel>
    </div>
  );
}
