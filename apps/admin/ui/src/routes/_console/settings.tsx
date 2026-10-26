import { createFileRoute } from "@tanstack/react-router";
import { CreditCard, Image, Link2, Mail, Settings2 } from "lucide-react";

import {
  AdminActionForm,
  AdminBillingConfigPage,
  AdminJsonConfigPage,
  AdminPageFrame,
} from "@/components/console/AdminApiPage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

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
                  options: ["none", "starttls", "tls"],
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
              description="Paste a base64 image or data URL supported by the instance API."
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
                { name: "image", label: "Image data", type: "textarea", required: true },
                { name: "audit_reason", label: "Audit reason" },
              ]}
              submitLabel="Save branding asset"
              buildBody={(values) => ({ kind: values.kind, image: values.image })}
            />
          </div>
        </TabsContent>
      </Tabs>
    </AdminPageFrame>
  );
}
