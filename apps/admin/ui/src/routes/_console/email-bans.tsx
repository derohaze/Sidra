import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/email-bans")({ component: () => <BlocklistWorkspace initialType="email" /> });
