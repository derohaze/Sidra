# Remove Hebrew Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove Hebrew as a supported Sidra application locale, and remove its flag, translations, font, and spell-check dictionary.

**Architecture:** Keep the current central locale catalog and generators. Remove `he` from locale/schema/tool allowlists and normalize unknown persisted user-settings locales to `en-US` at the API model boundary. Regenerate generated OpenAPI and font artifacts with repository tooling.

**Tech Stack:** TypeScript, Zod/OpenAPI generation, Lingui/static i18n catalog scripts, Rust i18n allowlist, Python font generator, pnpm/Vitest.

**Spec:** `docs/superpowers/specs/2026-10-27-remove-hebrew-support-design.md`

## Global Constraints

- Do not perform a bulk database migration.
- Do not block, rewrite, or delete Hebrew text supplied by users.
- Preserve all other supported locales and behavior.
- Existing persisted `he` settings must be exposed as `en-US`.
- Use the existing generators for OpenAPI, i18n metadata, and font outputs.
- Preserve unrelated pre-existing working-tree changes; do not commit.

---

### Task 1: Add locale-removal regression tests

**Files:**
- Create: `services/api/src/api/models/UserSettings.test.ts`
- Modify: `services/api/src/api/user/tests/UserSettingsValidation.test.ts`

**Interfaces:**
- Legacy settings will be checked through the existing `UserSettings` model API.
- The HTTP settings update route will be checked through the existing `updateUserSettings` API test harness.

- [ ] Add a model test that starts from `UserSettings.getDefaultUserSettings`, supplies legacy `locale: 'he' as LocaleCode`, constructs `UserSettings`, and expects `Locales.EN_US`.
- [ ] Add an API validation test in `UserSettingsValidation.test.ts` that PATCHing `/users/@me/settings` with `{locale: 'he'}` returns `HTTP_STATUS.BAD_REQUEST`.
- [ ] Run `pnpm --filter sidra_api test -- src/api/models/UserSettings.test.ts src/api/user/tests/UserSettingsValidation.test.ts` and confirm both new assertions fail against the current behavior.

### Task 2: Remove Hebrew from supported product locales and normalize legacy settings

**Files:**
- Modify: `packages/constants/src/Locales.ts`
- Modify: `packages/constants/src/DiscoveryConstants.ts`
- Modify: `packages/schema/src/primitives/LocaleSchema.ts`
- Modify: `apps/web/src/features/user/utils/LocaleUtils.ts`
- Modify: `apps/web/src/features/i18n/utils/LocaleDirection.ts`
- Modify: `apps/web/lingui.config.js`
- Modify: `apps/web/src/app/I18n.ts`
- Delete: `apps/web/src/features/i18n/locales/he/LOCALIZATION_PROMPT.md`
- Delete: `apps/web/src/features/i18n/locales/he/messages.po`
- Delete: `apps/web/src/features/i18n/locales/he/messages.mjs`
- Modify: `services/api/src/api/models/UserSettings.ts`
- Modify generated: `services/api/src/api/openapi/openapi.json`

**Interfaces:**
- The exported `LocaleCode` union and `LocaleSchema` no longer include `he`.
- `getSortedLocales()` and discovery language lists omit Hebrew and its `🇮🇱` flag.
- Legacy `he` settings are served as `en-US` after normalization in this task.

- [ ] Remove `HE` from `Locales`, the Hebrew discovery entry, the Hebrew UI descriptor/row, and `he` from the RTL locale set, Lingui locale array, and `I18n.ts` loader map; delete the Hebrew Lingui catalog and prompt. Preserve every other row and its ordering.
- [ ] Normalize `row.locale` through `getLocaleByCode`; use `Locales.EN_US` when no supported locale resolves.
- [ ] Regenerate the OpenAPI output with `pnpm openapi:generate`.
- [ ] Run `pnpm openapi:validate` and `pnpm --filter sidra_api test -- src/api/models/UserSettings.test.ts src/api/user/tests/UserSettingsValidation.test.ts`; require both new assertions to pass.

### Task 3: Remove Hebrew translation and locale-tool registrations

**Files:**
- Modify: `packages/errors/src/i18n/ErrorI18nLocales.ts`
- Delete: `packages/errors/src/i18n/weblate/locales/he.json`
- Modify: `services/api/pkgs/email/src/email_i18n/EmailI18nLocales.ts`
- Delete: `services/api/pkgs/email/src/email_i18n/weblate/locales/he.json`
- Modify: `services/api/src/api/content_i18n/ContentI18nLocales.ts`
- Delete: `services/api/src/api/content_i18n/weblate/locales/he.json`
- Modify: `packages/i18n/scripts/SyncStaticI18nCatalogs.ts`
- Modify: `tools/i18n_auto/src/locales.rs`
- Modify: `services/profile/rebrand-locales.py`
- Modify: `apps/web/src/features/i18n/locales/auto-i18n-reviewed-unchanged.json`

