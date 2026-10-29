import {PremiumFlags} from "@sidra/constants/src/UserConstants.ts";

export function blocklistFieldValue(field: string, value: string): unknown {
  const trimmed = value.trim();
  if (field === "match_subdomains") return value === "true";
  if (!trimmed) return undefined;
  if (field === "severity" || field === "duration_hours") return Number(trimmed);
  if (field === "hashes" || field === "substrings") {
    return trimmed.split(/[\n,]/).map((entry) => entry.trim()).filter(Boolean);
  }
  return trimmed;
}
const USER_FLAGS_REQUIRING_MODERATION = new Set([
  "64",
  "17179869184",
  "274877906944",
  "281474976710656",
]);
const USER_FLAGS_OWNED_BY_ENFORCEMENT = new Set(["64", "281474976710656"]);

export function canToggleUserFlag(flag: string, enabled: boolean, hasTemporaryBan: boolean): boolean {
  if (!enabled) return !USER_FLAGS_REQUIRING_MODERATION.has(flag);
  if (flag === "17179869184" || USER_FLAGS_OWNED_BY_ENFORCEMENT.has(flag)) return false;
  if (flag === "274877906944" && hasTemporaryBan) return false;
  return true;
}

export function canTogglePremiumFlag(flag: string, enabled: boolean): boolean {
	return Number(flag) !== PremiumFlags.PURCHASE_DISABLED || enabled;
}

export function encodePremiumFlagChanges(
  added: string[],
  removed: string[],
  allowedFlags: ReadonlySet<string>,
): { add_flags: number[]; remove_flags: number[] } {
  const encode = (flags: string[]) =>
    flags.map((flag) => {
      const value = Number(flag);
      if (!allowedFlags.has(flag) || !Number.isSafeInteger(value) || value <= 0) {
        throw new Error(`Invalid premium flag: ${flag}`);
      }
      return value;
    });
  return { add_flags: encode(added), remove_flags: encode(removed) };
}
