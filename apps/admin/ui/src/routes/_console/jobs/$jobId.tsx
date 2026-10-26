import { createFileRoute } from "@tanstack/react-router";
import { Ban } from "lucide-react";
import { toast } from "sonner";

import { AdminApiDetailPage } from "@/components/console/AdminApiPage";
import { confirmAction } from "@/components/console/confirm";
import { Button } from "@/components/ui/button";
import { getAdminApiErrorMessage, useAdminMutation } from "@/lib/use-admin-api";

export const Route = createFileRoute("/_console/jobs/$jobId")({ component: JobDetailPage });

function JobDetailPage() {
  const { jobId } = Route.useParams();
  const endpoint = `/jobs/${encodeURIComponent(jobId)}`;
  const { pending, run } = useAdminMutation();

  async function cancel() {
    const confirmed = await confirmAction({
      title: "Cancel background job",
      description: "The worker will stop at the next safe checkpoint. This cannot be undone.",
      confirmLabel: "Cancel job",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await run("PUT", `${endpoint}/cancellation`);
      toast.success("Job cancellation requested");
    } catch (error) {
      toast.error(getAdminApiErrorMessage(error));
    }
  }

  return (
    <AdminApiDetailPage
      title="Background job"
      description="Current job record, progress and its backend result."
      endpoint={endpoint}
      recordKey="job"
      actions={
        <Button variant="destructive" size="sm" disabled={pending} onClick={() => void cancel()}>
          <Ban className="h-3 w-3" /> Cancel job
        </Button>
      }
    />
  );
}
