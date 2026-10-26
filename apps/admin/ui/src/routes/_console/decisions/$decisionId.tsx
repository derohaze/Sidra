import { createFileRoute } from "@tanstack/react-router";
import { Gavel, MessageSquarePlus } from "lucide-react";

import {
  AdminActionForm,
  AdminApiDetailPage,
  AdminApiTablePage,
} from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/decisions/$decisionId")({
  component: DecisionDetailPage,
});

function DecisionDetailPage() {
  const { decisionId } = Route.useParams();
  const endpoint = `/enforcement-decisions/${encodeURIComponent(decisionId)}`;

  return (
    <AdminApiDetailPage
      title="Enforcement decision"
      description="Decision, evidence, current status and review notes from the admin API."
      endpoint={endpoint}
      recordKey="decision"
    >
      <div className="grid gap-3 xl:grid-cols-2">
        <AdminActionForm
          title="End decision"
          description="Lift or reverse the current restriction and notify the account holder."
          icon={Gavel}
          tone="rose"
          submitTone="danger"
          endpoint={`${endpoint}/end`}
          submitLabel="End decision"
          fields={[
            {
              name: "outcome",
              label: "Outcome",
              type: "select",
              options: ["lifted", "reversed"],
              optionLabels: { lifted: "Restriction lifted", reversed: "Decision reversed" },
              required: true,
            },
            { name: "statement", label: "Statement", type: "textarea", required: true },
          ]}
          confirm="End this enforcement decision?"
        />
        <AdminActionForm
          title="Add decision note"
          description="Internal context for future reviewers."
          icon={MessageSquarePlus}
          tone="sky"
          endpoint={`${endpoint}/notes`}
          submitLabel="Add note"
          fields={[{ name: "body", label: "Note", type: "textarea", required: true }]}
        />
      </div>
      <AdminApiTablePage
        embedded
        title="Decision notes"
        description="Notes already attached to this decision."
        endpoint={endpoint}
        recordsKey="notes"
        columns={[
          { key: "author_id", label: "Author" },
          { key: "body", label: "Note" },
          { key: "created_at", label: "Created" },
        ]}
      />
    </AdminApiDetailPage>
  );
}
