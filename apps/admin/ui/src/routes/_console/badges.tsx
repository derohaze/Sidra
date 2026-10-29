import { createFileRoute } from "@tanstack/react-router";

import { CosmeticCatalog } from "@/components/console/CosmeticCatalog";

export const Route = createFileRoute("/_console/badges")({ component: () => <CosmeticCatalog kind="badge" /> });
