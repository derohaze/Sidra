import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/reports/")({ component: ReportsPage });

function ReportsPage() {
  return (
    <AdminApiTablePage
      title="Reports"
      description="Review reports returned by the moderation API. Open a report to resolve it, place a legal hold, or add an internal note."
      endpoint="/reports?status=pending&limit=50"
      recordsKey="reports"
      searchParams={["q", "status", "report_type", "category", "reporter_id", "reported_user_id", "reported_guild_id"]}
      pagination={{ pageSize: 50 }}
      columns={[
        { key: "report_id", label: "Report ID" },
        { key: "report_type", label: "Type" },
        { key: "category", label: "Category" },
        { key: "reporter_username", label: "Reporter" },
        { key: "reported_user_username", label: "Reported user" },
        { key: "reported_at", label: "Reported at" },
      ]}
      detailPath={(record) => `/reports/${encodeURIComponent(String(record.report_id))}`}
    />
  );
}
