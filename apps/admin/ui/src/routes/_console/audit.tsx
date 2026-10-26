import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/audit")({ component: AuditPage });

function AuditPage() {
  return <AdminApiTablePage title="Audit logs" description="Search and inspect admin actions recorded by the API." endpoint="/audit-logs" recordsKey="logs" searchParams={["q", "admin_user_id", "target_type", "target_id", "access"]} pagination={{ pageSize: 50 }} columns={[{ key: "created_at", label: "Time" }, { key: "admin_user_id", label: "Admin" }, { key: "action", label: "Action" }, { key: "target_type", label: "Target type" }, { key: "target_id", label: "Target ID" }, { key: "audit_log_reason", label: "Reason" }]} />;
}
