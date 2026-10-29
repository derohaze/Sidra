import { createFileRoute } from "@tanstack/react-router";

import { CosmeticCatalog } from "@/components/console/CosmeticCatalog";

export const Route = createFileRoute("/_console/profile-effects")({ component: () => <CosmeticCatalog kind="profile_effect" /> });
