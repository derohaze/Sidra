import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminActionForm } from "@/components/console/AdminApiPage";
import { runtimeConfig } from "@/runtime";

describe("admin action forms", () => {
  beforeEach(() => {
    runtimeConfig.basePath = "/admin";
    runtimeConfig.csrfToken = "csrf-test-token";
    vi.restoreAllMocks();
  });

  it("sends the entered action body and audit reason through the protected API proxy", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        headers: { "content-type": "application/json" },
      }),
    );

    render(
      <AdminActionForm
        title="Apply feature limit"
        endpoint="/users/123/feature-limits"
        method="PUT"
        fields={[
          { name: "payload", label: "Feature limit request JSON", type: "textarea", required: true },
          { name: "audit_reason", label: "Audit reason", required: true },
        ]}
        submitLabel="Apply limit"
        buildBody={(values) => JSON.parse(values.payload)}
      />,
    );

    fireEvent.change(screen.getByLabelText("Feature limit request JSON"), {
      target: { value: JSON.stringify({ limit: "direct_messages" }) },
    });
    fireEvent.change(screen.getByLabelText("Audit reason"), {
      target: { value: "Reviewed request" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply limit" }));

    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    const [url, init] = fetch.mock.calls[0];
    const headers = new Headers(init?.headers);

    expect(url).toBe("http://localhost:3000/admin/api/admin/users/123/feature-limits");
    expect(init).toMatchObject({
      method: "PUT",
      credentials: "same-origin",
      body: JSON.stringify({ limit: "direct_messages" }),
    });
    expect(headers.get("x-csrf-token")).toBe("csrf-test-token");
    expect(headers.get("x-audit-log-reason")).toBe("Reviewed request");
  });
});
