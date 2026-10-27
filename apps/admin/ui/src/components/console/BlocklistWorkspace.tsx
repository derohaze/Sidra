import { useState, type FormEvent } from "react";
import { Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { AdminPageFrame, type AdminRecord } from "@/components/console/AdminApiPage";
import { confirmAction } from "@/components/console/confirm";
import { Field, SelectInput, TextInput } from "@/components/console/controls";
import {
  EmptyState,
  InlineAlert,
  Panel,
  Skeleton,
} from "@/components/console/primitives";
import { formatDisplayValue, humanizeLabel, StructuredData } from "@/components/console/StructuredData";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { adminApi } from "@/lib/admin-api";
import { blocklistFieldValue } from "@/lib/admin-values";
import { getAdminApiErrorMessage, useAdminApi, useAdminMutation } from "@/lib/use-admin-api";

const listTypes = ["ip", "email", "phrase", "url", "url-domain", "file-sha", "avatar-hash", "profile-substring"] as const;
const scopes = ["username", "global_name", "nickname", "bio", "pronouns"] as const;

type ListType = (typeof listTypes)[number];

type BlocklistPage = {
  title: string;
  description: string;
};

const BLOCKLIST_PAGES: Record<ListType, BlocklistPage> = {
  ip: {
    title: "IP bans",
    description: "Check or block IP addresses that should not reach the instance.",
  },
  email: {
    title: "Email bans",
    description: "Check or block email addresses used by abusive registrations.",
  },
  phrase: {
    title: "Phrase bans",
    description: "Check or block phrases that should never appear on the instance.",
  },
  url: {
    title: "URL blocklist",
    description: "Check or block exact links shared in messages and profiles.",
  },
  "url-domain": {
    title: "URL domain blocklist",
    description: "Check or block whole domains, optionally including their subdomains.",
  },
  "file-sha": {
    title: "File SHA blocklist",
    description: "Check or block uploaded files by SHA-256 hash.",
  },
  "avatar-hash": {
    title: "Avatar hash blocklist",
    description: "Check or block avatars by their perceptual hash.",
  },
  "profile-substring": {
    title: "Profile substring blocklist",
    description: "Check or block text inside a specific profile field.",
  },
};

type BlocklistMetadata = {
  list_type: string;
  description: string;
  value_field: string;
  fields: string[];
  scoped: boolean;
};

function asRecord(value: unknown): AdminRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as AdminRecord) : {};
}

