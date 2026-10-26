import { createFileRoute, Link } from "@tanstack/react-router";
import { ExternalLink, KeyRound, ShieldCheck, UserRound } from "lucide-react";

import {
  AdminActionForm,
  AdminApiDetailPage,
  type AdminRecord,
} from "@/components/console/AdminApiPage";
import { hasAvailableAcl } from "@/components/console/nav";
import { Pill } from "@/components/console/primitives";

export const Route = createFileRoute("/_console/applications/$applicationId")({
  component: ApplicationDetailPage,
});

function ApplicationDetailPage() {
  const { applicationId } = Route.useParams();
  const endpoint = `/applications/${encodeURIComponent(applicationId)}`;

  return (
    <AdminApiDetailPage
      title="Application"
      description="OAuth application identity, bot account, credentials and redirect configuration."
      endpoint={endpoint}
      recordKey="application"
      render={(record: AdminRecord) => {
        const ownerId = String(record.owner_user_id ?? "");
        const botUserId = String(record.bot_user_id ?? "");
        const redirectUris = Array.isArray(record.oauth2_redirect_uris)
          ? record.oauth2_redirect_uris.map(String)
          : [];

        return (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              <section className="min-w-0 rounded-xl border border-border/80 bg-card p-3 shadow-card">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold tracking-tight">OAuth redirect URIs</h2>
                  <Pill tone={redirectUris.length ? "mint" : "neutral"}>
                    {redirectUris.length} registered
                  </Pill>
                </div>
                {redirectUris.length ? (
                  <ul className="mt-2 space-y-1.5">
                    {redirectUris.map((uri, index) => (
                      <li
                        key={`${uri}-${index}`}
                        className="flex items-start gap-2 rounded-md border border-border/60 bg-muted/20 px-2 py-1.5"
                      >
                        <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" />
                        <code className="min-w-0 break-all font-mono text-[13.5px] text-foreground">
                          {uri}
                        </code>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-[14px] text-muted-foreground">
                    No OAuth redirect URIs are registered for this application.
                  </p>
                )}
              </section>

              <section className="min-w-0 rounded-xl border border-border/80 bg-card p-3 shadow-card">
                <h2 className="text-[15px] font-semibold tracking-tight">Credential state</h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Pill tone={record.has_client_secret === true ? "mint" : "neutral"} dot>
                    Client secret {record.has_client_secret === true ? "configured" : "not set"}
                  </Pill>
                  <Pill tone={record.has_bot_token === true ? "mint" : "neutral"} dot>
                    Bot token {record.has_bot_token === true ? "configured" : "not set"}
                  </Pill>
                  <Pill tone={record.bot_is_public === true ? "sky" : "neutral"}>
                    {record.bot_is_public === true ? "Public bot" : "Private bot"}
                  </Pill>
                  <Pill tone="neutral">
                    {record.bot_require_code_grant === true ? "Code grant required" : "Code grant optional"}
                  </Pill>
                </div>
                <div className="mt-3 flex flex-wrap gap-3 border-t border-border/60 pt-2">
                  {ownerId ? (
                    <>
                      <Link
                        to={`/users/${encodeURIComponent(ownerId)}` as never}
                        className="inline-flex items-center gap-1 text-[13.5px] font-medium text-brand hover:underline"
                      >
                        <UserRound className="h-3 w-3" /> Open owner account
                      </Link>
                      {hasAvailableAcl("application:list:by_owner") ? (
                        <Link
                          to={`/applications?owner_id=${encodeURIComponent(ownerId)}` as never}
                          className="inline-flex items-center gap-1 text-[13.5px] font-medium text-brand hover:underline"
                        >
                          <KeyRound className="h-3 w-3" /> All apps by owner
                        </Link>
                      ) : null}
                    </>
                  ) : null}
                  {botUserId ? (
                    <Link
                      to={`/users/${encodeURIComponent(botUserId)}` as never}
                      className="inline-flex items-center gap-1 text-[13.5px] font-medium text-brand hover:underline"
                    >
                      <ShieldCheck className="h-3 w-3" /> Open bot account
                    </Link>
                  ) : null}
                </div>
              </section>
            </div>

            {hasAvailableAcl("application:transfer_ownership") ? (
              <AdminActionForm
                title="Transfer ownership"
                description="Transfers this application to another user and records the change in the audit log."
                icon={UserRound}
                tone="ember"
                endpoint={endpoint}
                method="PATCH"
                fields={[
                  { name: "new_owner_id", label: "New owner user ID", required: true },
                  { name: "audit_reason", label: "Audit reason" },
                ]}
                submitLabel="Transfer ownership"
                buildBody={(values) => ({ new_owner_id: values.new_owner_id })}
                confirm="Transfer this application to the new owner?"
              />
            ) : null}
          </>
        );
      }}
    />
  );
}
