# Admin React UI Replacement — Design Specification

**Status:** Implementation in progress. User clarified that the React frontend must run on its own port, separate from the existing Rust admin backend.

## Goal

Replace the complete Sidra Admin browser experience, from sign-in through every existing page and workflow, with a cohesive React + TypeScript interface. Use the supplied dashboard reproduction prompt and screenshot as visual references for layout, component quality, and palette. Keep every existing admin feature and action working. This is a presentation replacement, not a product or backend redesign.

## Non-negotiable constraints

- Keep the existing Rust/Axum admin service and its single listener on port `3020`. Run the React frontend separately on port `3021` in development and production. Only the frontend is user-facing; it proxies existing admin requests to Axum. The platform service must not serve an admin page or mount admin at `/admin`.
- Build React into static assets and serve them from a separate frontend service. The frontend server serves the SPA and proxies existing admin requests; it does not implement business logic or authentication.
- Keep Core API behavior, `AdminApiClient`, OAuth exchange and validation, signed sessions, cookie attributes, logout/revocation, CSRF checks, ACL definitions/enforcement, and all existing admin actions intact.
- Keep every current admin route path and HTTP method registered. Browser GET routes may serve the React shell, but mutation routes must continue to invoke their existing server-side operation and authorization logic. Any browser-facing JSON endpoints must be same-origin, presentation adapters that reuse existing operations and never duplicate business rules.
- Never send OAuth access tokens or session secrets to the browser. The existing HttpOnly session cookie remains the browser credential. Continue to send the CSRF token in `x-csrf-token` for protected mutations and preserve the OAuth callback's signed-state/header checks.
- Do not remove a feature, permission, workflow, field, tab, filter, pagination behavior, action, or server route. UI permission checks only hide unavailable controls; Axum and Core API remain authoritative.
- Keep Sidra identity and real Sidra admin content. Do not copy the sample product name, sample work items, or static-only behavior from the visual prompt. Convert internal enum/underscore strings into clear formal labels without changing their values or semantics.

## Current implementation audited

- `apps/admin` is an Axum service with Maud-rendered pages, HTMX interactions, a generated server-side Core API client, CSS/font routes, auth/session middleware, CSRF middleware, and ACL-gated route families. It has no React app or browser-facing JSON API today.
- The router composes protected route modules under auth, self-hosted, CSRF, HTMX-flash, and account-identity middleware. `require_auth` and route/Core API authorization are existing security boundaries to retain.
- There are 61 page templates and 30 component templates under the current template tree. The user and guild screens include detail tabs and actions, so migrating just the sidebar destinations would not constitute parity.
- The admin container is already a separate service exposing port `3020`; its Docker build currently compiles Rust and Tailwind. Add the React UI service on `3021`; keep the Rust admin routes on `3020`.
- The supplied visual reference is a composite screenshot. The reproduction prompt refers to a separate `landscape.jpg`, but that standalone asset was not present at the supplied download location. Do not use the composite screenshot as a literal page background or substitute a random remote image. Follow the reference's light workspace, rounded panel, sidebar, cards, typography, and neutral/ember/mint color roles; a clean backdrop can be used unless the standalone image is supplied later.

## Architecture

### Frontend bundle and server

Create a TypeScript React app within `apps/admin` and bundle it with Vite. Keep the admin pnpm package as the frontend build boundary. The bundle should emit a small HTML shell plus content-hashed JS/CSS assets. Run the frontend as a separate UI service on port `3021`; keep Axum on `3020` and proxy existing admin requests through the frontend.

The React router owns navigation for `/login`, `/`, `/dashboard`, and all existing admin page paths on port `3021`. The UI server serves the shell and static assets, and proxies data, forms, HTMX requests, auth flows, downloads, and compatibility resources to Axum on port `3020`. Do not make a catch-all SPA shell swallow unknown paths, static-file misses, or backend errors.

### Data and mutations

