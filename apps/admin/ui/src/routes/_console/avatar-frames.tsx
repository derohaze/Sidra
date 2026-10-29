import { createFileRoute } from "@tanstack/react-router";

import { CosmeticCatalog } from "@/components/console/CosmeticCatalog";

export const Route = createFileRoute("/_console/avatar-frames")({ component: () => <CosmeticCatalog kind="avatar_frame" /> });