function entryDetails(entry: AdminRecord) {
  return [
    entry.scope ? humanizeLabel(String(entry.scope)) : "",
    entry.category ? humanizeLabel(String(entry.category)) : "",
    entry.reason ? String(entry.reason) : "",
    entry.created_at ? formatDisplayValue(entry.created_at) : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function BlocklistWorkspace({ initialType = "ip" }: { initialType?: ListType }) {
  const listType = initialType;
  const page = BLOCKLIST_PAGES[listType];
  const [scope, setScope] = useState<(typeof scopes)[number]>("username");
  const [value, setValue] = useState("");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [checkResult, setCheckResult] = useState<unknown>();
  const [checking, setChecking] = useState(false);
  const { data: typeData } = useAdminApi<{ items?: BlocklistMetadata[] }>("/blocklists");
  const query = new URLSearchParams({ limit: "100" });
  if (listType === "profile-substring") query.set("scope", scope);
  const entries = useAdminApi<{ items?: AdminRecord[]; has_more?: boolean; next_after?: string }>(
    `/blocklists/${listType}/entries?${query}`,
  );
  const { pending, run } = useAdminMutation();
  const metadata = typeData?.items?.find((entry) => entry.list_type === listType);
  const entryRows = entries.data?.items ?? [];

  async function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value.trim()) return;
    const fields = Object.fromEntries(
      (metadata?.fields ?? []).flatMap((field) => {
        const defaultValue = field === "match_subdomains" ? "true" : "";
        const fieldValue = blocklistFieldValue(field, fieldValues[field] ?? defaultValue);
        return fieldValue === undefined ? [] : [[field, fieldValue]];
      }),
    );
    try {
      await run("POST", `/blocklists/${listType}/entries`, {
        ...fields,
        [metadata?.value_field ?? "value"]: value.trim(),
        ...(metadata?.scoped ? { scope } : {}),
      });
      toast.success("Blocklist entry added");
      setValue("");
      setFieldValues({});
      setCheckResult(undefined);
      entries.reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  async function checkEntry() {
    if (!value.trim()) return;
    const suffix = listType === "profile-substring" ? `?scope=${scope}` : "";
    setChecking(true);
    try {
      const response = await adminApi.get<unknown>(
        `/blocklists/${listType}/entries/${encodeURIComponent(value.trim())}${suffix}`,
      );
      setCheckResult(response);
      toast.success("Blocklist check complete");
    } catch (error) {
      setCheckResult(undefined);
      toast.error(getAdminApiErrorMessage(error));
    } finally {
      setChecking(false);
    }
  }

  async function removeEntry(entry: AdminRecord) {
    const entryValue = String(entry.value ?? "");
    if (!entryValue) return;
    const confirmed = await confirmAction({
      title: "Remove blocklist entry",
      description: `${entryValue} will no longer be blocked by this list.`,
      confirmLabel: "Remove entry",
      tone: "danger",
    });
    if (!confirmed) return;
    const suffix = listType === "profile-substring" ? `?scope=${scope}` : "";
    try {
      await run("DELETE", `/blocklists/${listType}/entries/${encodeURIComponent(entryValue)}${suffix}`);
      toast.success("Blocklist entry removed");
      entries.reload();
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  return (
    <AdminPageFrame title={page.title} description={page.description}>
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Panel
          title="Check or add"
          subtitle={metadata?.description ?? "Check a value against this list or add a new entry."}
          icon={ShieldAlert}
          tone="brand"
        >
          <div className="space-y-3">
            <Field label="Value to check or add" hint="Checked exactly as entered">
              <TextInput
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="Enter a value…"
              />
            </Field>
            {metadata?.scoped ? (
              <Field label="Profile field">
                <SelectInput
                  value={scope}
                  onChange={(event) => setScope(event.target.value as (typeof scopes)[number])}
                >
                  {scopes.map((item) => (
                    <option key={item} value={item}>
                      {humanizeLabel(item)}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!value.trim() || checking}
                onClick={() => void checkEntry()}
              >
                <Search className="h-3 w-3" />
                {checking ? "Checking…" : "Check"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-rose/25 text-rose hover:border-rose/40 hover:bg-rose-soft/50"
                disabled={!value.trim() || pending}
                onClick={() => void removeEntry({ value })}
              >
                Remove
              </Button>
            </div>
            {checkResult !== undefined ? (
              <StructuredData value={checkResult} title="Check result" />
            ) : null}

            <form className="space-y-3 border-t border-border/70 pt-3" onSubmit={(event) => void addEntry(event)}>
              <div>
                <p className="text-[14.5px] font-medium">Add an entry</p>
                <p className="mt-0.5 text-[13.5px] text-muted-foreground">
                  {metadata?.fields.length
                    ? `Additional fields: ${metadata.fields.map(humanizeLabel).join(", ")}.`
                    : "No additional fields are required for this list."}
                </p>
              </div>
              {(metadata?.fields ?? []).map((field) =>
                field === "match_subdomains" ? (
                  <div
                    key={field}
                    className="flex min-h-10 items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2"
                  >
                    <span className="text-[14px] font-medium">Match subdomains</span>
                    <Switch
                      checked={fieldValues[field] !== "false"}
                      onCheckedChange={(checked) =>
                        setFieldValues((current) => ({ ...current, [field]: String(checked) }))
                      }
                      aria-label="Match subdomains"
                    />
                  </div>
                ) : (
                  <Field key={field} label={humanizeLabel(field)}>
                    <TextInput
                      type={field === "severity" || field === "duration_hours" ? "number" : "text"}
                      min={field === "severity" || field === "duration_hours" ? 0 : undefined}
                      max={field === "severity" ? 3 : field === "duration_hours" ? 8760 : undefined}
                      step={1}
                      value={fieldValues[field] ?? ""}
                      onChange={(event) =>
                        setFieldValues((current) => ({ ...current, [field]: event.target.value }))
                      }
                    />
                  </Field>
                ),
              )}
              <Button type="submit" size="sm" disabled={pending || !value.trim()}>
                {pending ? "Saving…" : "Add entry"}
              </Button>
            </form>
          </div>
        </Panel>

        <Panel
          title="Entries"
          subtitle="First 100 entries returned by the admin API"
          icon={ShieldCheck}
          padded={false}
          action={
            <Button size="sm" variant="outline" onClick={entries.reload} disabled={entries.loading}>
              Refresh
            </Button>
          }
        >
          {entries.error ? (
            <div className="p-3">
              <InlineAlert tone="danger" title="Could not load entries">
                {entries.error}
              </InlineAlert>
            </div>
          ) : null}
          {entries.loading && !entries.data ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 6 }, (_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : null}
          {!entries.loading && !entries.error && entryRows.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title="No entries found"
              description="This list is empty. Add a value on the left to start blocking it."
            />
          ) : null}
          {entryRows.length ? (
            <ul className="max-h-[70vh] divide-y divide-border/60 overflow-auto">
              {entryRows.map((entry, index) => (
                <li
                  key={`${String(entry.value)}:${index}`}
                  className="flex items-start justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="break-all font-mono text-[14px] font-medium text-foreground">
                      {String(entry.value ?? "")}
                    </p>
                    <p className="mt-1 text-[13.5px] leading-snug text-muted-foreground">
                      {entryDetails(entry) || "No additional details"}
                    </p>
                  </div>
                  <Button
                    size="xs"
                    variant="outline"
                    className="shrink-0 border-rose/25 text-rose hover:border-rose/40 hover:bg-rose-soft/50"
                    disabled={pending}
                    onClick={() => void removeEntry(entry)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {entries.data?.has_more ? (
            <p className="border-t border-border/70 px-4 py-2.5 text-[13.5px] text-muted-foreground">
              More entries are available. The next cursor is{" "}
              <span className="font-mono text-foreground">{entries.data.next_after}</span>.
            </p>
          ) : null}
        </Panel>
      </div>
    </AdminPageFrame>
  );
}
