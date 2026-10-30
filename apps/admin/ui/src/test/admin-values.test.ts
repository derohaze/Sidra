import { describe, expect, it } from "vitest";

import { blocklistFieldValue, canTogglePremiumFlag, canToggleUserFlag, encodePremiumFlagChanges } from "@/lib/admin-values";
import { USER_FLAGS_ADDABLE, USER_FLAGS_BULK_REMOVABLE } from "@/components/console/admin-options";
import { emptyDraft } from "@/components/console/CosmeticCatalog";

describe("admin form value encoding", () => {
  it.each(["badge", "avatar_frame", "profile_effect"] as const)("starts a %s draft with a safe renderer", (kind) => {
    const draft = emptyDraft(kind);

    expect(draft.renderer).not.toBe("");
    expect(JSON.parse(draft.rendererConfig)).toEqual(expect.any(Object));
  });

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
    expect(canTogglePremiumFlag("64", false)).toBe(false);
    expect(canTogglePremiumFlag("64", true)).toBe(true);
    expect(canTogglePremiumFlag("2", false)).toBe(true);
    expect(canTogglePremiumFlag("2", true)).toBe(true);
  });

  it("sends premium flags as validated numbers while account flags remain strings", () => {
    expect(encodePremiumFlagChanges(["2"], ["64"], new Set(["2", "64"]))).toEqual({
      add_flags: [2],
      remove_flags: [64],
    });
    expect(() => encodePremiumFlagChanges(["3"], [], new Set(["2", "64"]))).toThrow("Invalid premium flag");
  });
});
