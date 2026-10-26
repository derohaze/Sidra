import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/url-domain-bans")({ component: () => <BlocklistWorkspace initialType="url-domain" /> });
