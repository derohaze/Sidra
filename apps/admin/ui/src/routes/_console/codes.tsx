import { createFileRoute } from "@tanstack/react-router";

import { AdminActionForm, AdminPageFrame } from "@/components/console/AdminApiPage";

export const Route = createFileRoute("/_console/codes")({ component: GiftCodesPage });

function GiftCodesPage() {
  return (
    <AdminPageFrame title="Gift codes" description="Generate premium gift code batches using the existing billing administration API.">
      <AdminActionForm
        title="Generate codes"
        description="The API returns the generated codes in the response. Save them securely after creation."
        endpoint="/gift-codes"
        fields={[
          { name: "count", label: "Number of codes", type: "number", required: true },
          { name: "duration_type", label: "Duration type", type: "select", options: ["days", "weeks", "months", "years", "lifetime"], required: true },
          { name: "duration_quantity", label: "Duration quantity", type: "number", required: true },
        ]}
        submitLabel="Generate batch"
        buildBody={(values) => ({ count: Number(values.count), duration_type: values.duration_type, duration_quantity: Number(values.duration_quantity) })}
      />
    </AdminPageFrame>
  );
}
