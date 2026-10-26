import { createFileRoute } from "@tanstack/react-router";

import { AdminActionForm, AdminPageFrame } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/system-dms")({ component: SystemDmsPage });

function SystemDmsPage() {
  return (
    <AdminPageFrame title="System DMs" description="Send a message through the existing system DM endpoint. The backend controls recipient eligibility and delivery.">
      <AdminActionForm
        title="Send system message"
        endpoint="/system-dms"
        fields={[
          { name: "content", label: "Message", type: "textarea", required: true },
          { name: "user_ids", label: "Recipient user IDs", type: "textarea", placeholder: "Enter one ID per line", visibleWhen: { field: "all_users", value: "false" } },
          { name: "all_users", label: "Send to all eligible users", type: "switch", defaultValue: "false" },
          { name: "audit_reason", label: "Audit reason" },
        ]}
        submitLabel="Send message"
        buildBody={(values) => ({ content: values.content, ...(values.all_users === "true" ? { all_users: true } : values.user_ids.trim() ? { user_ids: values.user_ids.split(/[\n,]/).map((id) => id.trim()).filter(Boolean) } : {}) })}
      />
    </AdminPageFrame>
  );
}
