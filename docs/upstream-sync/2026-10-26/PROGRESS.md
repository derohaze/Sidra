# SIDRA upstream sync: 69 commits

Updated: 2026-10-26

## Scope and status

- Upstream: `fluxerapp/fluxer`
- Exact range: `4d59c87a2ab054769d4caf59ac004bf02985d76d..3011fac6d43c812e58f512ffc3fa271a9e47d8f6`
- Verified range size: **69 commits** (52 bug fixes, 10 features, 1 performance, 2 maintenance, 4 documentation).
- Disposition: **24 adapted, 7 equivalent, 38 skipped, 0 pending review**. Every patch was reviewed individually; `Skipped` means an explicit SIDRA compatibility decision, not an unreviewed row. See `COMMIT-MATRIX.csv` for per-commit evidence and rationale.
- This range's work is complete. The older 977-commit ledger under `../2026-10-25/` is separate and was not reopened here.

## Adapted work

The adapted changes are listed in the matrix. The main SIDRA-compatible groups include profile and badge rendering, trusted-domain configuration, desktop OAuth handoff feedback, group-DM naming, report evidence, gateway behavior, account-deletion cleanup, advanced-settings search, opt-in personal notes, billing without an email address, desktop updater/screen-share behavior, complete search-index rebuilding, media metadata sizing, PiP keyboard resizing/reset, and `sidractl` memory-overcommit and search-reindex commands.

The all-search-index job covers the SIDRA-supported guild, thread, and DM/message histories. It uses the existing admin API and worker path; unsupported upstream indexes were not invented. Its `sidractl` client sends the admin key over HTTPS, allowing HTTP only for loopback URLs. PiP retained SIDRA's existing visual treatment and pointer resizing while adding keyboard resizing and width reset. The Rexctl changes were mapped onto `tools/sidractl` only where SIDRA has equivalent behavior.

Two pre-existing integration-path defects were also fixed because they prevented the relevant API tests from passing: the channel last-message compare-and-set now has a non-null guard, and read-state insertion explicitly supplies nullable fields required for a complete Cassandra row.

## Intentional skips and equivalents

The 38 skipped commits are primarily Rexctl behavior with no corresponding `sidractl` surface, deployment/release flows tied to Fluxer's architecture, Operator Pass legal/product material, unsupported SIDRA product paths, parser differences, and a build-metadata change that requires a session schema/protocol migration absent from the upstream patch. Each row records its specific reason. Seven commits were already equivalent in SIDRA; the matrix records the matching implementation or behavior.

## Verification and environment limits

See `TEST-RESULTS.md` for commands and results. Relevant API, CLI, admin, Rust service, OpenAPI, and focused desktop checks passed. The media-proxy test is blocked by missing system `pkg-config`/libvips; web typechecking/formatting is limited by the incomplete web dependency installation; gateway Erlang checks are unavailable because `rebar3` is not installed. Existing messages-crate test and repository formatting limitations are recorded there as well.

## Worktree handoff and preservation

- The repository already had **956 staged paths** from the previous 977-commit sync. They were preserved; no commit, push, merge, deploy, branch, or worktree operation was performed.
- The 69-commit changes and this report remain in the working tree for review. Keep them unstaged if continuing under the original handoff constraints.
- Use `COMMIT-MATRIX.csv` as the per-commit source of truth and `TEST-RESULTS.md` as the verification record. There are no pending rows in this range.
