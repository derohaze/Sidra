# SIDRA upstream integration and dynamic cosmetics

## Baseline

- Local branch: `6`
- Original HEAD: `ae63e312a3260c60d3a5250b124e1b38153500ca`
- Starting worktree: clean; no merge, rebase, cherry-pick, revert, or bisect in progress.
- Published reference: `73ea899e8cfd598046db48f6fb40484b87a9475d`. Compared tree content: local HEAD adds only `specs/2026-10-28-developer-portal-design.md`; the published snapshot has five merge commits not reachable from this local branch, with the same common-base product tree.
- Existing local user work in this reference: `docs/superpowers/specs/2026-10-28-developer-portal-design.md`. Preserve it.
- Upstream source: Fluxer `3011fac6d43c812e58f512ffc3fa271a9e47d8f6..7e30e95faa1246a8ebb3aa62d6514dfeb5ebf7f6` (23 commits; exact SHAs and source paths are in `COMMIT-MATRIX.csv`).
- Existing 977- and 69-commit work is not reopened. Prior reports were read from `docs/upstream-sync/2026-10-25/` and `docs/upstream-sync/2026-10-26/`.

## Architecture decisions

- Keep SIDRA's React Admin UI and Rust authenticated proxy.
- Use the existing profile sidecar's SQLite database as the single source of truth for cosmetic catalogs, assignments, and choices. The current Postgres integration is a key/value layer, not a relational catalog/migration framework.
- Route privileged catalog operations through authenticated Admin API controllers and the existing audit recorder; keep the sidecar's catalog management interface private to that API.
- Preserve legacy SQLite assignment tables, IDs, original media, and the existing allowlist for trusted Premium entitlements.
- Use a versioned managed-asset store and verify original bytes by SHA-256 before deployment to an installation. Dynamic catalog reads are additive in the code; no production deployment, object upload, or database write occurred.
- Keep automatic upgrades disabled by default and preserve Compose/Helm operation without requiring sidractl.

## Phases and success evidence

1. Safety and inventory → baseline recorded; current source behavior and assets mapped.
2. Upstream review → all 23 source commits have a final disposition and evidence in the matrix.
3. Cosmetics schema and assets → idempotent schema/seed and dry-run importer are implemented; target record/hash verification remains pending.
4. Public reads and user choices → dynamic catalog reads are integrated alongside legacy fallbacks; existing contracts and trusted/data-driven renderers are preserved.
5. Admin management → separate Badges, Avatar Frames, and Profile Effects sections use existing ACL, API, and audit patterns.
6. Upstream adaptations → applicable changes integrated; product-specific or equivalent changes justified per SHA.
7. CI and deployment → affected workflows/config validated; no deployment or production write.
8. Reconciliation → exact commands/results recorded; screenshots compared where the environment permits; every matrix row closed.

## Rollback

Keep `user_badges`, `profile_effects`, `profile_frames`, original asset directories, and public legacy routes intact. Take a consistent SQLite online backup including WAL state before importing into any installation. To roll back this code change, revert the catalog read/client changes; if target metadata writes occurred, restore the pre-import SQLite backup using the operator's recovery procedure. Keep original media and IDs available. No production cutover occurred in this task.
