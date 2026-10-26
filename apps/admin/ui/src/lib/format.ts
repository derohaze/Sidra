const ACRONYMS: Record<string, string> = {
  acl: "ACL",
  api: "API",
  dm: "DM",
  id: "ID",
  ip: "IP",
  mfa: "MFA",
  nsfw: "NSFW",
  oauth: "OAuth",
  sha: "SHA",
  smtp: "SMTP",
  sso: "SSO",
  tls: "TLS",
  totp: "TOTP",
  url: "URL",
  utc: "UTC",
  uuid: "UUID",
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function humanizeLabel(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(
      (word) =>
        ACRONYMS[word.toLowerCase()] ??
        `${word[0]?.toUpperCase() ?? ""}${word.slice(1).toLowerCase()}`,
    )
    .join(" ");
}

export function formatCount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value.toLocaleString();
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value).toLocaleString();
  return "—";
}

export function formatCompactNumber(value: unknown) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return "—";
  return new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(
    number,
  );
}

export function toDate(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.valueOf()) ? undefined : value;
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? undefined : date;
  }
  if (typeof value !== "string" || !value.trim()) return undefined;
  // Numeric strings (flag masks, discriminators, snowflakes) are not dates.
  if (/^-?\d+(?:\.\d+)?$/.test(value.trim())) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? undefined : date;
}

export function formatDateTime(value: unknown) {
  const date = toDate(value);
  if (!date) return undefined;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 60 * 60 * 1000],
  ["month", 30 * 24 * 60 * 60 * 1000],
  ["week", 7 * 24 * 60 * 60 * 1000],
  ["day", 24 * 60 * 60 * 1000],
  ["hour", 60 * 60 * 1000],
  ["minute", 60 * 1000],
  ["second", 1000],
];

export function formatRelative(value: unknown) {
  const date = toDate(value);
  if (!date) return undefined;
  const delta = date.valueOf() - Date.now();
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(delta) >= size || unit === "second") {
      return relativeFormatter.format(Math.round(delta / size), unit);
    }
  }
  return "just now";
}

export function formatBytes(value: unknown) {
  const bytes = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let amount = bytes / 1024;
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

export function formatDuration(seconds: unknown) {
  const total = typeof seconds === "number" ? seconds : Number(seconds);
  if (!Number.isFinite(total) || total < 0) return "—";
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${Math.round(total)}s`;
}

export function formatDisplayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString();
  if (Array.isArray(value)) {
    return value.map((entry) => formatDisplayValue(entry)).filter(Boolean).join(" · ") || "None";
  }
  if (isRecord(value)) {
    return (
      Object.entries(value)
        .map(([key, nested]) => `${humanizeLabel(key)}: ${formatDisplayValue(nested)}`)
        .filter((entry) => !entry.endsWith(": Not set"))
        .join(" · ") || "None"
    );
  }
  if (typeof value === "string") {
    if (/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(value) || /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(value)) {
      return humanizeLabel(value);
    }
    const date = formatDateTime(value);
    if (date) return date;
    return value;
  }
  return String(value);
}

export function formatNodeId(value: unknown, index = 0) {
  if (typeof value !== "string" || !value.trim()) return `Node ${index + 1}`;
  const nodeId = value.trim();
  const separator = nodeId.indexOf("@");
  if (separator < 0) return nodeId;
  const name = nodeId.slice(0, separator);
  const host = nodeId.slice(separator + 1);
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host === "localhost" || host.includes(":")) {
    return name;
  }
  return host.split(".")[0] || nodeId;
}

export function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
}
