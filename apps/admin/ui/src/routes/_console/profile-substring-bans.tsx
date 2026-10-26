import { createFileRoute } from "@tanstack/react-router";
import { BlocklistWorkspace } from "@/components/console/BlocklistWorkspace";
export const Route = createFileRoute("/_console/profile-substring-bans")({ component: () => <BlocklistWorkspace initialType="profile-substring" /> });
