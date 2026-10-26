import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Grid2x2, Search } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AdminApiTablePage, AdminPageFrame } from "@/components/console/AdminApiPage";
import { Field, TextInput } from "@/components/console/controls";
import { InlineAlert, Panel } from "@/components/console/primitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_console/applications")({ component: ApplicationsPage });

function ApplicationsPage() {
  const navigate = useNavigate();
  const initialSearch = new URLSearchParams(window.location.search);
  const initialOwnerId = initialSearch.get("owner_id") ?? "";
  const initialGuildId = initialSearch.get("guild_id") ?? "";
  const [applicationId, setApplicationId] = useState("");
  const [ownerId, setOwnerId] = useState(initialOwnerId);
  const [guildId, setGuildId] = useState(initialGuildId);
  const [listEndpoint, setListEndpoint] = useState(() => {
    if (initialOwnerId) return `/applications?owner_id=${encodeURIComponent(initialOwnerId)}`;
    if (initialGuildId) return `/applications?guild_id=${encodeURIComponent(initialGuildId)}`;
    return "";
  });
  const [searchError, setSearchError] = useState("");

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const app = applicationId.trim();
    const owner = ownerId.trim();
    const guild = guildId.trim();
    const selected = [Boolean(app), Boolean(owner), Boolean(guild)].filter(Boolean).length;
    if (selected !== 1) {
      setSearchError("Search by one application ID, owner ID or guild ID.");
      setListEndpoint("");
      return;
    }
    setSearchError("");
    if (app) {
      void navigate({ to: `/applications/${encodeURIComponent(app)}` as never });
      return;
    }
    const params = new URLSearchParams(owner ? { owner_id: owner } : { guild_id: guild });
    setListEndpoint(`/applications?${params}`);
  }

  return (
    <AdminPageFrame
      title="Applications"
      description="Look up an OAuth application or list applications by owner or guild."
    >
      <Panel
        title="Application lookup"
        subtitle="Enter exactly one identifier to search."
        icon={Search}
        padded
      >
        <form className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" onSubmit={search}>
          <Field label="Application ID">
            <TextInput
              value={applicationId}
              onChange={(event) => setApplicationId(event.target.value)}
              placeholder="Open a specific app"
            />
          </Field>
          <Field label="Owner user ID">
            <TextInput value={ownerId} onChange={(event) => setOwnerId(event.target.value)} />
          </Field>
          <Field label="Guild ID">
            <TextInput value={guildId} onChange={(event) => setGuildId(event.target.value)} />
          </Field>
          <div className="flex items-end">
            <Button type="submit">
              <Search className="h-3 w-3" /> Search applications
            </Button>
          </div>
          {searchError ? (
            <div className="sm:col-span-2 xl:col-span-4">
              <InlineAlert tone="danger">{searchError}</InlineAlert>
            </div>
          ) : null}
        </form>
      </Panel>

      {listEndpoint ? (
        <AdminApiTablePage
          embedded
          title="Matching applications"
          description="Open an application to review its owner, bot, credentials, redirect URIs and actions."
          endpoint={listEndpoint}
          recordsKey="applications"
          columns={[
            { key: "id", label: "Application ID" },
            { key: "name", label: "Name" },
            { key: "owner_username", label: "Owner" },
            { key: "bot_username", label: "Bot" },
            { key: "has_client_secret", label: "Client secret" },
            { key: "has_bot_token", label: "Bot token" },
          ]}
          detailPath={(record) => `/applications/${encodeURIComponent(String(record.id))}`}
          icon={Grid2x2}
        />
      ) : (
        <Panel title="Matching applications" padded={false}>
          <div className="px-4 py-8 text-center">
            <p className="text-[15px] font-medium text-foreground">Search to see applications</p>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">
              Results include credentials state and links to the application workspace.
            </p>
          </div>
        </Panel>
      )}
    </AdminPageFrame>
  );
}
