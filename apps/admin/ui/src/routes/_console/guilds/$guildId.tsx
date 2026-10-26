import { createFileRoute } from "@tanstack/react-router";

import { AdminApiDetailPage } from "@/components/console/AdminApiPage";
import { GuildWorkspace } from "@/components/console/GuildWorkspace";

export const Route = createFileRoute("/_console/guilds/$guildId")({ component: GuildDetailPage });

function GuildDetailPage() {
  const { guildId } = Route.useParams();
  const endpoint = `/guilds/${encodeURIComponent(guildId)}`;

  return (
    <AdminApiDetailPage
      title="Guild detail"
      description="Guild profile, configuration, moderation tools and related records from the admin API."
      endpoint={endpoint}
      recordKey="guild"
      hideDetails
      render={(record, { reload }) => (
        <GuildWorkspace record={record} endpoint={endpoint} reload={reload} />
      )}
    />
  );
}
