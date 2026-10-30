# Final report — 2026-10-29

## Invite links

Generated invite links now use the configured invite host root, for example `http://localhost:8088/CFDwtKg`, instead of `/invite/CFDwtKg`. Direct `/:code` navigation is supported, and existing `/invite/:code` links continue to work. Reserved application slugs are protected from being claimed as vanity codes. The invite modal retains its existing SIDRA styling while showing the direct link.

## Fluxer upstream review

Reviewed all 14 commits in the pinned range `7e30e95faa1246a8ebb3aa62d6514dfeb5ebf7f6..4e38842557d7231fe0a11338812141583fe88b69` without cherry-picking or moving the branch:

- **Adapted (6):** refunded Premium reconciliation (#3671), voice layout (#3673), remembered CLI instance and Compose `PWD` (#3679, #3680), provider-managed SSO usernames (#3681), and optional CI networking dependencies (#3669).
- **Not applicable with evidence (6):** registration rejection policy (#3670), SIDRA's separate CLI/config design (#3674, #3675, #3677, #3678), and CAPTCHA timing semantics (#3682).
- **Blocked pending external state (2):** billing receipts and lifecycle emails (#3672, #3676). SIDRA already sends a donation confirmation and documents Stripe's invoice email. Stripe customer-email settings are not stored in the repository; implementing overlapping messages before reviewing them risks duplicate billing mail.

Commit-by-commit evidence and tests are recorded in `COMMIT-MATRIX.md`; verification details and known environment failures are in `TEST-RESULTS.md`.

## Verification and follow-up

Focused invite, schema, registration, Stripe, voice, SSO, CLI, and Rust CI checks passed as detailed in `TEST-RESULTS.md`. All six local service health checks returned HTTP 200. The API typecheck still reports 17 pre-existing diagnostics, and the full config-package test script has unrelated failures; neither result is represented as a pass.

Before implementing the two billing-email commits, review the Stripe Dashboard settings that control invoice receipts, payment failures, renewals, and card-expiry notices. Once those settings are known, SIDRA can add only the notices Stripe does not already send.

The pre-existing staged `docs/development/agent-fast-iteration.md` remains staged and untouched. No commit, push, merge, deployment, or production operation was performed.
