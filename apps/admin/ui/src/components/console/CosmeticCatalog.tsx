import { useState, type FormEvent, type ReactNode } from "react";
import { Archive, ArrowLeft, ArrowRight, BadgeCheck, Image, Pencil, Plus, RotateCcw, Save, Sparkles, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { AdminPageFrame } from "@/components/console/AdminApiPage";
import { Panel, Pill } from "@/components/console/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { adminApi } from "@/lib/admin-api";
import { getAdminApiErrorMessage, useAdminApi } from "@/lib/use-admin-api";
import { hasAvailableAcl } from "@/components/console/nav";

export type CosmeticKind = "badge" | "avatar_frame" | "profile_effect";

type CosmeticAsset = {
  asset_id: string;
  role: string;
  storage_key: string;
  mime_type: string;
  sha256: string;
  version: number;
  url?: string;
};

type Cosmetic = {
  id: string;
  kind: CosmeticKind;
  name: string;
  description: string;
  collection: string;
  sort_order: number;
  enabled: boolean;
  published: boolean;
  premium_required: boolean;
  assignment_required: boolean;
  renderer: string;
  renderer_config: Record<string, unknown>;
  legacy_origin?: string | null;
  legacy_url?: string | null;
  archived_at?: number | null;
  assets: CosmeticAsset[];
};

type CatalogResponse = { items: Cosmetic[]; total: number };

export type CosmeticDraft = {
  id: string;
  name: string;
  description: string;
  collection: string;
  sortOrder: string;
  enabled: boolean;
  published: boolean;
  premiumRequired: boolean;
  assignmentRequired: boolean;
  renderer: string;
  rendererConfig: string;
};

const PAGE_SIZE = 30;

const TITLES: Record<CosmeticKind, { title: string; description: string; rendererOptions: Array<[string, string]> }> = {
  badge: {
    title: "Badges",
    description: "Manage SIDRA user and guild badge definitions, artwork, visibility, and assignments. The catalog holds up to 100 custom badges.",
    rendererOptions: [["badge_icon", "Badge icon"]],
  },
  avatar_frame: {
    title: "Avatar Frames",
    description: "Manage static and animated profile frames, their assets, premium rules, and user assignments.",
    rendererOptions: [["image_layers", "Image layers"], ["video_frame", "Video frame"]],
  },
  profile_effect: {
    title: "Profile Effects",
    description: "Manage trusted built-in effects and safe data-driven image or video effects.",
    rendererOptions: [["builtin_svg", "Built-in SIDRA effect"], ["image_layers", "Image layers"], ["video_effect", "Video effect"]],
  },
};

function toDraft(cosmetic: Cosmetic): CosmeticDraft {
  return {
    id: cosmetic.id,
    name: cosmetic.name,
    description: cosmetic.description,
    collection: cosmetic.collection,
    sortOrder: String(cosmetic.sort_order),
    enabled: cosmetic.enabled,
    published: cosmetic.published,
    premiumRequired: cosmetic.premium_required,
    assignmentRequired: cosmetic.assignment_required,
    renderer: cosmetic.renderer,
    rendererConfig: JSON.stringify(cosmetic.renderer_config, null, 2),
  };
}

export function emptyDraft(kind: CosmeticKind): CosmeticDraft {
	const renderer = TITLES[kind].rendererOptions[0]?.[0] ?? "";
	return {
		id: "",
		name: "",
		description: "",
		collection: "",
		sortOrder: "0",
		enabled: true,
		published: true,
		premiumRequired: false,
		assignmentRequired: false,
		renderer,
		rendererConfig: defaultRendererConfig(kind, renderer),
	};
}

function assetUrl(cosmetic: Cosmetic) {
  return cosmetic.assets.find((asset) => asset.url)?.url ?? cosmetic.legacy_url ?? null;
}

export function CosmeticCatalog({ kind }: { kind: CosmeticKind }) {
  const [search, setSearch] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<Cosmetic | null>(null);
  const [draft, setDraft] = useState<CosmeticDraft>(() => emptyDraft(kind));
  const [targetId, setTargetId] = useState("");
  const [assetRole, setAssetRole] = useState("icon");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const canManage = hasAvailableAcl("cosmetic_catalog:manage");
  const query = new URLSearchParams({ kind, limit: String(PAGE_SIZE), offset: String(offset) });
  if (search.trim()) query.set("search", search.trim());
  if (includeArchived) query.set("include_archived", "true");
  const { data, error, loading, reload } = useAdminApi<CatalogResponse>(`/cosmetics?${query}`);
  const items = data?.items ?? [];
  const copy = TITLES[kind];

  const startCreate = () => {
    setEditing(null);
    setDraft(emptyDraft(kind));
  };

  const startEdit = (cosmetic: Cosmetic) => {
    setEditing(cosmetic);
    setDraft(toDraft(cosmetic));
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.renderer) {
      toast.error("Select a supported renderer.");
      return;
    }
    let rendererConfig: Record<string, unknown>;
    try {
      const parsed = JSON.parse(draft.rendererConfig);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Renderer config must be a JSON object.");
      rendererConfig = parsed as Record<string, unknown>;
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Renderer config must be valid JSON.");
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: draft.name,
        description: draft.description,
        collection: draft.collection,
        sortOrder: Number(draft.sortOrder),
        enabled: draft.enabled,
        published: draft.published,
        premiumRequired: draft.premiumRequired,
        assignmentRequired: draft.assignmentRequired,
        renderer: draft.renderer,
        rendererConfig,
      };
      if (editing) await adminApi.patch(`/cosmetics/${kind}/${encodeURIComponent(editing.id)}`, body);
      else await adminApi.post(`/cosmetics`, { ...body, id: draft.id, kind });
      toast.success(editing ? "Cosmetic saved" : "Cosmetic created");
      setEditing(null);
      setDraft(emptyDraft(kind));
      reload();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const archive = async (cosmetic: Cosmetic, restore: boolean) => {
    try {
      await adminApi.post(`/cosmetics/${kind}/${encodeURIComponent(cosmetic.id)}/${restore ? "restore" : "archive"}`);
      toast.success(restore ? "Cosmetic restored" : "Cosmetic archived");
      reload();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    }
  };

  const assign = async (cosmetic: Cosmetic, target: "user" | "guild", revoke = false) => {
    if (!/^\d{1,20}$/.test(targetId)) {
      toast.error("Enter a valid numeric ID first.");
      return;
    }
    try {
      const path = `/cosmetics/${kind}/${encodeURIComponent(cosmetic.id)}/assignments/${target}/${targetId}`;
      if (revoke) await adminApi.delete(path);
      else await adminApi.post(path);
      toast.success(`${cosmetic.name} ${revoke ? "revoked from" : "assigned to"} ${target}`);
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    }
  };

  const upload = async (cosmetic: Cosmetic, file: File | undefined) => {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    form.set("role", assetRole);
    setUploading(true);
    try {
      await adminApi.postBody(`/cosmetics/${kind}/${encodeURIComponent(cosmetic.id)}/assets`, form);
      toast.success("Asset uploaded and registered");
      reload();
    } catch (cause) {
      toast.error(getAdminApiErrorMessage(cause));
    } finally {
      setUploading(false);
    }
  };

  return (
    <AdminPageFrame title={copy.title} description={copy.description}>
      {canManage ? (
        <Panel title={editing ? `Edit ${editing.name}` : "Create a cosmetic"} icon={editing ? Pencil : Plus}>
          <form className="grid gap-3 md:grid-cols-2" onSubmit={save}>
            {!editing ? <Field label="Stable ID"><Input required pattern="[a-z0-9]+(?:_[a-z0-9]+)*" maxLength={64} value={draft.id} onChange={(event) => setDraft({ ...draft, id: event.target.value })} /></Field> : null}
            <Field label="Display name"><Input required maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
            <Field label="Collection"><Input maxLength={100} value={draft.collection} onChange={(event) => setDraft({ ...draft, collection: event.target.value })} /></Field>
            <Field label="Display order"><Input type="number" value={draft.sortOrder} onChange={(event) => setDraft({ ...draft, sortOrder: event.target.value })} /></Field>
            <Field label="Safe renderer"><select className="h-9 rounded-lg border border-input bg-card px-3 text-sm" value={draft.renderer} onChange={(event) => setDraft({ ...draft, renderer: event.target.value, rendererConfig: defaultRendererConfig(kind, event.target.value) })}>{copy.rendererOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
            <Field label="Description"><Textarea maxLength={1000} rows={2} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></Field>
            <Field label="Renderer configuration (JSON)"><Textarea className="font-mono text-xs" rows={7} spellCheck={false} value={draft.rendererConfig} onChange={(event) => setDraft({ ...draft, rendererConfig: event.target.value })} /></Field>
            <div className="flex flex-wrap gap-5 md:col-span-2">
              <Toggle label="Enabled" checked={draft.enabled} onCheckedChange={(enabled) => setDraft({ ...draft, enabled })} />
              <Toggle label="Published" checked={draft.published} onCheckedChange={(published) => setDraft({ ...draft, published })} />
              <Toggle label="Premium required" checked={draft.premiumRequired} onCheckedChange={(premiumRequired) => setDraft({ ...draft, premiumRequired })} />
              <Toggle label="Assignment required" checked={draft.assignmentRequired} onCheckedChange={(assignmentRequired) => setDraft({ ...draft, assignmentRequired })} />
            </div>
            <div className="flex gap-2 md:col-span-2">
              <Button type="submit" disabled={saving}><Save className="mr-2 h-4 w-4" />{saving ? "Saving…" : editing ? "Save changes" : "Create"}</Button>
              {editing ? <Button type="button" variant="secondary" onClick={() => { setEditing(null); setDraft(emptyDraft(kind)); }}><X className="mr-2 h-4 w-4" />Cancel</Button> : null}
            </div>
          </form>
        </Panel>
      ) : null}

      <Panel
        title="Catalog"
        subtitle={`${data?.total ?? 0} entries · sorted by display order`}
        icon={kind === "badge" ? BadgeCheck : kind === "avatar_frame" ? Image : Sparkles}
        action={<div className="flex items-center gap-2"><Button size="sm" variant={includeArchived ? "default" : "secondary"} onClick={() => { setOffset(0); setIncludeArchived(!includeArchived); }}>{includeArchived ? "Including archived" : "Show archived"}</Button><Button size="sm" variant="secondary" onClick={reload}>Refresh</Button></div>}
        padded={false}
      >
        <div className="border-b border-border/70 p-4">
          <Input aria-label="Search catalog" placeholder="Search by ID, name, or description" value={search} onChange={(event) => { setOffset(0); setSearch(event.target.value); }} />
        </div>
        {loading && !data ? <p className="p-5 text-sm text-muted-foreground">Loading catalog…</p> : null}
        {error ? <p role="alert" className="p-5 text-sm text-destructive">{error}</p> : null}
        {!loading && !error && items.length === 0 ? <p className="p-5 text-sm text-muted-foreground">No cosmetics match this search.</p> : null}
        <div className="grid gap-3 p-3 sm:p-4 xl:grid-cols-2">
          {items.map((cosmetic) => (
            <CosmeticCard
              key={cosmetic.id}
              cosmetic={cosmetic}
              canManage={canManage}
              targetId={targetId}
              assetRole={assetRole}
              uploading={uploading}
              onTargetIdChange={setTargetId}
              onAssetRoleChange={setAssetRole}
              onEdit={startEdit}
              onArchive={archive}
              onAssign={assign}
              onUpload={upload}
            />
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-border/70 px-4 py-3">
          <span className="text-xs text-muted-foreground">{data?.total ? `${offset + 1}–${Math.min(offset + items.length, data.total)} of ${data.total}` : "0 entries"}</span>
          <div className="flex gap-2"><Button size="sm" variant="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ArrowLeft className="mr-1 h-3.5 w-3.5" />Previous</Button><Button size="sm" variant="secondary" disabled={!data || offset + PAGE_SIZE >= data.total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next<ArrowRight className="ml-1 h-3.5 w-3.5" /></Button></div>
        </div>
      </Panel>
    </AdminPageFrame>
  );
}

function defaultRendererConfig(kind: CosmeticKind, renderer: string): string {
  const config = renderer === "image_layers"
    ? { pieces: [{ name: "top", role: "top", anchor: "top", x: 0, y: 0, w: 1, h: 0.2 }] }
    : renderer === "video_frame"
      ? { spillTop: 0.22, spillBottom: 0.06, spillSides: 0.045, innerTop: 0.12, innerBottom: 0.04, innerSides: 0.1, position: "50% 30%" }
      : renderer === "builtin_svg"
        ? { rendererId: "spark_surge" }
        : renderer === "video_effect"
          ? { blend: "screen", position: "50% 30%" }
          : {};
  return JSON.stringify(kind === "badge" ? {} : config, null, 2);
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">{label}{children}</label>;
}

function Toggle({ label, checked, onCheckedChange }: { label: string; checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-foreground"><Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} />{label}</label>;
}

function CosmeticCard({
  cosmetic, canManage, targetId, assetRole, uploading, onTargetIdChange, onAssetRoleChange, onEdit, onArchive, onAssign, onUpload,
}: {
  cosmetic: Cosmetic; canManage: boolean; targetId: string; assetRole: string; uploading: boolean;
  onTargetIdChange: (value: string) => void; onAssetRoleChange: (value: string) => void;
  onEdit: (cosmetic: Cosmetic) => void; onArchive: (cosmetic: Cosmetic, restore: boolean) => void;
  onAssign: (cosmetic: Cosmetic, target: "user" | "guild", revoke?: boolean) => void;
  onUpload: (cosmetic: Cosmetic, file: File | undefined) => void;
}) {
  const preview = assetUrl(cosmetic);
  const video = cosmetic.assets.find((asset) => asset.mime_type.startsWith("video/"));
  return (
    <article className="min-w-0 rounded-xl border border-border/70 bg-card p-3 shadow-card sm:p-4">
      <div className="flex gap-3">
        <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted/40">
          {video?.url ? <video className="h-full w-full object-cover" src={video.url} poster={preview ?? undefined} controls muted playsInline aria-label={`${cosmetic.name} preview`} /> : preview ? <img className="max-h-full max-w-full object-contain" src={preview} alt={`${cosmetic.name} artwork`} /> : <Image className="h-6 w-6 text-muted-foreground" aria-hidden="true" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0"><h3 className="truncate text-sm font-semibold">{cosmetic.name}</h3><p className="font-mono text-[11px] text-muted-foreground">{cosmetic.id}</p></div>
            <div className="flex flex-wrap gap-1"><Pill>{cosmetic.collection || "Unsorted"}</Pill>{cosmetic.premium_required ? <Pill>Premium</Pill> : null}{cosmetic.archived_at ? <Pill tone="rose">Archived</Pill> : cosmetic.enabled ? <Pill tone="mint">Enabled</Pill> : <Pill>Disabled</Pill>}</div>
          </div>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{cosmetic.description || "No description"}</p>
          <p className="mt-2 text-[11px] text-muted-foreground">{cosmetic.renderer} · order {cosmetic.sort_order} · {cosmetic.assets.length} managed asset{cosmetic.assets.length === 1 ? "" : "s"}</p>
        </div>
      </div>
      {cosmetic.assets.length > 0 ? <div className="mt-3 flex flex-wrap gap-1.5">{cosmetic.assets.map((asset) => <Pill key={asset.asset_id}>{asset.role} v{asset.version}</Pill>)}</div> : null}
      {canManage ? <div className="mt-3 grid gap-2 border-t border-border/70 pt-3">
        <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => onEdit(cosmetic)}><Pencil className="mr-1.5 h-3.5 w-3.5" />Edit</Button><Button size="sm" variant="secondary" onClick={() => onArchive(cosmetic, Boolean(cosmetic.archived_at))}>{cosmetic.archived_at ? <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> : <Archive className="mr-1.5 h-3.5 w-3.5" />}{cosmetic.archived_at ? "Restore" : "Archive"}</Button></div>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]"><Input aria-label="User or guild ID" inputMode="numeric" placeholder="User or guild ID" value={targetId} onChange={(event) => onTargetIdChange(event.target.value)} /><div className="flex flex-wrap gap-1.5"><Button size="sm" variant="secondary" onClick={() => onAssign(cosmetic, "user")}>Assign user</Button><Button size="sm" variant="secondary" onClick={() => onAssign(cosmetic, "user", true)}>Revoke user</Button>{cosmetic.kind === "badge" ? <><Button size="sm" variant="secondary" onClick={() => onAssign(cosmetic, "guild")}>Assign guild</Button><Button size="sm" variant="secondary" onClick={() => onAssign(cosmetic, "guild", true)}>Revoke guild</Button></> : null}</div></div>
        <div className="flex flex-wrap items-center gap-2"><select className="h-9 rounded-lg border border-input bg-card px-3 text-sm" aria-label="Asset role" value={assetRole} onChange={(event) => onAssetRoleChange(event.target.value)}><option value="icon">Icon</option><option value="icon_64">64px icon</option><option value="thumbnail">Thumbnail</option><option value="top">Top layer</option><option value="bottom">Bottom layer</option><option value="poster">Video poster</option><option value="webm_loop">WebM loop</option><option value="mp4_loop">MP4 loop</option><option value="preview">Preview</option></select><label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm text-foreground hover:bg-muted/60"><Upload className="h-4 w-4" />{uploading ? "Uploading…" : "Upload asset"}<input className="sr-only" type="file" accept="image/png,image/webp,video/mp4,video/webm" disabled={uploading} onChange={(event) => { onUpload(cosmetic, event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} /></label><span className="text-[11px] text-muted-foreground">PNG/WebP or MP4/WebM</span></div>
      </div> : null}
    </article>
  );
}
