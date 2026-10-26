import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/phrase-bans")({ component: () => <BlocklistWorkspace initialType="phrase" /> });
