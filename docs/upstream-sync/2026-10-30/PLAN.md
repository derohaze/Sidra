# SIDRA upstream integration plan — 2026-10-30

## Success criteria

- Validate the exact pinned base and target commits and enumerate every upstream file and hunk.
- Map each upstream change to a SIDRA implementation or a documented non-applicable/equivalent disposition.
- Apply relevant behavior without overwriting the pre-existing staged SIDRA work.
- Run focused real tests and health checks for changed behavior; record failures and blocked checks precisely.
- Reconcile the source inventory against `SOURCE-TRACE.csv` before reporting status.

## Phases

1. **Source reconstruction** — complete the isolated reference clone, validate the 10-commit range, inventory each commit, and inspect source hunks.
2. **SIDRA mapping and implementation** — examine current SIDRA service boundaries and existing staged changes, then adapt missing behavior surgically.
3. **Verification** — run baseline and post-change tests for affected API, Gateway, client/Admin, CLI, Rust, docs, and runtime paths as applicable.
4. **Evidence and audit** — generate source trace and implementation matrix from Git objects, compare inventories, write test results/final report, and preserve incomplete items as blocked.

## Upstream pins

- Base: `4e38842557d7231fe0a11338812141583fe88b69`
- Target: `b80ae44b7d629cc2770a0cf27d622e6e0563760d`
- Verified range: 10 commits, 299 changed files, 21,817 insertions, 1,188 deletions.
- Isolated checkout: `C:\Users\haze\AppData\Local\Temp\sidra-fluxer-reference`

## Preservation constraints

- SIDRA checkout at `D:\Haze\sidra` is authoritative.
- Existing staged work is pre-existing user work; do not reset, replace, or stage it as part of this task.
- Do not push, deploy, or touch production infrastructure.
- Keep the healthy local development services running and preserve `.sidra/dev` data.
