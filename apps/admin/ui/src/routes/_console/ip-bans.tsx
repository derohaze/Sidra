import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/ip-bans")({ component: () => <BlocklistWorkspace initialType="ip" /> });
