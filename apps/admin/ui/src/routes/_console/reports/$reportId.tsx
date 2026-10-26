import { createFileRoute } from "@tanstack/react-router";
import { Gavel, MessageSquarePlus, Scale } from "lucide-react";

import {
  AdminActionForm,
  AdminApiDetailPage,
  AdminApiTablePage,
} from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/reports/$reportId")({ component: ReportDetailPage });

function ReportDetailPage() {
  const { reportId } = Route.useParams();
  const id = encodeURIComponent(reportId);
  const endpoint = `/reports/${id}`;

  return (
    <AdminApiDetailPage
      title="Report detail"
      description="Report data and message context returned by the moderation API."
      endpoint={endpoint}
      recordKey="report"
    >
      <div className="grid gap-3 xl:grid-cols-2">
        <AdminActionForm
          title="Resolve report"
          description="Set the resolution and optionally include a comment in the reporter notice."
          icon={Scale}
          tone="brand"
          endpoint={endpoint}
          method="PATCH"
          submitLabel="Save report"
          fields={[
            {
              name: "resolution",
              label: "Resolution",
              type: "select",
              options: ["actioned", "no_violation", "duplicate"],
              required: true,
            },
            {
              name: "outcome",
              label: "Action outcome",
              type: "select",
              options: ["removed", "warned", "restricted", "action_taken"],
              required: true,
              visibleWhen: { field: "resolution", value: "actioned" },
            },
            {
              name: "duplicate_of",
              label: "Original report ID",
              required: true,
              visibleWhen: { field: "resolution", value: "duplicate" },
            },
            { name: "public_comment", label: "Public comment", type: "textarea" },
            {
              name: "notify_reporter",
              label: "Include public comment in reporter notice",
              type: "switch",
              defaultValue: "true",
            },
          ]}
          buildBody={(values) => ({
            status: "resolved",
            resolution: values.resolution,
            ...(values.resolution === "actioned"
              ? { outcome: values.outcome }
              : values.resolution === "no_violation"
                ? { outcome: "no_violation" }
                : { duplicate_of: values.duplicate_of }),
            public_comment: values.public_comment || undefined,
            notify_reporter: values.notify_reporter === "true",
          })}
        />
        <div className="space-y-3">
          <AdminActionForm
            title="Internal note"
            description="Visible to administrators reviewing this report."
            icon={MessageSquarePlus}
            tone="sky"
            endpoint={`${endpoint}/notes`}
            submitLabel="Add note"
            successMessage="Internal note added"
            fields={[{ name: "body", label: "Note", type: "textarea", required: true }]}
          />
          <AdminActionForm
            title="Legal hold"
            description="Preserve report evidence until the specified date."
            icon={Gavel}
            tone="ember"
            endpoint={`${endpoint}/legal-hold`}
            submitLabel="Apply legal hold"
            fields={[
              {
                name: "legal_hold_until",
                label: "Hold until (ISO 8601)",
                required: true,
                placeholder: "2026-12-31T23:59:59Z",
              },
              {
                name: "legal_hold_reason",
                label: "Reason",
                type: "textarea",
                required: true,
              },
            ]}
          />
        </div>
      </div>
      <AdminApiTablePage
        embedded
        title="Report notes"
        description="Internal notes attached to this report."
        endpoint={`${endpoint}/notes`}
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
