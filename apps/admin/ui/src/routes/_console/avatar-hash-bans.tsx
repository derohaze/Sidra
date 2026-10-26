import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/avatar-hash-bans")({ component: () => <BlocklistWorkspace initialType="avatar-hash" /> });
