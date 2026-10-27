import { describe, expect, it } from "vitest";

import { blocklistFieldValue, canTogglePremiumFlag, canToggleUserFlag } from "@/lib/admin-values";
import { USER_FLAGS_ADDABLE, USER_FLAGS_BULK_REMOVABLE } from "@/components/console/admin-options";

describe("admin form value encoding", () => {
  it("converts numeric blocklist fields to numbers", () => {
    expect(blocklistFieldValue("duration_hours", "24")).toBe(24);
    expect(blocklistFieldValue("severity", "3")).toBe(3);
  });

  it("converts multi-value blocklist fields to trimmed arrays", () => {
    expect(blocklistFieldValue("hashes", " abcd1234\n\n  aaaa1111 ")).toEqual(["abcd1234", "aaaa1111"]);
    expect(blocklistFieldValue("substrings", "spam, scam")).toEqual(["spam", "scam"]);
  });

  it("keeps enforcement-owned account flags out of manual updates", () => {
    expect(canToggleUserFlag("64", false, false)).toBe(false);
    expect(canToggleUserFlag("64", true, false)).toBe(false);
    expect(canToggleUserFlag("17179869184", true, false)).toBe(false);
    expect(canToggleUserFlag("274877906944", true, true)).toBe(false);
    expect(canToggleUserFlag("281474976710656", true, false)).toBe(false);
    expect(USER_FLAGS_ADDABLE).not.toContain("64");
    expect(USER_FLAGS_ADDABLE).not.toContain("17179869184");
    expect(USER_FLAGS_BULK_REMOVABLE).not.toContain("17179869184");
  });

  it("allows clearing but not adding the premium purchase disable flag", () => {
    expect(canTogglePremiumFlag("64", false)).toBe(true);
    expect(canTogglePremiumFlag("64", true)).toBe(false);
  });
});
