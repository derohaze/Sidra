# Cosmetics migration and ownership

## Current source state

- Canonical catalog and assignment database: `DATA_DIR/sidra.sqlite` in the existing Bun profile service.
- Existing tables: `user_badges(user_id,badge_id,granted_at)`, `profile_effects(user_id,effect,updated_at)`, `profile_frames(user_id,frame,updated_at)`, and `known_users`.
- The catalog seeds the same 10 badge IDs, 10 frame IDs, and 17 effect IDs. Existing selections remain in the old tables; the additive bridge copies badge grants and does not remove legacy rows.
- Original images, videos, built-in effect components, and source identifiers remain intact. Original directories are mounted read-only in self-hosted deployments.
- The checked-in manifest records source path, size, and SHA-256 for 46 media files plus the `NOTICE` file. `imported_sha256` is intentionally empty until a real target confirms the destination bytes.

## Ownership and storage

The profile sidecar is the single write authority for catalog definitions, assignments, and asset metadata. The TypeScript API owns authentication, ACL enforcement, and admin audit records, and calls the sidecar through its private service credential. The browser does not write to sidecar management endpoints directly. PostgreSQL is not a second catalog.

Binary files use immutable content-addressed keys in SIDRA's configured S3-compatible CDN bucket; large video bytes are not stored in SQLite. Self-hosting config provides SeaweedFS as the local S3-compatible service. Standalone local development must configure a compatible `StorageService`; the upload endpoint returns `503` if the CDN bucket is not configured. No Cloudflare account is required by the catalog tests.

## Import implementation

`tools/dev/import-cosmetic-assets.py` enumerates badge PNGs, static frame WebPs, and poster/loop assets for the video-based frames and effects. It first verifies each source file against the checked-in manifest. Dry-run is the default. To import into a non-production target:

1. Start an isolated SIDRA instance with a disposable profile SQLite database and an S3-compatible CDN bucket. Do not use production credentials.
2. Create a consistent SQLite online backup before any target metadata write.
3. Set `SIDRA_ADMIN_API_BASE` to the target Admin API base including its version prefix and set `SIDRA_ADMIN_TOKEN` to an authorized admin token. Alternatively, provide `--api-base`.
4. Run `python tools/dev/import-cosmetic-assets.py --apply`.
5. For each file the importer posts original bytes with `preserve_original=true`; the API validates type/dimensions, stores the content-addressed object, verifies the stored SHA-256, and registers immutable metadata. The importer compares the returned SHA-256 with the source and updates that manifest row only after a match. HTTP 429 responses are retried.
6. Inspect the destination catalog and every migrated assignment/selection; a count match alone is insufficient.

The importer has only been run in dry-run mode in this task. It found 46 files and verified their source hashes. Destination hashes, target DB records, and record-level equivalence remain unverified.

## Compatibility and cutover

Catalog reads and management are additive to SIDRA's existing service. Original assets are not overwritten or deleted. Built-in effects continue to use trusted renderer IDs; new catalog rows can use supported data-driven image/video configuration. Legacy frame/effect selections remain as-is, and the old file-serving behavior remains available as a fallback. There is no production cutover in this task.

## Failure recovery

- Source tables and artwork are not modified by import. If an import fails, stop and inspect the target catalog and object keys before retrying. Uploads are idempotent for a matching role, key, and hash; content-addressed objects may remain as unreferenced orphans if metadata registration fails.
- Delete only a confirmed unreferenced orphan after verifying no catalog row points to it. Do not clean up source assets.
- Restore the consistent pre-migration SQLite backup only if target metadata writes occurred and recovery requires it. Never reset a production database.
- Revert code to roll back the feature. Existing source assets and legacy assignments remain available. S3 object deletion is not part of rollback.
- Admin catalog writes pass through SIDRA ACL checks and existing audit recording. Asset metadata uses versioned immutable keys so a prior revision can remain available.

## Checkpoints

- Source inventory and manifest hashes: verified locally.
- Schema initialization and legacy badge bridge: covered by profile service tests on test databases.
- Target database backup: not taken; no target database was accessed.
- Managed asset import: pending non-production target and credentials.
- Destination record/hash verification: pending import.
- Production cutover: not performed.
