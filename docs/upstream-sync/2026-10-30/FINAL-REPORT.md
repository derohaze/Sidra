# Final report — SIDRA upstream integration — 2026-10-30

## 1. Upstream integration

The comparison used only the pinned range `4e38842557d7231fe0a11338812141583fe88b69..b80ae44b7d629cc2770a0cf27d622e6e0563760d` (10 commits).

| Commit | Result |
|---|---|
| `1c8dcd4` SMTP TLS | Applied; secure non-465 ports select STARTTLS. |
| `01f8dd9` environment reference | SIDRA operator/environment documentation adapted; Fluxer Rexctl generator/workflow hunks are N/A. |
| `c0b77e0` reference docs | SIDRA API docs reviewed/adapted; Fluxer Rexctl installer/command docs are N/A. |
| `6434bdf` SSO security | Adapted/already present in SIDRA API and React Admin; Fluxer Maud UI and upstream-only catalog messages are N/A. |
| `12f835b` libz-sys | Applied to the desktop WebAuthn lockfile. |
| `7e1d0ba` role assignment authorization | Applied in the OTP Gateway with hierarchy checks retained for targets. |
| `a12d20b` SSO provider diagnostics | Blocked: `sidractl` can authenticate for existing Admin operations but has no server-side provider-connectivity route; the API network must perform the probe to make the result meaningful. |
| `b27c4e9` NATS recovery | Applied to OTP Gateway; two Rexctl stack-test hunks are N/A. |
| `59357ee` badge capacity | Adapted to Profile SQLite and React Admin: 100 custom badges per type. |
| `b80ae44` role icons | Adapted across schema, API, storage/deletion, UI, Gateway normalization, media proxy, docs and translations. Legacy Maud Admin and unrendered upstream-only UI copy are N/A. |

## 2. Source traceability

- The exact pinned Git objects contain 299 unique changed paths and 380 commit/file pairs.
- `SOURCE-TRACE.csv` records 2,229 zero-context hunks. An independent re-enumeration of the pinned Git commits matched the hunk count; only deletion label normalization (`removed`/`deleted`) was needed during comparison.
- Current hunk dispositions: 95 applied, 746 adapted, 66 already implemented locally, 1,319 not applicable with architecture/UI evidence, and 3 blocked.
- [Complete source trace](./SOURCE-TRACE.csv) and [implementation matrix](./IMPLEMENTATION-MATRIX.md) include pinned source permalinks, original changed ranges, SIDRA destination files/line ranges, dispositions and test references.

## 3. Implementation

The adapted behavior is in SMTP constants; environment/API/operator documentation; SSO/authentication and React Admin settings; the desktop WebAuthn lockfile; Gateway role authorization and NATS recovery; Profile custom badge capacity and catalog UI; role icon upload policy, request schema, API persistence/deletion queue, web role editor/rendering, Gateway normalization, media-proxy routing/cache keys and locale catalogs.

SIDRA uses its existing service boundaries and React Admin. Rexctl-only stack/workflow code and the upstream Maud Admin interface were not transplanted. `Role icon` and `Choose emoji` translations were carried into all 33 SIDRA locale catalogs and compiled successfully.

## 4. Verification

Focused checks passed for SMTP/asset policy, schemas, Profile catalog API, role icon API and deletion, SSO/authentication, role icon rendering, React Admin, Gateway permissions/normalization, Gateway NATS recovery, `sidractl` Go tests, strict Lingui compilation, and locked `libz-sys` dependency resolution. Exact commands and outcomes are in [TEST-RESULTS.md](./TEST-RESULTS.md).

The full API suite and API/web typechecks were not green. Media-proxy Cargo compilation, SMTP transport integration, browser crop/picker interaction, and the authenticated SSO provider probe remain incomplete. These outcomes are reported without attributing unbaselined failures to unrelated code.

## 5. SIDRA preservation

- SIDRA branding, logos, colors, themes and design tokens were not changed by this integration.
- The existing React Admin and custom service architecture remain in use.
- Existing staged work was preserved; no staging, reset, checkout, commit, push or deploy was performed.
- No development database or `.sidra/dev` data was deleted or reset.
- `pnpm dev:status` reports API, Gateway, web, Admin React, Admin backend and Profile health as HTTP 200.

## 6. Remaining issues

1. SSO diagnostics need an ACL-protected API endpoint that probes from the API network using the existing outbound URL policy, plus a `sidractl` wrapper and security tests.
2. Resolve the WSL mirror Rust source/build discrepancy before claiming media-proxy compilation is verified.
3. Investigate the full API suite's 35 failures and API/web typecheck errors against a clean baseline.
4. Run browser-level role image crop/upload and emoji-picker tests, and a live SMTP transport test.

## 7. Final status

**Partially verified.** All ten commits are source-traced, applicable behavior has focused passing checks, and the healthy local services remain up. The blocked SSO diagnostic and outstanding broader verification prevent a fully verified completion claim.
