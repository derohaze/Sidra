import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/users/")({ component: UsersPage });

function UsersPage() {
  return (
    <AdminApiTablePage
      title="Users"
      description="Search user accounts through the existing admin API and open a record to inspect account data and tools."
      endpoint="/users?limit=50"
      recordsKey="users"
      searchParams={["q", "user_id", "email", "last_active_ip"]}
      pagination={{ pageSize: 50 }}
      columns={[
        { key: "id", label: "User ID" },
        { key: "username", label: "Username" },
        { key: "global_name", label: "Display name" },
        { key: "email", label: "Email" },
        { key: "last_active_at", label: "Last active" },
      ]}
      detailPath={(record) => `/users/${encodeURIComponent(String(record.id))}`}
    />
  );
}
