import { runtimeConfig } from "@/runtime";

export class AdminApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

type AdminRequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: BodyInit;
  json?: unknown;
  auditReason?: string;
  signal?: AbortSignal;
};

function getApiUrl(path: string) {
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.split(/[?#]/, 1)[0].split("/").some((segment) => segment === "." || segment === "..")
  ) {
    throw new Error("Admin API paths must be absolute paths on this service.");
  }

  const basePath = runtimeConfig.basePath.replace(/\/$/, "");
  const apiPrefix = `${basePath}/api/admin`;
  const url = new URL(`${apiPrefix}${path}`, window.location.origin);
  if (url.origin !== window.location.origin || !url.pathname.startsWith(`${apiPrefix}/`)) {
    throw new Error("Admin API paths must stay inside the admin API.");
  }
  return url.href;
}

function getErrorMessage(payload: unknown, status: number) {
  if (payload && typeof payload === "object") {
    const message = Reflect.get(payload, "message");
    if (typeof message === "string" && message.trim()) return message;
  }
  return `The request failed (${status}).`;
}

export async function adminApiRequest<T>(path: string, options: AdminRequestOptions = {}) {
  const method = options.method ?? "GET";
  const headers = new Headers({ Accept: "application/json" });
  const init: RequestInit = {
    method,
    credentials: "same-origin",
    headers,
    signal: options.signal,
  };

  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    init.body = JSON.stringify(options.json);
  } else if (options.body !== undefined) {
    init.body = options.body;
  }

  if (options.auditReason?.trim()) {
    const encodedReason = new TextEncoder().encode(options.auditReason.trim());
    let headerValue = "";
    for (const byte of encodedReason) headerValue += String.fromCharCode(byte);
    headers.set("x-audit-log-reason", headerValue);
  }

  if (method !== "GET") {
    const csrfToken = runtimeConfig.csrfToken;
    if (!csrfToken) {
      throw new AdminApiError("Your security token is missing. Refresh the page and try again.", 403);
    }
    headers.set("x-csrf-token", csrfToken);
  }

  const response = await fetch(getApiUrl(path), init);
  if (response.redirected) {
    const redirectUrl = new URL(response.url);
    if (/\/(auth\/start|login)\/?$/.test(redirectUrl.pathname)) {
      window.location.assign(redirectUrl.href);
      throw new AdminApiError("Your admin session has expired.", 401);
    }
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => undefined)
    : await response.text();

  if (!response.ok) {
    throw new AdminApiError(getErrorMessage(payload, response.status), response.status);
  }

  return payload as T;
}

export const adminApi = {
  get: <T>(path: string, signal?: AbortSignal) => adminApiRequest<T>(path, { signal }),
  post: <T>(path: string, json?: unknown, auditReason?: string) =>
    adminApiRequest<T>(path, { method: "POST", json, auditReason }),
  postBody: <T>(path: string, body: BodyInit) =>
    adminApiRequest<T>(path, { method: "POST", body }),
  put: <T>(path: string, json?: unknown, auditReason?: string) =>
    adminApiRequest<T>(path, { method: "PUT", json, auditReason }),
  patch: <T>(path: string, json?: unknown, auditReason?: string) =>
    adminApiRequest<T>(path, { method: "PATCH", json, auditReason }),
  delete: <T>(path: string, json?: unknown, auditReason?: string) =>
    adminApiRequest<T>(path, { method: "DELETE", json, auditReason }),
};
