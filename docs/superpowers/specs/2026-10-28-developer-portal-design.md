# Developer Portal Extraction — Design Specification

**Status:** Awaiting user review.

## Goal

Give the Developer portal its own frontend app under `apps/developer-portal` and its own development port (`3010`), while preserving the settings sidebar/button and the portal's existing visual structure. Keep the current API as the portal's backend for this phase, with an explicit API base URL seam for a future bot API service and subdomain.

## User requirements

- Keep the Settings UI and Developer section visually consistent with the supplied reference.
- Keep a Developer portal button in Settings that opens the portal.
- Put portal-owned files in a dedicated app directory under `apps`.
- Run the portal on its own port so it can later be hosted at a separate subdomain.
- Do not create the future bot API service as part of this phase.
- Preserve the signed-in user's experience through a secure session handoff to the new app origin.

## Current implementation

- `apps/web/src/features/developers` contains the portal paths, navigation helper, page shell, and its CSS.
- `/developers/*` routes are currently registered by `apps/web/src/app/router/routes/AppRoutes.tsx`.
- The Settings sidebar already has a Developer portal item in `DesktopSettingsView`; its handler currently changes the route inside the existing SPA.
- The portal page uses the existing Settings layout components and developer feature tabs. Some feature tabs and `ApplicationsTabState` are also used by the mobile settings experience, so they cannot be moved without preserving that shared consumer.
- The portal uses the main app's `AuthSession`, `UserSettings`, and REST transport. Browser account data is stored in origin-scoped browser storage, including IndexedDB and the app storage mirror. A page on another port will not automatically see the main app's browser session.
- The pnpm workspace already includes `apps/*`. The current web app uses port `3000`, the development proxy uses `8088`, and port `3010` was free during discovery.
- The supplied Settings reference uses the same shared sidebar/content composition currently used by the portal page. Reuse these shared layout components so spacing, typography, colors, and navigation remain consistent.

## Approaches considered

### A. Independent portal app on port 3010 — selected

Create `apps/developer-portal` as a workspace app with its own entry point and development task. The Settings button opens its configured URL directly. A one-time session grant bridges the current signed-in account to the portal without placing an access token in a URL. The portal initially calls the existing API; its API base URL is configurable for the future service boundary.

This matches the requested app folder and port now, and gives a direct deployment target for a future developer subdomain. It requires explicit cross-origin session handoff.

### B. Independent service behind the current app origin

Run the portal server on its own port but route it through `localhost:8088` so the browser keeps the existing origin and session storage. This reduces authentication work, but the Settings button does not open the dedicated portal origin the user selected.

### C. Keep the current SPA route

Retain `/developers/*` inside `apps/web` and only rearrange source files. This avoids app bootstrapping and session changes, but does not provide the independent frontend process and direct port requested.

## Selected architecture

### App and file ownership

- Create `apps/developer-portal` with an independently runnable frontend package, entry point, route configuration, and dev server on port `3010`.
- Move the Developer portal page shell, portal route definitions, portal navigation, and portal-owned styling into the new app.
- Keep the Settings sidebar/button in the main app. Its appearance and placement remain unchanged; its action opens the configured portal URL.
- Reuse the current Settings layout components and developer feature modules where they remain shared with mobile settings. Do not copy or fork those components just to satisfy the directory boundary.
- Keep the portal routes and deep links for applications, application details, developer options, embed debugger, and component gallery.
- The portal's “Back to Sidra” action returns to the configured main app URL rather than navigating within the portal origin.

### Development and future hosting

- Use `http://localhost:3010` as the development portal URL. Add a named development task and expose the port from the workspace container.
- Configure the portal URL and API base URL independently. Defaults are local development values; production can later point the portal URL to `https://developers.onsidra.com` and the API base URL to a separately deployed service.
- Keep the existing API as the data and authorization authority now. Do not create a bot API service, DNS records, production proxy configuration, or deployment in this phase.
- The portal may reuse shared runtime/auth/UI modules from `apps/web` during this extraction. That is a frontend boundary with shared libraries, not a claim that all client infrastructure or backend ownership has already been split.

