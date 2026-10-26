import { createFileRoute } from "@tanstack/react-router";
import { Gavel } from "lucide-react";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/decisions/")({ component: DecisionsPage });

function DecisionsPage() {
  return (
    <AdminApiTablePage
      title="Enforcement review queue"
      description="Automated decisions waiting for a person to review. Open a decision to inspect its evidence, notes and status. Use Enforcement history to review one account or community."
      endpoint="/enforcement-decisions?review_queue=true"
      recordsKey="decisions"
      pagination={{ pageSize: 50, cursorKey: "decision_id" }}
      icon={Gavel}
      emptyTitle="Review queue is clear"
      emptyDescription="No automated enforcement decisions are waiting for review."
      columns={[
        { key: "decision_id", label: "Decision ID" },
        { key: "subject_type", label: "Subject type" },
        { key: "subject_name", label: "Subject" },
        { key: "kind", label: "Action" },
        { key: "status", label: "Status" },
        { key: "created_at", label: "Created" },
      ]}
      detailPath={(record) => `/decisions/${encodeURIComponent(String(record.decision_id))}`}
    />
  );
}
