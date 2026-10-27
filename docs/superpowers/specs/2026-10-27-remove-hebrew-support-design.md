# Remove Hebrew Support — Design

## Goal

Remove Hebrew (`he`) as a supported Sidra application locale, remove the Israel flag displayed for that locale, and remove Hebrew-specific font and spell-check support.

## User-visible behavior

- Hebrew no longer appears in language selection or discovery language options.
- New locale requests and stored settings responses no longer advertise `he` as a supported locale.
- An existing user-settings row with locale `he` is exposed to the application as `en-US` so the settings response remains valid.
- Hebrew translations are no longer registered or bundled for error, email, or content messages. Unsupported locale lookup uses the existing English fallback.
- The Hebrew font family and its generated font assets are removed from the application package.
- The Hebrew spell-check dictionary is no longer registered, downloaded, or offered.
- Other supported locales and their order/behavior remain unchanged.

## Scope and boundaries

Update the existing locale catalog and picker, discovery language list, API locale schema, settings model compatibility boundary, web Lingui locale config/catalog, static translation catalog registrations/generator allowlists, desktop spell-check registry, dictionary checksum manifest, font source configuration, application font fallback stacks, generated outputs and font notice, locale-direction handling, translation-tool allowlist/sidecar, and the generated OpenAPI specification.

Do not perform a bulk database migration. Do not block, rewrite, or delete Hebrew text supplied by users; free-form content is outside the locale-support feature. Existing persisted `he` settings are normalized at read time, and later ordinary settings writes may persist the supported fallback.

## Approach

Use the existing central locale list and current generators. Remove `he` from the supported locale constants and schema, then normalize any persisted settings value that no longer resolves to a supported locale to `en-US` before response serialization. Remove locale registrations and source catalogs from the runtime translation bundles. Remove Hebrew-specific font and spell-check inputs, then regenerate their checked-in artifacts with the repository tools.

The API contract intentionally stops accepting `he` as a new locale. No database migration is required because the stored-settings read boundary converts the old value to the existing default locale.

## Alternatives considered

- Hiding only the picker row would leave Hebrew available through API validation, discovery, translations, and bundled assets, so it would not meet the request.
- Rewriting all stored account preferences with a database migration is unnecessary for runtime correctness and would introduce a broader data operation; read-time fallback is sufficient.
- Blocking Hebrew characters in user messages would change content policy rather than locale support and is out of scope.

## Verification

- Focused API behavior proves a stored `he` setting is served as `en-US` and new `he` locale input is rejected.
- Locale catalog integrity tests confirm registered catalogs match the remaining translation files.
- Typecheck/build verifies all references compile after removing the locale constant.
- OpenAPI generation/validation confirms the generated locale enum matches `LocaleSchema`.
- The font builder's offline verification confirms manifest, CSS, lock, and packaged files match the remaining font sources; the app theme-variable generator reflects the updated font stacks.
- Targeted searches confirm the product code no longer registers Hebrew locale, font, or spell-check support; historical documentation and assistant skill data are not application runtime.

## Risks and rollback

The public locale enum becomes narrower, and clients that still submit `he` will receive locale validation errors. Existing stored settings are protected by read-time normalization. The source change is independently reversible by reverting the locale/catalog/asset changes; no bulk database mutation is performed.

Security and performance risk are low. No new dependencies, services, data tables, or migrations are introduced.