### Session handoff

The main app and portal run on different browser origins, so the portal cannot read the main app's local or IndexedDB session directly.

1. The user selects Developer portal in Settings. The main app opens the configured portal origin and creates a cryptographically random, short-lived handoff state.
2. The portal announces readiness to its opener. Each side validates the exact expected origin, the opener/window reference, and the handoff state.
3. The authenticated main app requests a single-use launch grant from the existing API and sends only that grant to the portal with `postMessage` using the exact portal origin.
4. The portal exchanges the grant with the existing API. The API consumes it once, verifies expiry and binding to the initiating account and portal audience, and returns a portal session compatible with the existing API authorization contract.
5. The portal stores its session in its own origin scope. The grant and access token are never placed in the URL or written to logs. Invalid, expired, replayed, or origin-mismatched handoffs fail closed and show a clear return-to-Sidra action.

The API remains responsible for authorization on every developer operation. The handoff establishes the user's identity; it does not grant additional application ownership or bot privileges. Existing global logout/revocation semantics remain in force unless a later session design explicitly changes them.

### API boundary

- Add a narrow developer-portal session-grant contract to the current API for this phase.
- Keep developer application CRUD and bot management calls on their existing API routes and authorization checks.
- Route browser API requests through a configurable portal API base URL. Do not duplicate server-side business logic in the portal frontend.
- When a separate bot API service is introduced, it can implement the same portal-facing API/session contract and become the configured target without moving the Settings entry or portal UI.

### Visual behavior

- Preserve the Settings sidebar shown in the reference, including the Developer category and external-link affordance.
- Preserve the portal's existing Settings-based shell and navigation groups: Build, Tools, and Resources.
- Keep the profile/settings application and Developer portal as separate pages; the portal opens outside the Settings modal while retaining the same shared visual language.
- Preserve all existing portal content, empty/loading/error states, application detail routes, and unsaved-change handling.

## Security and failure behavior

- Exact-origin checks are required for both `postMessage` directions; wildcard target origins are prohibited.
- Grants are unpredictable, short-lived, single-use, bound to the authenticated account and portal audience, and consumed atomically.
- Access tokens and grants must not appear in query strings, URL fragments, referrers, analytics, or logs.
- A failed handoff must not render partially authenticated developer data. The portal provides a retry/open-from-Sidra action.
- API authorization remains authoritative for application and bot operations. The portal cannot use a launch grant to change the caller's permissions.

## Acceptance criteria

- The workspace recognizes a dedicated `apps/developer-portal` app and it serves the portal on `localhost:3010` independently of the main app's `3000` listener.
- The Settings Developer portal item retains its current visual position and style and opens the direct portal URL.
- Portal navigation and application deep links work on the new origin, and “Back to Sidra” returns to the main app.
- A signed-in user reaches the portal with the same account through the one-time handoff; a direct unauthenticated visit has a clear recovery path.
- Handoff grants expire, are consumed once, reject origin/state mismatches, and never expose credentials in URLs or logs.
- Existing developer API authorization behavior and mobile Settings use of shared developer modules remain intact.
- The portal API URL can be switched by configuration without changing the portal UI or Settings link.

## Out of scope

- Creating or deploying a separate bot API service.
- Production subdomain, DNS, TLS, or routing rollout.
- Rewriting developer application CRUD or bot authorization policy.
- Replacing the Settings design or duplicating common settings components.
- Removing developer features that remain shared with mobile Settings.

## Architecture note

The session transfer is an authority boundary, not just navigation. The handoff therefore carries a one-time grant with explicit identity, audience, expiry, and replay behavior. This follows the project's boundary-first system-design principle: a change in origin and credential authority needs an explicit contract and failure behavior.
