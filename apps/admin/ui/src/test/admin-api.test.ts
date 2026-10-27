import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminApi, adminApiRequest } from "@/lib/admin-api";
import { runtimeConfig } from "@/runtime";

describe("admin API client", () => {
  beforeEach(() => {
    runtimeConfig.basePath = "/admin";
    runtimeConfig.csrfToken = "csrf-test-token";
    runtimeConfig.availableAcls = [];
    vi.restoreAllMocks();
  });

  it("uses the same-origin protected proxy and includes query parameters", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ users: [] }), { headers: { "content-type": "application/json" } }),
    );

    await expect(adminApi.get("/users?user_id=123")).resolves.toEqual({ users: [] });

    expect(fetch).toHaveBeenCalledWith(
      "http://localhost:3000/admin/api/admin/users?user_id=123",
      expect.objectContaining({ method: "GET", credentials: "same-origin" }),
    );
  });

  it("sends the server-provided CSRF token on writes", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { headers: { "content-type": "application/json" } }),
    );

    await adminApi.post("/system-dms", { content: "Test", user_ids: ["123"] }, "reviewed request");

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(url).toBe("http://localhost:3000/admin/api/admin/system-dms");
    expect(init).toMatchObject({ method: "POST", credentials: "same-origin", body: JSON.stringify({ content: "Test", user_ids: ["123"] }) });
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("x-csrf-token")).toBe("csrf-test-token");
    expect(headers.get("x-audit-log-reason")).toBe("reviewed request");
  });

  it("preserves non-Latin audit reasons through the HTTP header", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ success: true }), { headers: { "content-type": "application/json" } }),
    );
    const reason = "مراجعة طلب إداري";

    await adminApi.patch("/users/123/flags", { add_flags: ["8"] }, reason);

    const [, init] = fetch.mock.calls[0];
    const header = new Headers(init?.headers).get("x-audit-log-reason") ?? "";
    const bytes = Uint8Array.from(header, (character) => character.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe(reason);
  });

  it("rejects writes when the page has no CSRF token", async () => {
    runtimeConfig.csrfToken = "";
    const fetch = vi.spyOn(globalThis, "fetch");
    const request = adminApi.post("/system-dms", { content: "Test" });

    await expect(request).rejects.toMatchObject({ status: 403 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects paths that escape the admin API prefix", async () => {
    await expect(adminApiRequest("/../users")).rejects.toMatchObject({
      message: "Admin API paths must be absolute paths on this service.",
    });
    await expect(adminApiRequest("//example.com/users")).rejects.toMatchObject({
      message: "Admin API paths must be absolute paths on this service.",
    });
  });
});
