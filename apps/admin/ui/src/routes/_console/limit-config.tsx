import { createFileRoute } from "@tanstack/react-router";

import { AdminJsonConfigPage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/limit-config")({ component: LimitConfigPage });

function LimitConfigPage() {
  return <AdminJsonConfigPage title="Limit configuration" description="Read and update the live instance rate and capacity limits through the existing limit configuration API." endpoint="/limit-config" method="PUT" recordKey="limit_config" bodyKey="limit_config" />;
}
