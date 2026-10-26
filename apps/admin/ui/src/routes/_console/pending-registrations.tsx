import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/pending-registrations")({ component: PendingRegistrationsPage });

function PendingRegistrationsPage() {
  return <AdminApiTablePage title="Pending registrations" description="Approve or reject pending registrations using the registration review API." endpoint="/instance/pending-registrations" recordsKey="pending_registrations" columns={[{ key: "user_id", label: "User ID" }, { key: "username", label: "Username" }, { key: "email", label: "Email" }, { key: "requested_at", label: "Requested" }, { key: "client_ip", label: "Client IP" }]} rowActions={[
    { label: "Approve", method: "PATCH", endpoint: (record) => `/instance/pending-registrations/${encodeURIComponent(String(record.user_id))}`, body: () => ({ status: "approved" }) },
    { label: "Reject", method: "PATCH", endpoint: (record) => `/instance/pending-registrations/${encodeURIComponent(String(record.user_id))}`, body: () => ({ status: "rejected" }), confirm: "Reject this registration?" },
  ]} />;
}
