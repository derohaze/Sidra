import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/file-sha-bans")({ component: () => <BlocklistWorkspace initialType="file-sha" /> });