React talks only to same-origin Axum endpoints. Introduce a narrowly scoped admin UI adapter namespace (for example, `/_ui/api`) for structured page data and bootstrap metadata. It may expose view models, current admin identity, effective ACLs, self-hosted branding, and the CSRF token needed by the UI. It must use the existing session context and `AdminApiClient`; it must not expose its credentials or grant browser access to the Core API.

Keep the current action paths/methods and their existing validators, ACL checks, API calls, and side effects. Where the current handler is coupled to Maud output, add only the smallest presentation adapter needed to return structured data/status to React or refactor the response boundary while retaining the same operation. Do not implement a parallel action in TypeScript or move business rules into the browser. Preserve useful field errors, confirmation steps, success/failure feedback, and post-action refresh behavior.

For login, React presents the login and authentication progress states. Preserve the current OAuth protocol: the login UI requests `/auth/start` and receives the authorize URL, signed state, and verifier as a same-origin presentation response; it stores the verifier in session storage and navigates to the authorize URL. The React callback screen validates that stored flow and posts code/state/verifier to the existing callback finish logic at `/oauth2_callback`; Axum performs token exchange, admin ACL verification, session issuance, and cookie setting. Preserve failure redirects/messages and GET/POST logout behavior.

### Authorization and request safety

Build navigation and controls from the effective ACL set and existing ACL aliases. Apply ACLs at the action/control level as well as at page level; some pages combine distinct read, update, delete, and PII permissions. Do not infer that access to a page grants access to every action on it. All mutations use the existing CSRF middleware and same-site validation. The server must reject requests even if a user manually reveals a hidden control or forges a request.

### Visual system

Use the reference's light, composed workspace: a restrained outer frame, rounded application panel, clear sidebar/content separation, generous spacing, high-contrast text, consistent cards/tables/forms, and responsive navigation. Apply the prompt's white/off-white and soft neutral roles with ember/orange and mint/green accents where they convey existing state. Use a consistent icon set. Use Geist and Geist Mono as the reference typography direction, bundled locally if suitable font files are available; otherwise use the existing self-hosted Sidra Sans/Mono with matching weights and metrics. Preserve Sidra branding and current data. Do not add a runtime font CDN dependency. Preserve Sidra branding and current data.

Create reusable React components for the shell, grouped navigation, breadcrumbs/page headers, buttons, inputs/selects, switches for existing boolean settings, tabs, tables, cards, badges, dialogs, loading/empty/error states, toasts, and destructive-action confirmation. Use formal readable labels; show backend enum keys through a label mapping, not raw underscore-separated strings. Include keyboard focus, accessible names, mobile navigation, responsive tables/forms, reduced-motion support, and consistent disabled/loading/error states. A toggle may only represent an existing boolean operation; it cannot add a new setting or bypass the existing submit/CSRF/ACL path.

## Existing feature inventory to migrate

The implementation audit must produce a route → page/tab → data query → action → required ACL matrix before page migration begins. Compare it to the source route handlers, templates, `layout_sidebar_nav.rs`, `acl.rs`, and Core API client calls; record every form field, query parameter, filter, pagination cursor, tab, confirmation, and result state.

At minimum, the matrix and React UI cover:

- **Authentication:** login, OAuth start/callback success and all current error paths, existing-session redirect, logout, and session-expiration behavior.
- **Dashboard and lookup:** dashboard; user search and all current user detail tabs (overview, account, moderation, applications, archives, guilds, reports, relationships, DM history, group DM, and audit history); all user actions; guild search and all current guild tabs (overview, moderation, features, settings, members, reports, emojis, stickers, threads, audit logs, applications, and archives); all guild actions; application search/detail and ownership transfer.
- **Moderation:** reports list/detail/review/resolve/delete and PII visibility rules; enforcement decisions and annotations; discovery review/approve/reject/remove; pending registration review/approve/reject; bulk user, guild, and message actions.
- **Content tools:** message lookup/browse/delete/shred/purge actions; system DMs; archive browsing/download and existing user/guild archive triggers.
- **Bans and blocklists:** IP, email, phrase, URL, URL-domain, file SHA, avatar hash, and profile-substring lookup/check/add/remove flows.
- **Operations and configuration:** gateway status/reload, audit logs, jobs/detail/cancel, search-index actions, voice regions, voice servers, instance configuration, instance limit configuration, admin API keys, and gift codes.
- **Service behavior:** pagination, empty/loading/error states, flash/toast outcomes, self-hosted branding/overrides, and every existing permission-sensitive visibility rule.

