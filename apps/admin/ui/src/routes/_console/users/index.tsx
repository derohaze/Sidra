import { createFileRoute } from "@tanstack/react-router";

import { UsersDirectory } from "@/components/console/UsersDirectory";

export const Route = createFileRoute("/_console/users/")({ component: UsersPage });

function UsersPage() {
  return <UsersDirectory />;
}
