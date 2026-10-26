import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/jobs")({ component: JobsPage });

function JobsPage() {
  return <AdminApiTablePage title="Jobs" description="Inspect queued, running, completed, and failed work from the job ledger." endpoint="/jobs?limit=50" recordsKey="jobs" searchParams={["status", "task_type", "requested_by_user_id"]} columns={[{ key: "job_id", label: "Job ID" }, { key: "task_type", label: "Task" }, { key: "status", label: "Status" }, { key: "progress_message", label: "Progress" }, { key: "created_at", label: "Created" }]} detailPath={(record) => `/jobs/${encodeURIComponent(String(record.job_id))}`} rowActions={[{ label: "Cancel", method: "PUT", endpoint: (record) => `/jobs/${encodeURIComponent(String(record.job_id))}/cancellation`, confirm: "Request cancellation for this job?" }]} />;
}
