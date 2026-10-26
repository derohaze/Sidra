import { beforeEach, describe, expect, it } from "vitest";

import { canAccessNavPath, navGroups } from "@/components/console/nav";
import { runtimeConfig } from "@/runtime";

describe("admin navigation permissions", () => {
  beforeEach(() => {
    runtimeConfig.availableAcls = ["REPORT_VIEW"];
  });

  it("shows only pages covered by the signed-in admin permissions", () => {
    expect(canAccessNavPath("/reports")).toBe(true);
    expect(canAccessNavPath("/users")).toBe(false);
  });

  it("treats a wildcard grant as full access", () => {
    runtimeConfig.availableAcls = ["*"];
    expect(canAccessNavPath("/reports")).toBe(true);
    expect(canAccessNavPath("/settings")).toBe(true);
  });

  it("uses a unique Hugeicons glyph for every navigation page and calls the home page Overview", () => {
    const items = navGroups.flatMap((group) => group.items);
    expect(items[0].label).toBe("Overview");
    expect(new Set(items.map((item) => item.icon)).size).toBe(items.length);
  });

});
