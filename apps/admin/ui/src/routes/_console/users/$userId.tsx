import { createFileRoute } from "@tanstack/react-router";

import { AdminApiDetailPage } from "@/components/console/AdminApiPage";
import { UserWorkspace } from "@/components/console/UserWorkspace";

export const Route = createFileRoute("/_console/users/$userId")({ component: UserDetailPage });

function UserDetailPage() {
  const { userId } = Route.useParams();
  const endpoint = `/users/${encodeURIComponent(userId)}`;

  return (
    <AdminApiDetailPage
      title="User account"
      description="Account profile, moderation state and administrative tools backed by the admin API."
      endpoint={endpoint}
      recordKey="users"
      hideDetails
      render={(record, { reload }) => (
        <UserWorkspace record={record} endpoint={endpoint} reload={reload} />
      )}
    />
  );
}
