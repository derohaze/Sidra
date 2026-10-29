import { createFileRoute } from "@tanstack/react-router";
import { AudioWaveform, Plus, Server, Settings2, Trash2 } from "lucide-react";

import { AdminActionForm, AdminApiTablePage, AdminPageFrame } from "@/components/console/AdminApiPage";
import { GUILD_FEATURE_OPTIONS } from "@/components/console/admin-options";
import { splitFormList } from "@/components/console/moderation-form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_console/voice")({ component: VoicePage });

function VoicePage() {
  return (
    <AdminPageFrame
      title="Voice"
      description="Manage voice regions and servers, including access rules and connection limits."
    >
      <Tabs defaultValue="regions" className="min-w-0">
        <TabsList className="no-scrollbar h-9 w-full justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5">
          {[
            { value: "regions", label: "Regions", icon: AudioWaveform },
            { value: "servers", label: "Servers", icon: Server },
          ].map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-8 shrink-0 gap-1.5 rounded-md px-2.5 text-[14px] data-[state=active]:bg-card data-[state=active]:shadow-card"
            >
              <Icon className="h-3 w-3" /> {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="regions" className="mt-3 space-y-3">
          <AdminApiTablePage
            embedded
            title="Voice regions"
            description="Live voice regions and their assigned servers."
            endpoint="/voice/regions?include_servers=true"
            recordsKey="regions"
            icon={AudioWaveform}
            columns={[
              { key: "id", label: "Region ID" },
              { key: "name", label: "Name" },
              { key: "emoji", label: "Symbol" },
              { key: "is_default", label: "Default" },
              { key: "vip_only", label: "VIP access" },
              { key: "servers", label: "Servers" },
            ]}
            rowActions={[
              {
                label: "Delete",
                method: "DELETE",
                endpoint: (record) =>
                  `/voice/regions/${encodeURIComponent(String(record.id))}`,
                confirm: "Delete this voice region and its configuration?",
              },
            ]}
          />
          <div className="grid gap-3 xl:grid-cols-2">
            <AdminActionForm
              title="Create voice region"
              icon={Plus}
              endpoint="/voice/regions"
              fields={[
                { name: "id", label: "Region ID", required: true },
                { name: "name", label: "Display name", required: true },
                { name: "emoji", label: "Region symbol", required: true },
                { name: "latitude", label: "Latitude", type: "number", required: true },
                { name: "longitude", label: "Longitude", type: "number", required: true },
                { name: "is_default", label: "Default region", type: "switch", defaultValue: "false" },
                { name: "vip_only", label: "VIP access only", type: "switch", defaultValue: "false" },
                {
                  name: "required_guild_features",
                  label: "Required guild features",
                  type: "toggles",
                  options: [...GUILD_FEATURE_OPTIONS],
                },
                {
                  name: "allowed_guild_ids",
                  label: "Allowed guild IDs",
                  type: "textarea",
                  placeholder: "Optional; one ID per line",
                },
                {
                  name: "allowed_user_ids",
                  label: "Allowed user IDs",
                  type: "textarea",
                  placeholder: "Optional; one ID per line",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Create region"
              buildBody={(values) => ({
                id: values.id,
                name: values.name,
                emoji: values.emoji,
                latitude: Number(values.latitude),
                longitude: Number(values.longitude),
                is_default: values.is_default === "true",
                vip_only: values.vip_only === "true",
                required_guild_features: splitFormList(values.required_guild_features ?? ""),
                allowed_guild_ids: splitFormList(values.allowed_guild_ids ?? ""),
                allowed_user_ids: splitFormList(values.allowed_user_ids ?? ""),
              })}
            />
            <AdminActionForm
              title="Update voice region"
              icon={Settings2}
              endpoint={(values) => `/voice/regions/${encodeURIComponent(values.region_id)}`}
              method="PATCH"
              fields={[
                { name: "region_id", label: "Region ID", required: true },
                { name: "name", label: "Display name" },
                { name: "emoji", label: "Region symbol" },
                { name: "latitude", label: "Latitude", type: "number" },
                { name: "longitude", label: "Longitude", type: "number" },
                { name: "is_default", label: "Default region", type: "switch" },
                { name: "vip_only", label: "VIP access only", type: "switch" },
                {
                  name: "required_guild_features",
                  label: "Required guild features",
                  type: "toggles",
                  options: [...GUILD_FEATURE_OPTIONS],
                },
                {
                  name: "allowed_guild_ids",
                  label: "Allowed guild IDs",
                  type: "textarea",
                  placeholder: "One ID per line",
                },
                {
                  name: "allowed_user_ids",
                  label: "Allowed user IDs",
                  type: "textarea",
                  placeholder: "One ID per line",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Save region"
              buildBody={(values) => ({
                ...(values.name ? { name: values.name } : {}),
                ...(values.emoji ? { emoji: values.emoji } : {}),
                ...(values.latitude ? { latitude: Number(values.latitude) } : {}),
                ...(values.longitude ? { longitude: Number(values.longitude) } : {}),
                ...(values.is_default !== undefined ? { is_default: values.is_default === "true" } : {}),
                ...(values.vip_only !== undefined ? { vip_only: values.vip_only === "true" } : {}),
                ...(values.required_guild_features !== undefined
                  ? { required_guild_features: splitFormList(values.required_guild_features) }
                  : {}),
                ...(values.allowed_guild_ids !== undefined
                  ? { allowed_guild_ids: splitFormList(values.allowed_guild_ids) }
                  : {}),
                ...(values.allowed_user_ids !== undefined
                  ? { allowed_user_ids: splitFormList(values.allowed_user_ids) }
                  : {}),
              })}
            />
          </div>
        </TabsContent>

        <TabsContent value="servers" className="mt-3">
          <AdminApiTablePage
            embedded
            title="Voice servers"
            description="Voice server endpoints, status, and administrator notes."
            endpoint="/voice/servers"
            recordsKey="servers"
            searchParams={["region_id"]}
            requiredFilters={["region_id"]}
            icon={Server}
            columns={[
              { key: "region_id", label: "Region" },
              { key: "server_id", label: "Server" },
              { key: "endpoint", label: "Endpoint" },
              { key: "notes", label: "Administrator notes" },
              { key: "is_active", label: "Active" },
            ]}
            rowActions={[
              {
                label: "Clear notes",
                method: "PATCH",
                endpoint: (record) =>
                  `/voice/regions/${encodeURIComponent(String(record.region_id))}/servers/${encodeURIComponent(String(record.server_id))}`,
                body: () => ({ notes: null }),
              },
            ]}
          />
          <div className="grid gap-3 xl:grid-cols-2">
            <AdminActionForm
              title="Create voice server"
              icon={Server}
              endpoint={(values) => `/voice/regions/${encodeURIComponent(values.region_id)}/servers`}
              fields={[
                { name: "region_id", label: "Region ID", required: true },
                { name: "server_id", label: "Server ID", required: true },
                { name: "endpoint", label: "Signal endpoint URL", required: true },
                { name: "notes", label: "Administrator notes", type: "textarea" },
                { name: "api_key", label: "API key", required: true },
                { name: "api_secret", label: "API secret", required: true },
                { name: "latitude", label: "Latitude", type: "number" },
                { name: "longitude", label: "Longitude", type: "number" },
                { name: "soft_connection_limit", label: "Preferred connection limit", type: "number" },
                { name: "is_active", label: "Active", type: "switch", defaultValue: "true" },
                { name: "vip_only", label: "VIP access only", type: "switch", defaultValue: "false" },
                {
                  name: "required_guild_features",
                  label: "Required guild features",
                  type: "toggles",
                  options: [...GUILD_FEATURE_OPTIONS],
                },
                {
                  name: "allowed_guild_ids",
                  label: "Allowed guild IDs",
                  type: "textarea",
                  placeholder: "Optional; one ID per line",
                },
                {
                  name: "allowed_user_ids",
                  label: "Allowed user IDs",
                  type: "textarea",
                  placeholder: "Optional; one ID per line",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Create server"
              buildBody={(values) => ({
                server_id: values.server_id,
                endpoint: values.endpoint,
                notes: values.notes?.trim() || null,
                api_key: values.api_key,
                api_secret: values.api_secret,
                ...(values.latitude ? { latitude: Number(values.latitude) } : {}),
                ...(values.longitude ? { longitude: Number(values.longitude) } : {}),
                is_active: values.is_active === "true",
                vip_only: values.vip_only === "true",
                soft_connection_limit: values.soft_connection_limit
                  ? Number(values.soft_connection_limit)
                  : null,
                required_guild_features: splitFormList(values.required_guild_features ?? ""),
                allowed_guild_ids: splitFormList(values.allowed_guild_ids ?? ""),
                allowed_user_ids: splitFormList(values.allowed_user_ids ?? ""),
              })}
            />
            <AdminActionForm
              title="Update voice server"
              icon={Settings2}
              endpoint={(values) =>
                `/voice/regions/${encodeURIComponent(values.region_id)}/servers/${encodeURIComponent(values.server_id)}`
              }
              method="PATCH"
              fields={[
                { name: "region_id", label: "Region ID", required: true },
                { name: "server_id", label: "Server ID", required: true },
                { name: "endpoint", label: "Signal endpoint URL" },
                { name: "notes", label: "Administrator notes", type: "textarea" },
                { name: "api_key", label: "API key" },
                { name: "api_secret", label: "API secret" },
                { name: "latitude", label: "Latitude", type: "number" },
                { name: "longitude", label: "Longitude", type: "number" },
                { name: "soft_connection_limit", label: "Preferred connection limit", type: "number" },
                { name: "is_active", label: "Active", type: "switch" },
                { name: "vip_only", label: "VIP access only", type: "switch" },
                {
                  name: "required_guild_features",
                  label: "Required guild features",
                  type: "toggles",
                  options: [...GUILD_FEATURE_OPTIONS],
                },
                {
                  name: "allowed_guild_ids",
                  label: "Allowed guild IDs",
                  type: "textarea",
                  placeholder: "One ID per line",
                },
                {
                  name: "allowed_user_ids",
                  label: "Allowed user IDs",
                  type: "textarea",
                  placeholder: "One ID per line",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Save server"
              buildBody={(values) => ({
                ...(values.endpoint ? { endpoint: values.endpoint } : {}),
                ...(values.notes !== undefined ? { notes: values.notes.trim() || null } : {}),
                ...(values.api_key ? { api_key: values.api_key } : {}),
                ...(values.api_secret ? { api_secret: values.api_secret } : {}),
                ...(values.latitude ? { latitude: Number(values.latitude) } : {}),
                ...(values.longitude ? { longitude: Number(values.longitude) } : {}),
                ...(values.soft_connection_limit !== undefined
                  ? { soft_connection_limit: values.soft_connection_limit.trim() ? Number(values.soft_connection_limit) : null }
                  : {}),
                ...(values.is_active !== undefined ? { is_active: values.is_active === "true" } : {}),
                ...(values.vip_only !== undefined ? { vip_only: values.vip_only === "true" } : {}),
                ...(values.required_guild_features !== undefined
                  ? { required_guild_features: splitFormList(values.required_guild_features) }
                  : {}),
                ...(values.allowed_guild_ids !== undefined
                  ? { allowed_guild_ids: splitFormList(values.allowed_guild_ids) }
                  : {}),
                ...(values.allowed_user_ids !== undefined
                  ? { allowed_user_ids: splitFormList(values.allowed_user_ids) }
                  : {}),
              })}
            />
            <AdminActionForm
              title="Delete voice server"
              icon={Trash2}
              tone="rose"
              submitTone="danger"
              endpoint={(values) =>
                `/voice/regions/${encodeURIComponent(values.region_id)}/servers/${encodeURIComponent(values.server_id)}`
              }
              method="DELETE"
              fields={[
                { name: "region_id", label: "Region ID", required: true },
                { name: "server_id", label: "Server ID", required: true },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Delete server"
              buildBody={() => undefined}
              confirm="Delete this voice server?"
            />
          </div>
        </TabsContent>
      </Tabs>
    </AdminPageFrame>
  );
}
