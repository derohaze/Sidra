import { createFileRoute } from "@tanstack/react-router";

import { AdminActionForm, AdminApiTablePage } from "@/components/console/AdminApiPage";
import { runtimeConfig } from "@/runtime";

export const Route = createFileRoute("/_console/api-keys")({ component: ApiKeysPage });

function ApiKeysPage() {
  return (
    <div className="space-y-4">
      <AdminActionForm
        title="Create admin API key"
        description="The full secret is shown only in the creation response. You can grant only permissions available to your own account."
        endpoint="/api-keys"
        fields={[
          { name: "name", label: "Key name", required: true },
          { name: "expires_in_days", label: "Expires in days (optional)", type: "number" },
          { name: "acls", label: "Permissions", type: "checkboxes", required: true, options: runtimeConfig.availableAcls },
        ]}
        submitLabel="Create key"
        buildBody={(values) => ({ name: values.name, ...(values.expires_in_days ? { expires_in_days: Number(values.expires_in_days) } : {}), acls: values.acls.split(",").map((value) => value.trim()).filter(Boolean) })}
      />
      <AdminApiTablePage title="Admin API keys" description="Active keys and their metadata from the admin API." endpoint="/api-keys" recordsKey="keys" columns={[{ key: "key_id", label: "Key ID" }, { key: "name", label: "Name" }, { key: "acls", label: "ACLs" }, { key: "created_at", label: "Created" }, { key: "expires_at", label: "Expires" }, { key: "last_used_at", label: "Last used" }]} rowActions={[{ label: "Revoke", method: "DELETE", endpoint: (record) => `/api-keys/${encodeURIComponent(String(record.key_id))}`, confirm: "Revoke this API key? Requests using it will stop working." }]} />
    </div>
  );
}
