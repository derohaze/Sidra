import { createFileRoute } from "@tanstack/react-router";
import { Gavel } from "lucide-react";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/moderation/bans")({ component: EnforcementPage });

function EnforcementPage() {
  return (
    <AdminApiTablePage
      title="Enforcement history"
      description="Look up every enforcement decision recorded for one account or community, newest first."
      endpoint="/enforcement-decisions"
      recordsKey="decisions"
      searchParams={["subject_type", "subject_id"]}
      requiredFilters={["subject_type", "subject_id"]}
      filterOptions={{ subject_type: ["user", "guild"] }}
      pagination={{ pageSize: 50, cursorKey: "decision_id" }}
      blockedTitle="Pick an account or community"
      blockedDescription="The enforcement API lists decisions per subject. Choose user or guild, enter its ID, then apply the filter."
      emptyTitle="No enforcement decisions"
      emptyDescription="This subject has no enforcement decisions recorded."
      icon={Gavel}
      columns={[
        { key: "decision_id", label: "Decision ID" },
        { key: "subject_type", label: "Subject type" },
        { key: "subject_id", label: "Subject ID" },
        { key: "kind", label: "Restriction" },
        { key: "status", label: "Status" },
        { key: "ends_at", label: "Ends" },
      ]}
      detailPath={(record) => `/decisions/${encodeURIComponent(String(record.decision_id))}`}
    />
  );
}
