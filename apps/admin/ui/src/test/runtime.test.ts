import { describe, expect, it } from "vitest";

import { adminLoginPath, hasAdminSession, type AdminRuntimeConfig } from "@/runtime";

const runtimeConfig: AdminRuntimeConfig = {
  basePath: "",
  fontStylesheet: "",
  csrfToken: "",
  authenticated: false,
  availableAcls: [],
};

describe("admin runtime session gate", () => {
  it("distinguishes an authenticated admin page from an anonymous CSRF token", () => {
    expect(hasAdminSession(runtimeConfig)).toBe(false);
    expect(hasAdminSession({ ...runtimeConfig, csrfToken: "anonymous-csrf-token" })).toBe(false);
    expect(hasAdminSession({ ...runtimeConfig, authenticated: true })).toBe(true);
  });

  it("builds the login path under the configured admin base path", () => {
    expect(adminLoginPath(runtimeConfig)).toBe("/login");
    expect(adminLoginPath({ ...runtimeConfig, basePath: "/admin/" })).toBe("/admin/login");
  });
});