This is an inventory baseline, not permission to simplify or omit a listed workflow. The final audit must add any route/tab/action discovered in code that is not named above.

## Migration and deletion order

1. Record current route+method, ACL, form/action, and workflow behavior in a parity matrix; capture baseline behavior and current test/build commands.
2. Add the React build and Axum asset/shell integration while leaving all legacy templates and HTMX code intact.
3. Implement the React shell, login/OAuth presentation, shared components, navigation, and structured same-origin UI data adapters.
4. Migrate each feature group and its detail tabs/actions against the parity matrix. Keep existing server operations authoritative and test each migrated group before proceeding.
5. Run the automated Rust/router/security and React tests plus real-browser end-to-end journeys for every page/workflow, permission profile, and mutation. Verify one-port development and production serving, build/container startup, OAuth, CSRF, session cookies, and no token exposure.
6. Only after the user-visible React implementation passes the parity gate, remove confirmed obsolete Maud/HTMX presentation files and assets. Keep auth/session/ACL/API clients, action handlers, route registrations, and essential server logic. Do not delete mixed-purpose route modules merely because they contain legacy rendering; first split or replace only the presentation part.
7. Re-run the complete automated and browser suite after cleanup. Compare route+method and action+ACL inventories against step 1; require no unexplained differences.

## Verification and acceptance criteria

- All current admin page paths render the React experience on the frontend port `3021`; existing Rust admin operations remain on port `3020` behind the frontend proxy. There is no admin path or UI mounted on the platform service.
- Every row in the route/action/ACL matrix is implemented and verified, including direct deep links, refresh, browser back/forward, empty and error cases, and responsive layouts.
- Every existing action produces the same authorized Core API side effect and preserves validation, confirmation, feedback, and error behavior. No action exists only in the client.
- Automated tests cover UI components/adapters and Rust route/middleware behavior. Real-browser E2E tests authenticate through OAuth fixtures or a controlled test identity and exercise every feature workflow with allowed and denied ACL profiles, CSRF failures, and session expiry.
- Existing route paths and methods are still registered; protected mutations remain protected. Tests prove missing ACL and invalid CSRF requests are rejected server-side.
- The browser never receives the OAuth access token or session secret. The session cookie remains HttpOnly with the current scope, SameSite, Secure, and expiry rules.
- A clean frontend build, Rust build, frontend and admin container builds, automated test run, and E2E run succeed. The React UI uses port `3021`; the Rust admin backend uses port `3020` behind the UI/reverse proxy.
- Legacy templates/HTMX files are deleted only after the above pass; after deletion all acceptance checks pass again and no obsolete template/HTMX reference remains in the active UI path.

## Out of scope

- Core API changes, business-rule changes, new admin features, removing features, changing authentication or permission policy, changing service boundaries/ports, platform routing changes, and unrelated repository cleanup.
- Pixel-for-pixel copying of sample Acme data or the unavailable standalone landscape asset.

## Risks to resolve during implementation planning

- Existing route handlers combine API orchestration, permission decisions, form parsing, and Maud rendering. The route-by-route audit must distinguish reusable operation logic from response presentation so the React adapter remains thin and does not create a second behavior path.
- Existing CSRF middleware currently issues an HttpOnly CSRF cookie while accepting a verified token via header/form. The React shell/bootstrap must deliver the same verified token without weakening cookie flags or checks.
- The number of templates and ACL-sensitive actions makes a single broad UI test insufficient. The parity matrix must drive both test generation and the deletion gate.
- Only the composite reference screenshot was supplied; the raw background image named in the reproduction prompt is unavailable. The design will use its UI composition and color roles without embedding a screenshot crop or arbitrary remote wallpaper.
