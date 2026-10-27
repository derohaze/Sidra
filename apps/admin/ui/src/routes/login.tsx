import { createFileRoute } from "@tanstack/react-router";
import { solveChallengeWorkers } from "altcha-lib";
import type { Challenge } from "altcha-lib/types";
import { useState, type FormEvent } from "react";
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";

import { InlineAlert } from "@/components/console/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminAuthPost, AdminAuthError, type PasswordLoginResult } from "@/lib/admin-auth";
import { runtimeConfig } from "@/runtime";

export const Route = createFileRoute("/login")({ component: AdminLoginPage });

type CaptchaPayload = {
  captcha_provider?: unknown;
  altcha_challenge?: unknown;
};

function readAltchaChallenge(value: unknown): Challenge | null {
  if (typeof value !== "object" || value === null) return null;
  const payload = value as CaptchaPayload;
  if (payload.captcha_provider !== "altcha" || typeof payload.altcha_challenge !== "object" || payload.altcha_challenge === null) {
    return null;
  }
  const challenge = payload.altcha_challenge as Record<string, unknown>;
  if (typeof challenge.parameters !== "object" || challenge.parameters === null || typeof challenge.signature !== "string") {
    return null;
  }
  return challenge as unknown as Challenge;
}

async function solveAltchaChallenge(challenge: Challenge): Promise<string | null> {
  const solution = await solveChallengeWorkers({
    challenge,
    concurrency: Math.min(8, navigator.hardwareConcurrency || 2),
    createWorker: () => new Worker(new URL("../lib/admin-altcha-worker.ts", import.meta.url), { type: "module" }),
    timeout: 60_000,
  });
  if (!solution) return null;
  return btoa(JSON.stringify({ challenge: { parameters: challenge.parameters, signature: challenge.signature }, solution }));
}

function queryError(): string | undefined {
  const error = new URLSearchParams(window.location.search).get("error");
  if (error === "oauth_failed") return "Authentication failed. Please try again.";
  if (error === "missing_admin_acl") return "This account does not have permission to access the admin console.";
  return undefined;
}

function AdminLoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mfa, setMfa] = useState<Extract<PasswordLoginResult, { mfa_required: true }> | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState(queryError());

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    setStatus("Checking your sign-in details…");
    try {
      let captchaToken: string | undefined;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await adminAuthPost<PasswordLoginResult>("/auth/password/login", {
            identifier,
            password,
            ...(captchaToken ? { captcha_token: captchaToken } : {}),
          });
          if ("mfa_required" in result) setMfa(result);
          else window.location.replace(result.redirect_to);
          return;
        } catch (cause) {
          const challenge = cause instanceof AdminAuthError ? readAltchaChallenge(cause.payload) : null;
          if (!challenge || attempt === 2) throw cause;
          if (!window.isSecureContext) throw new Error("The security check requires HTTPS or localhost.");
          setStatus("Completing the security check…");
          captchaToken = await solveAltchaChallenge(challenge) ?? undefined;
          if (!captchaToken) throw new Error("The security check could not be completed. Try again.");
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Try again.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function submitTotp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    setStatus("Verifying your code…");
    try {
      const result = await adminAuthPost<{ redirect_to: string }>("/auth/password/mfa/totp", { code });
      window.location.replace(result.redirect_to);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The code could not be verified.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  async function useSecurityKey() {
    setBusy(true);
    setError(undefined);
    setStatus("Waiting for your security key…");
    try {
      const options = await adminAuthPost<PublicKeyCredentialRequestOptionsJSON>(
        "/auth/password/mfa/webauthn/options",
        {},
      );
      const response = await startAuthentication({ optionsJSON: options });
      const result = await adminAuthPost<{ redirect_to: string }>("/auth/password/mfa/webauthn", {
        response,
        challenge: options.challenge,
      });
      window.location.replace(result.redirect_to);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Security key verification failed.");
    } finally {
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <main className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-canvas px-4 py-8">
      <div className="pointer-events-none absolute inset-0 grid-noise opacity-40" />
      <div className="relative w-full max-w-[420px]">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-foreground text-background">
            <span className="text-base font-semibold leading-none">S</span>
          </span>
          <span className="leading-tight">
            <span className="block text-[18px] font-semibold tracking-tight">Sidra</span>
            <span className="block font-mono text-[11.5px] uppercase tracking-[0.2em] text-muted-foreground">
              Admin console
            </span>
          </span>
        </div>

        <section className="rounded-2xl border border-border/80 bg-card p-6 shadow-pop sm:p-7">
          <h1 className="text-[21px] font-semibold tracking-tight">
            {mfa ? "Verify your identity" : "Sign in to the console"}
          </h1>
          <p className="mt-1 text-[14.5px] leading-relaxed text-muted-foreground">
            {mfa
              ? "Complete the additional security check for your account."
              : "Use your username or email address and password to continue."}
          </p>

          {error ? (
            <InlineAlert tone="danger" className="mt-3">
              {error}
            </InlineAlert>
          ) : null}
          {status ? (
            <p role="status" aria-live="polite" className="mt-3 text-[14px] text-muted-foreground">
              {status}
            </p>
          ) : null}

          {mfa ? (
            <div className="mt-4 space-y-3">
              {(mfa.totp || mfa.backup_codes) ? (
                <form onSubmit={submitTotp} className="space-y-3">
                  <label htmlFor="mfa-code" className="block text-[14px] font-medium text-foreground">
                    Authenticator or recovery code
                  </label>
                  <Input
                    id="mfa-code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                    disabled={busy}
                    autoFocus
                  />
                  <Button type="submit" disabled={busy || !code.trim()} className="w-full">
                    Verify code
                  </Button>
                </form>
              ) : null}
              {mfa.webauthn ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void useSecurityKey()}
                  disabled={busy}
                  className="w-full"
                >
                  Use a security key
                </Button>
              ) : null}
              <button
                type="button"
                className="min-h-9 w-full text-[14px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() => {
                  setMfa(null);
                  setCode("");
                  setError(undefined);
                }}
                disabled={busy}
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={submitCredentials} className="mt-4 space-y-3">
              <div className="space-y-1">
                <label htmlFor="identifier" className="text-[14px] font-medium text-foreground">
                  Username or email
                </label>
                <Input
                  id="identifier"
                  name="username"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  required
                  disabled={busy}
                  autoFocus
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="password" className="text-[14px] font-medium text-foreground">
                  Password
                </label>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={busy}
                    className="pr-14"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((shown) => !shown)}
                    className="absolute inset-y-0 right-2 text-[13.5px] font-medium text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <Button
                type="submit"
                disabled={busy || !identifier.trim() || !password}
                className="w-full"
              >
                Continue
              </Button>
            </form>
          )}

          {!mfa ? (
            <div className="mt-4 border-t border-border/70 pt-3 text-center">
              <a
                href={`${runtimeConfig.basePath.replace(/\/$/, "")}/auth/start`}
                className="text-[14px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Continue with Sidra SSO
              </a>
            </div>
          ) : null}
        </section>
        <p className="mt-3 text-center text-[13px] text-muted-foreground">
          Protected administrator access · encrypted session
        </p>
      </div>
    </main>
  );
}
