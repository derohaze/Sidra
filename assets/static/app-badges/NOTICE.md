# Sidra badge artwork

This is the single artwork catalog used by profile badges, account role and
subscription badges, the web app, and the admin UI. Badge IDs and display order
are defined in `config/branding.json` and exposed to TypeScript through
`packages/constants/src/SidraBadgeConstants.ts`.

The 128px and 64px PNG variants share the same IDs. The static service serves
this directory at `/app-badges/`; clients should use the shared URL helper and
badge art version in `packages/constants/src/BrandConstants.ts`.
