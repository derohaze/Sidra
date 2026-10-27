import { createFileRoute } from "@tanstack/react-router";

import { AdminApiTablePage } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/jobs")({ component: JobsPage });

function JobsPage() {
  return (
    <AdminApiTablePage
      title="Jobs"
      description="Browse the last 60 days of queued, running, completed and failed work from the job ledger."
      endpoint="/jobs?limit=50&max_lookback_days=60"
      recordsKey="jobs"
      searchParams={["status", "task_type", "requested_by_user_id"]}
      filterOptions={{ status: ["queued", "running", "succeeded", "cancelled", "deadletter"] }}
      pagination={{
        pageSize: 50,
        nextCursorParams: {
          bucket_day: "cursor_bucket_day",
          created_at: "cursor_created_at",
          job_id: "cursor_job_id",
        },
      }}
      columns={[
        { key: "job_id", label: "Job ID" },
        { key: "task_type", label: "Task" },
        { key: "status", label: "Status" },
        { key: "progress_message", label: "Progress" },
        { key: "created_at", label: "Created" },
      ]}
      detailPath={(record) => `/jobs/${encodeURIComponent(String(record.job_id))}`}
      rowActions={[
        {
          label: "Cancel",
          method: "PUT",
          endpoint: (record) => `/jobs/${encodeURIComponent(String(record.job_id))}/cancellation`,
          confirm: "Request cancellation for this job?",
        },
      ]}
    />
  );
}
