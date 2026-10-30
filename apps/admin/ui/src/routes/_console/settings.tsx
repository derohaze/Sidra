import { createFileRoute } from "@tanstack/react-router";
import { CreditCard, Image, Link2, Mail, Settings2 } from "lucide-react";

import {
  AdminActionForm,
  AdminBillingConfigPage,
  AdminJsonConfigPage,
  AdminPageFrame,
} from "@/components/console/AdminApiPage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const INSTANCE_CONFIG_KEYS: Record<string, string[]> = {
  "": [
    "accounts", "gateway_rollout", "push_relay", "domain_migration", "voice_p2p", "captcha",
    "experiment_delivery", "registration", "sso", "app_public", "integrations", "media", "policy", "notice",
  ],
  accounts: ["inactivity_deletion_threshold_days"],
  gateway_rollout: [
    "session_rollout_percentage", "session_rollout_mode", "guild_rollout_percentage", "rpc_request_timeout_ms",
    "max_concurrent_session_starts", "max_concurrent_guild_starts", "gateway_dispatch_relay_shards",
    "gateway_dispatch_relay_max_queue", "voice_e2ee_scope",
  ],
  push_relay: ["relay_consent_accepted"],
  domain_migration: [
    "enabled", "rollout_basis_points", "rollout_country_codes", "rollout_salt", "included_user_ids",
    "included_guild_ids", "include_premium_users", "excluded_user_ids", "anonymous_rollout_basis_points",
    "standalone_forwarding",
  ],
  voice_p2p: [
    "enabled", "rollout_basis_points", "rollout_country_codes", "rollout_salt", "included_user_ids",
    "included_guild_ids", "include_premium_users", "excluded_user_ids", "max_participants",
  ],
  captcha: ["enabled", "cost", "max_counter"],
  experiment_delivery: ["poll_interval_seconds", "poll_jitter_percent"],
  registration: ["mode", "admin_registration_urls_enabled"],
  sso: [
    "enabled", "enforced", "display_name", "button_label", "groups_claim", "group_role_mappings", "issuer",
    "authorization_url", "token_url", "userinfo_url", "jwks_url", "client_id", "client_secret", "scope",
    "allowed_domains", "auto_provision", "username_from_provider",
  ],
  app_public: ["branding", "setup", "legal", "registration"],
  "app_public.branding": [
    "product_name", "icon_url", "symbol_url", "logo_url", "wordmark_url", "favicon_url", "theme_color",
    "status_page_url", "status_page_incident_history_url", "custom_css", "trusted_domains", "premium_product_name",
    "premium_info_url",
  ],
  "app_public.setup": ["configured"],
  "app_public.legal": ["terms_url", "privacy_url", "guidelines_url"],
  "app_public.registration": ["collect_date_of_birth"],
  integrations: ["gif", "youtube", "email", "bluesky"],
  "integrations.gif": ["klipy_api_key"],
  "integrations.youtube": ["api_key"],
  "integrations.email": [
    "enabled", "provider", "from_email", "from_name", "smtp", "disable_new_ip_authorization",
  ],
  "integrations.email.smtp": ["host", "port", "username", "password", "tls_mode"],
  "integrations.bluesky": ["enabled", "client_name", "client_uri", "logo_uri", "tos_uri", "policy_uri", "keys"],
  "integrations.bluesky.keys[]": ["kid", "private_key"],
  media: ["attachment_decay"],
  "media.attachment_decay": [
    "enabled", "min_size_mb", "max_size_mb", "max_eligible_size_mb", "min_lifetime_days", "max_lifetime_days",
    "curve", "renew_threshold_days", "renew_window_days",
  ],
  policy: [
    "single_community_enabled", "single_community_name", "direct_messages_disabled", "friends_disabled",
    "personal_notes_enabled", "premium_mode", "guild_create_access", "services",
  ],
  "policy.services": ["gif_enabled", "youtube_enabled", "bluesky_enabled"],
  notice: ["message", "url", "starts_at", "ends_at"],
};

const INSTANCE_CONFIG_RESETTABLE_KEYS_BY_PATH: Record<string, string[]> = {
  "": ["notice"],
  sso: [
    "display_name", "button_label", "groups_claim", "issuer", "authorization_url", "token_url", "userinfo_url",
    "jwks_url", "client_id", "client_secret", "scope",
  ],
  "app_public.branding": [
    "icon_url", "symbol_url", "logo_url", "wordmark_url", "favicon_url", "theme_color", "status_page_url",
    "status_page_incident_history_url", "custom_css", "premium_product_name", "premium_info_url", "trusted_domains",
  ],
  "app_public.legal": ["terms_url", "privacy_url", "guidelines_url"],
  "integrations.gif": ["klipy_api_key"],
  "integrations.youtube": ["api_key"],
  "integrations.email": ["enabled", "provider", "from_email", "from_name", "disable_new_ip_authorization"],
  "integrations.email.smtp": ["host", "port", "username", "password", "tls_mode"],
  "integrations.bluesky": ["enabled", "client_name", "client_uri", "logo_uri", "tos_uri", "policy_uri"],
  "integrations.bluesky.keys[]": ["private_key"],
  "media.attachment_decay": [
    "enabled", "min_size_mb", "max_size_mb", "max_eligible_size_mb", "min_lifetime_days", "max_lifetime_days",
    "curve", "renew_threshold_days", "renew_window_days",
  ],
  "policy.services": ["gif_enabled", "youtube_enabled", "bluesky_enabled"],
};