**Interfaces:**
- Error, email, and content translation maps no longer register `he`; existing static i18n behavior falls back to its default locale.
- Static-catalog synchronization and automatic translation tooling no longer list `he`.

- [ ] Remove `he` imports and catalog-map properties from each of the three translation registration modules.
- [ ] Remove `he` from both i18n locale allowlists, the profile locale rebranding table, and the reviewed-unchanged sidecar; delete the three Hebrew translation JSON files.
- [ ] Run `pnpm i18n:compile` to sync static catalog registrations and regenerate i18n types.
- [ ] Run `pnpm --filter @sidra/errors test -- src/i18n/ErrorI18nCatalogIntegrity.test.ts`, `pnpm --filter @pkgs/email test -- src/email_i18n/EmailI18nLocaleFiles.test.ts`, and `pnpm --filter sidra_api test -- src/api/report/tests/ReportFlowCatalog.test.ts`.

### Task 4: Remove Hebrew spell-check support

**Files:**
- Modify: `apps/desktop/src/main/SpellcheckDictionaries.ts`
- Modify: `apps/desktop/src/main/Spellcheck.ts`
- Modify: `services/static/spellcheck-dictionaries.sha256`

**Interfaces:**
- `BUNDLED_DICTIONARIES` no longer exposes `he`, and dictionary download/integrity metadata no longer includes `dictionary-he`.

- [ ] Remove the `dictionary-he` source metadata and `he` catalog entry.
- [ ] Remove the Hebrew ISO 639-3 autodetection alias so the desktop spell-check engine no longer advertises or resolves it.
- [ ] Remove the three `dictionary-he@2.0.0` checksum records from the download manifest.
- [ ] Verify with a focused source search that no active spell-check registry or checksum entry references `dictionary-he` or the `he` tag.
- [ ] Run `pnpm exec tsc --noEmit -p apps/desktop/tsconfig.json` to validate the desktop registry after removal.

### Task 5: Remove Hebrew font family and regenerate assets

**Files:**
- Modify: `tools/fonts/build_fonts.py`
- Modify: `apps/web/src/app/font-fallback.css`
- Modify: `apps/web/src/app/sidra/sidra.css`
- Regenerate: `apps/web/src/features/theme/variables/ThemeVariableManifest.ts`
- Modify generated: `packages/fonts/manifest.json`
- Modify generated: `tools/fonts/fonts.lock.json`
- Modify: `packages/fonts/NOTICE.md`
- Regenerate: `packages/fonts/css/variables.css`
- Regenerate: `packages/fonts/css/locale-fallbacks.css`
- Delete generated: `packages/fonts/css/script-hebrew.css`
- Delete generated: `packages/fonts/files/SidraSansHebrew/`

**Interfaces:**
- The font builder no longer declares or emits the Hebrew family, its locale fallback, or the family in shared fallback stacks.

- [ ] Remove the Hebrew source, `Family`, script-family order entry, and `he` locale fallback from `tools/fonts/build_fonts.py`.
- [ ] Remove the Hebrew font row from `packages/fonts/NOTICE.md` while keeping the shared IBM Plex license.
- [ ] Remove Hebrew font names and the `:lang(he)` rule from `apps/web/src/app/font-fallback.css`; remove the Hebrew family from `apps/web/src/app/sidra/sidra.css`.
- [ ] From `apps/web`, regenerate the manifest with `node ../../node_modules/.pnpm/tsx@4.23.13/node_modules/tsx/dist/cli.mjs scripts/GenerateThemeVariables.ts`.
- [ ] Remove the Hebrew family/source, font-file records, and Hebrew stylesheet record from the generated manifest and lock so they match the active family list.
- [ ] Delete the now-unreferenced Hebrew stylesheet and eight packaged Hebrew font files.
- [ ] Run `python tools/fonts/build_fonts.py --rebrand-existing` to regenerate stylesheet, manifest, and lock metadata from the remaining shipped fonts.
- [ ] Run `python tools/fonts/build_fonts.py --verify` and require the generated tree and lock to agree.

### Task 6: Final verification and diff review

**Files:**
- Review only the files changed by Tasks 1–5 and the approved design/plan documents.

**Interfaces:**
- No runtime locale, translation, spell-check, or font registry advertises Hebrew; unrelated locales remain intact.

- [ ] Run `pnpm --filter sidra_app typecheck:only`, `pnpm --filter sidra_api typecheck`, `pnpm --filter @sidra/errors typecheck`, and `pnpm --filter @pkgs/email typecheck`.
- [ ] Run focused API, error-catalog, email-catalog, and report-catalog tests from earlier tasks; record exact results.
- [ ] Search active product sources for `🇮🇱`, `SidraSansHebrew`, `script-hebrew.css`, `dictionary-he`, and remaining Hebrew locale registration; ignore historical docs and assistant-skill data.
- [ ] Review `git diff --check`, `git diff --stat`, and the path-limited diff; ensure generated font/OpenAPI changes are only expected removals and no unrelated user changes were altered.
