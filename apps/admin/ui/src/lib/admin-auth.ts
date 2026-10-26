import { runtimeConfig } from "@/runtime";

export class AdminAuthError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly payload: unknown,
  ) {
    super(message);
    this.name = "AdminAuthError";
  }
}

export type PasswordLoginResult =
  | { redirect_to: string }
  | { mfa_required: true; totp: boolean; webauthn: boolean; backup_codes: boolean };

type ErrorPayload = {
  message?: unknown;
  code?: unknown;
  captcha_provider?: unknown;
  altcha_challenge?: unknown;
};

export async function adminAuthPost<T>(path: string, body: unknown): Promise<T> {
  const basePath = runtimeConfig.basePath.replace(/\/$/, "");
  const response = await fetch(`${basePath}${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "x-csrf-token": runtimeConfig.csrfToken,
    },
    body: JSON.stringify(body),
  });

  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const error = payload as ErrorPayload | undefined;
    const message = typeof error?.message === "string" ? error.message : "Sign-in failed. Try again.";
    throw new AdminAuthError(message, response.status, payload);
  }
  return payload as T;
}
