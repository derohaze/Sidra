# Verification results — 2026-10-29

## Passed

| Area | Result |
| --- | --- |
| Invite flow | 21 focused tests passed. Both the direct `/:code` route and legacy `/invite/:code` route returned the app shell (HTTP 200). |
| Endpoint derivation | 8 focused tests passed. Local discovery advertises `http://localhost:8088` as the invite origin. |
| Schema validation | 801 package tests passed. |
| Instance bootstrap | 8 network-origin checks passed. |
| Registration review | 19 focused tests passed. |
| Stripe refund/reconciliation | 30 reconciliation and policy tests passed; 97 refund, dispute, subscription, invoice, and gift tests passed. |
| Voice layout | 3 focused tests passed. |
| SSO provider-managed usernames | 33 `SsoFlow` tests passed, including initial provisioning, synchronization, audit logging, managed-account restrictions, and configuration validation. |
| `sidractl` | `go test ./...` passed. |
| CI helper crate | `cargo check --no-default-features` passed; 125 tests passed without default features and 130 passed with defaults. |
| Local development health | Final `pnpm dev:status`: API, Gateway, SIDRA web, Admin React, Admin backend, and Profile service all returned HTTP 200. |

## Known failures and limits

- The SIDRA API TypeScript typecheck reports 17 existing diagnostics in unrelated email, admin response, gift-duration, Postgres query-plan, user-content cursor, and email-interface code. One diagnostic points into the edited Admin config controller but concerns the existing `app_public.branding.custom_css` response type, not the SSO setting. No diagnostic referenced the new SSO username code.
- The full config-package test script has unrelated Helm/Compose Caddy parity and YAML alias-expansion failures. The changed endpoint-derivation tests passed when run directly.
- Windows-local API package links do not resolve the Vitest/Stripe dependencies; API checks were run using SIDRA's configured WSL development runner.
- The two upstream billing-email changes remain unimplemented until Stripe Dashboard customer-email settings can be reviewed. That state is not available in this repository, and adding parallel SIDRA messages could duplicate Stripe mail.
- No comparable Rust build measurements were collected, so no build-speed improvement is claimed for optional CI dependencies.

No production build or service restart was needed. The existing development services remained healthy.
