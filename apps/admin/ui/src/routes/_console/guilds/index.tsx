import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/guilds/")({ component: GuildsPage });

function GuildsPage() {
  return (
    <AdminApiTablePage
      title="Guilds"
      description="Search communities from the admin API and open a guild to review its settings and members."
      endpoint="/guilds?limit=50"
      recordsKey="guilds"
      searchParam="q"
      pagination={{ pageSize: 50 }}
      columns={[
        { key: "id", label: "Guild ID" },
        { key: "name", label: "Name" },
        { key: "owner_username", label: "Owner" },
        { key: "member_count", label: "Members" },
        { key: "nsfw", label: "NSFW" },
      ]}
      detailPath={(record) => `/guilds/${encodeURIComponent(String(record.id))}`}
    />
  );
}