export const Route = createFileRoute("/_console/settings")({ component: InstanceSettingsPage });

function InstanceSettingsPage() {
  return (
    <AdminPageFrame
      title="Instance configuration"
      description="Edit the live instance configuration, billing readiness and operational integrations."
    >
      <Tabs defaultValue="configuration" className="min-w-0">
        <TabsList className="no-scrollbar h-9 w-full justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5">
          {[
            { value: "configuration", label: "Configuration", icon: Settings2 },
            { value: "billing", label: "Premium & billing", icon: CreditCard },
            { value: "tools", label: "Operational tools", icon: Mail },
          ].map(({ value, label, icon: Icon }) => (
            <TabsTrigger
              key={value}
              value={value}
              className="h-8 shrink-0 gap-1.5 rounded-md px-2.5 text-[14px] data-[state=active]:bg-card data-[state=active]:shadow-card"
            >
              <Icon className="h-3 w-3" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="configuration" className="mt-3">
          <AdminJsonConfigPage
            embedded
            title="Live configuration"
            description="Edit writable instance configuration fields. Read-only computed status fields are excluded from the save request."
            endpoint="/instance/config"
            method="PATCH"
            allowedKeysByPath={INSTANCE_CONFIG_KEYS}
            resettableKeysByPath={INSTANCE_CONFIG_RESETTABLE_KEYS_BY_PATH}
            allowedKeys={[
              "accounts",
              "gateway_rollout",
              "push_relay",
              "domain_migration",
              "voice_p2p",
              "captcha",
              "experiment_delivery",
              "registration",
              "sso",
              "app_public",
              "integrations",
              "media",
              "policy",
              "notice",
            ]}
          />
        </TabsContent>

        <TabsContent value="billing" className="mt-3">
          <AdminBillingConfigPage embedded />
        </TabsContent>

        <TabsContent value="tools" className="mt-3">
          <div className="grid gap-3 xl:grid-cols-2">
            <AdminActionForm
              title="Test SMTP settings"
              description="Send a test request through the configured mail service."
              icon={Mail}
              endpoint="/instance/config/smtp-tests"
              fields={[
                { name: "host", label: "SMTP host", required: true },
                { name: "port", label: "Port", type: "number", required: true },
                { name: "username", label: "Username" },
                { name: "password", label: "Password", type: "password" },
                {
                  name: "tls_mode",
                  label: "TLS mode",
                  type: "select",
                  options: ["none", "opportunistic", "starttls", "implicit"],
                  optionLabels: {
                    none: "No TLS",
                    opportunistic: "Opportunistic STARTTLS",
                    starttls: "Required STARTTLS",
                    implicit: "Implicit TLS",
                  },
                  required: true,
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Run SMTP test"
              buildBody={(values) => ({
                host: values.host,
                port: Number(values.port),
                username: values.username || undefined,
                password: values.password || undefined,
                tls_mode: values.tls_mode,
              })}
            />
            <AdminActionForm
              title="Create registration URL"
              description="Create an invite URL with an optional expiry and usage ceiling."
              icon={Link2}
              endpoint="/instance/registration-urls"
              fields={[
                { name: "label", label: "Label", required: true },
                { name: "expires_at", label: "Expires at (ISO 8601)" },
                { name: "max_uses", label: "Maximum uses", type: "number" },
                {
                  name: "approval_required",
                  label: "Require approval",
                  type: "switch",
                  defaultValue: "false",
                },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Create registration URL"
              buildBody={(values) => ({
                label: values.label,
                ...(values.expires_at ? { expires_at: values.expires_at } : {}),
                ...(values.max_uses ? { max_uses: Number(values.max_uses) } : {}),
                approval_required: values.approval_required === "true",
              })}
            />
            <AdminActionForm
              title="Delete registration URL"
              description="Immediately invalidate an existing invite link."
              icon={Link2}
              tone="rose"
              submitTone="danger"
              endpoint={(values) =>
                `/instance/registration-urls/${encodeURIComponent(values.registration_url_id)}`
              }
              method="DELETE"
              fields={[
                { name: "registration_url_id", label: "Registration URL ID", required: true },
                { name: "audit_reason", label: "Audit reason", required: true },
              ]}
              submitLabel="Delete registration URL"
              buildBody={() => undefined}
              confirm="Delete this registration URL?"
            />
            <AdminActionForm
              title="Update branding asset"
              description="Paste a base64 image or data URL. Leave the image empty to clear this asset."
              icon={Image}
              endpoint="/instance/config/branding-assets"
              fields={[
                {
                  name: "kind",
                  label: "Asset kind",
                  type: "select",
                  options: ["icon", "symbol", "logo", "wordmark", "favicon"],
                  required: true,
                },
                { name: "image", label: "Image data", type: "textarea" },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Save branding asset"
              buildBody={(values) => ({ kind: values.kind, image: values.image?.trim() || null })}
            />
          </div>
        </TabsContent>
      </Tabs>
    </AdminPageFrame>
  );
}
