# SIDRA — Security Findings

Severity: **Critical / High / Medium / Low**.
Status: **Open / Fixed / Mitigated / Accepted Risk**.
A finding is only marked `Fixed` after its regression test passes; the verification outcome column records the actual evidence.

No secrets, tokens, credentials or private user data are recorded in this document.

---

## Threat model (Phase 0)

### Actors

| Actor | Trust | Relevant capability |
|---|---|---|
| Anonymous visitor | None | Discovery endpoints, registration, invite preview |
| Free authenticated user | Low | Messaging, voice/video at Free limits |
| Active / lifetime / gifted / trialing Premium | Low | Premium limits for the duration of entitlement |
| Expired / cancelled Premium | Low | Must be identical to Free |
| Suspended / banned user | None | Must not obtain session or media tokens |
| Bot account | Low (owns an application) | Uses bot token; premium limits per product policy |
| Guild / community admin | Medium | Guild-scoped moderation only |
| SIDRA platform staff | High | Admin ACLs; audited |
| Admin API key | High | Machine-to-machine admin |
| OAuth application | Low | Delegated user scopes |
| Malicious/modified client | Untrusted | Can set any local preference, call any API, publish arbitrary media |
| Media publisher | Low | Publishes tracks into a LiveKit room |

### Assets

- Premium entitlement state and the limits derived from it.
- Session cookies, bearer tokens, bot tokens, admin ACLs.
- LiveKit API keys/secrets and room grants.
- Billing/subscription records.
- Private messages, guild content, uploaded media.

### Trust boundaries

`browser/desktop renderer` → `API (auth/session)` → `authoritative user record` → `limit resolution` → `gateway / LiveKit token` → `media plane`.

**The renderer is untrusted.** Any rule enforced only in `apps/web` is a UX affordance, not a security control.

### High-value abuse scenarios

1. Free user obtains premium-only limits (video quality, upload size, guild count, discriminators).
2. Expired subscriber keeps entitlement through grace/stale-cache paths.
3. Suspended user retains a valid media token.
4. Client bypasses server-side limits by publishing media directly.
5. Privilege escalation from guild admin to platform staff via admin endpoints.
6. Billing state advanced by unverified or replayed provider events.

---

## SIDRA-001 — Instance premium-mode cache fails open

- **Severity:** High
- **Component:** `services/api/src/api/limits/InstancePremiumModeCache.ts`, consumed by `services/api/src/api/user/UserHelpers.ts` (`checkIsPremium`).
- **Status:** Fixed (see verification)
- **Affected lines:** `InstancePremiumModeCache.ts:5`, `UserHelpers.ts:113-128`

### Root cause

The module-level cache was initialised to the **permissive** value:

```ts
let cachedPremiumMode: InstancePremiumMode = 'everyone';
```

`checkIsPremium()` short-circuits to `true` when `Config.instance.selfHosted && getCachedInstancePremiumMode() === 'everyone'`. The cache is only populated by `LimitConfigService.refreshConfig()`, which runs during `LimitConfigService.initialize()`. Every window in which the process can evaluate entitlement before that first refresh completes — including a failed or retried initialisation — therefore resolved **every** user on a self-hosted instance as Premium, including for the tiered limit rules and for `feature_higher_video_quality`.

### Attacker capability required

None beyond being authenticated on a self-hosted instance during the affected window. No cross-tenant escalation is required.

### Impact

On self-hosted instances whose intended policy is `mirror`, all users (Free, expired, suspended) are treated as Premium until the first refresh succeeds. On a hosted instance the bug is not reachable because the check is gated on `Config.instance.selfHosted` (default `false`), which is why this is High rather than Critical.

### Remediation

Initialise the cache to `mirror` (fail closed). The value is overwritten on first refresh with the persisted policy, so intended `everyone` mode is still honoured once the operator's policy is read.

### Evidence

- Default value is only ever overwritten in `LimitConfigService.refreshConfig()` (`setCachedInstancePremiumMode(premiumMode)`), i.e. after an async repository read.
- Regression test: `services/api/src/api/limits/InstancePremiumModeCache.test.ts` asserts the module reports `mirror` before any refresh and only reports `everyone` after an explicit set. It runs in the isolated module-registry project because the assertion is about module-initialisation state.

---

## SIDRA-002 — Free users obtain premium video quality in P2P voice sessions

- **Severity:** High
- **Component:** `apps/web/src/features/voice/utils/VideoQualityEntitlement.ts:8-21`
- **Status:** Fixed (client side); media-plane residual documented below
- **Related:** `apps/web/src/features/voice/state/ChannelP2pStatus.ts`, `apps/web/src/features/voice/state/VoiceSettings.ts`, `apps/web/src/features/voice/utils/ScreenShareOptions.ts`

### Root cause

`hasHigherVideoQuality()` — the single gate for every higher-quality video affordance — short-circuited on a P2P session check:

```ts
export function hasHigherVideoQuality(): boolean {
  return (
    isActiveVoiceChannelP2p() ||
    isLimitToggleEnabled({feature_higher_video_quality: LimitResolver.resolve(...)}, 'feature_higher_video_quality')
  );
}
```

`isActiveVoiceChannelP2p()` returns `true` whenever every voice state in the current channel reports `p2p === true`. In that case the resolved `feature_higher_video_quality` limit was never consulted.

The flag is not an entitlement signal. It describes the transport (peer-to-peer instead of SFU) and is derived from gateway voice state, so it applies to DM calls and to guild channels configured for P2P. It therefore converted a transport property into a blanket premium grant.

### Observable symptom (matches the reported defect)

For a Free user in a P2P session:

| Path | Code | Effect |
|---|---|---|
| Screen-share resolution | `VoiceSettings.getScreenshareResolution()` returns the stored value instead of `'medium'` | 1080p / 1440p / source allowed |
| Frame rate | `VoiceSettings.getVideoFrameRate()` returns the stored value instead of `30` | 60 / 90 / 120 FPS allowed |
| Streaming preset | `resolveStreamingModeSettings(..., entitled: true)` selects `STREAMING_MODE_PRESETS` (`gaming` = ultra/60, `screenshare` = high/30) instead of `FREE_STREAMING_MODE_PRESETS` | 1080p60 stream |
| Capture/publish | `resolveScreenShareTarget` receives `entitled: true` | Premium bitrate budget and encoding |

The user-visible result is exactly "a Free account can produce an apparent 1080p/60 FPS stream".

### Attacker capability required

None. It is the default behaviour of the unmodified client for any Free user whose voice channel negotiates P2P.

### Impact

Systematic free access to a paid feature (`feature_higher_video_quality`), plus inflated server-side bitrate budget on sessions that are relayed.

### Remediation

Remove the P2P short-circuit. Entitlement for higher video quality now resolves exclusively through the server-derived `feature_higher_video_quality` limit (the client's `traits` array is computed server-side in `mapUserToPrivateResponse`, so it cannot be self-assigned).

### Residual risk (documented, not accepted silently)

Removing the client bypass does not stop a **modified client**. See SIDRA-004 for the media-plane controls and their limits.

### Evidence

- Regression test: `apps/web/src/features/voice/utils/VideoQualityEntitlement.test.ts` (asserts a Free user in a P2P channel gets no higher quality).

---

## SIDRA-003 — Premium decisions had no diagnostic reason

- **Severity:** Low
- **Component:** `services/api/src/api/user/UserHelpers.ts`
- **Status:** Fixed

### Root cause

`checkIsPremium()` collapsed six distinct policies (self-hosted `everyone` mode, bot accounts, perks-disabled, backend override, active paid subscription, grace period) into a bare boolean. Divergences between services (e.g. limit resolution vs. video entitlement vs. billing UI) were therefore impossible to attribute from logs.

### Remediation

Added `evaluatePremiumEntitlement()` returning `{isPremium, reason}` with a closed reason set (`self-hosted-everyone`, `bot`, `perks-disabled`, `override`, `active-paid-premium`, `grace-period`, `free`); `checkIsPremium()` delegates to it, so behaviour and every existing call site are unchanged. `checkHasActivePaidPremium()` delegates to the same paid-premium evaluation, so the active and grace branches cannot drift from the reason reported. The reason is available for diagnostics and tests.

### Evidence

- `services/api/src/api/user/UserHelpers.test.ts` asserts the reason for each branch: instance-wide policy, mirrored self-hosted instance, hosted instance with a permissive cache, bot, override, perks-disabled, active subscription, lifetime, gift extension, explicit grace, implicit grace, and expired-with-grace-ended.
- The expired permutation is asserted to deep-equal the decision for a Free account, so an expired subscriber receives no residual premium reason.

---

## SIDRA-004 — Free-tier video ceiling was client-only

- **Severity:** High (Premium feature bypass; strict enforcement blocked on the media plane)
- **Component:** `services/api/src/api/infrastructure/LiveKitService.ts`, `LiveKitWebhookService.ts`, `apps/web/src/features/voice/utils/ScreenShareOptions.ts`, `services/api/src/api/voice/VoiceService.ts`
- **Status:** **Open / blocked** — server-side controls added, but neither resolution nor frame rate can be strictly enforced with this LiveKit deployment (see below)

### Root cause

The Free ceiling (1280×720 / 30 FPS) existed only as client capture constraints and publish encodings (`ScreenShareOptions.buildScreenShareOptions`, `VoiceSettings` getters). The LiveKit token granted whole publish *sources* (`canPublishSources`) with no resolution/frame-rate constraint, and no server code inspected published track geometry. A modified client could therefore publish any resolution it liked.

### Remediation (server-side controls implemented)

1. The Free ceiling values are defined once in `packages/constants/src/LimitConstants.ts` and consumed by the client clamp and the server check so they cannot drift.
2. `LiveKitWebhookService.handleTrackPublished` checks **`SCREEN_SHARE` and `CAMERA`** tracks against the publisher's live entitlement. A non-entitled publisher's track is muted when its reported geometry exceeds 1280×720. Every publish and republish triggers the check, so reconnects, track replacement and quality changes are re-evaluated.
3. Entitlement lookups retry once and then **fail closed**: if premium state still cannot be read, the track is muted. Unknown or zero geometry from a non-entitled account is also muted, because a publisher that omits geometry cannot be verified.
4. `VoiceService.decideVoiceP2p` now refuses a peer-to-peer grant unless the account is premium. P2P media never reaches the SFU, so it cannot be ceiling-checked; non-entitled calls are relayed through the SFU instead. Audio/video calls continue to work, relayed.

### Why this is still not strict enforcement (verified blocker)

- **Resolution metadata is publisher-declared.** LiveKit's `TrackInfo.width/height` originate in the publisher's `AddTrackRequest` (see `livekit_rtc.proto`, `livekit_models.proto`, and the JS `LocalParticipant.publishTrack` path). A modified client can publish over-ceiling media while declaring 1280×720, and the webhook will not see the difference. The server check only catches honest or careless over-ceiling publishing.
- **Frame rate is absent from the control plane.** `TrackInfo` has no FPS field, no token grant or `RoomConfiguration` expresses a resolution/FPS cap, and `RoomService` exposes no publish policy. 720p at 60/90/120 FPS remains publishable by a modified client.
- **P2P is now closed for Free accounts**, but premium accounts that lapse mid-session keep their existing P2P/SFU track until they republish or reconnect; there is no media-level re-evaluation because the SFU does not decode.

### Required implementation for strict enforcement

A trusted media path is required; there is no configuration-only fix. In increasing order of cost:

1. **LiveKit Ingress with transcoding** (smallest viable): Free screen share is published over WHIP into a `livekit-ingress` configured with a 1280×720 / 30 FPS transcoding profile, which republishes a single capped track into the room; the raw client track is not admitted. Requires deploying and operating Ingress, exposing a WHIP endpoint per room, and moving the client publisher for Free accounts. Cost: one transcode per active Free share.
2. **Server-side republisher** (`@livekit/rtc-node` participant): subscribe to the Free track, verify entitlement, republish a capped simulcast layer, keep the original muted. Highest CPU/bandwidth cost (decode + encode per stream) and a new service dependency.
3. **SFU-side publish policy**: a LiveKit fork/server extension that rejects or re-encodes a publish above the per-participant ceiling. No such hook exists upstream today.

Acceptance tests for the eventual fix (cannot be run in this environment, no LiveKit instance):

- A modified Free publisher declaring 720p while sending 1080p is not visible above 720p to subscribers.
- A modified Free publisher sending 720p@60 sees subscribers capped at 30 FPS.
- A Premium publisher above the ceiling is untouched.
- Reconnect, republish and mid-session quality changes are re-capped within one keyframe interval.
- Revoking premium during an active over-ceiling session stops the over-ceiling media without requiring republish.

### Evidence

- `services/api/src/api/infrastructure/tests/LiveKitWebhookService.test.ts` (15 tests): over-ceiling screen share/camera muted, at-ceiling left alone, premium left alone, unknown geometry muted for Free and left alone for Premium, unresolved entitlement retried twice then muted, a successful retry leaves the track alone, non-video sources untouched.
- `services/api/src/api/voice/tests/VoiceP2pGrant.test.ts` (12 tests): premium grants unchanged; a non-entitled account is declined P2P and takes the SFU path.
- Real-SFU/media verification: **not run** — no LiveKit instance in this environment. Phase 2 therefore remains **BLOCKED**.

---

## Phase 3 — Billing and premium lifecycle

Audited 2026-10-21. Evidence commands and results are in `TEST-MATRIX.md`. The targeted billing suites are `services/api/src/api/stripe/tests`, `services/api/src/api/store_billing/tests` and `services/api/src/api/user/UserHelpers.test.ts` (45 files, 726 tests).

### Verified controls

| Property | Control | Evidence |
|---|---|---|
| Stripe authenticity | `stripe.webhooks.constructEvent` verifies the HMAC at the edge (`StripeController`) and again in the worker before dispatch (`StripeWebhookService.constructVerifiedEvent`). Secret rotation accepts the previous secret for 24 hours (`BillingConfigCache`). | `StripeWebhookSubscription`, `StripeWebhookCheckout`, `SelfHostedPremiumRoutes` |
| Stripe replay | Durable claim keyed by event id with `in_flight`/`processed` states; duplicate in-flight delivery is retried, processed delivery is dropped, and the claim is released only when the handler fails. | `StripeWebhookCheckout` duplicate/concurrency test, `StripeWebhookCore` |
| Stripe ordering | Billing mirror upserts carry `snapshotCapturedAt` and the subscription mirror refuses stale snapshots; the premium reconciliation queue repairs user state from Stripe. | `BillingMirrorRepositories`, `ProcessPremiumStateReconciliationQueue` suites |
| App Store authenticity | Full JWS verification: pinned Apple roots, exactly 3 certificates, receipt-signing OID on the leaf, WWDR OID on the intermediate, ES256 only, certificate validity evaluated at `signedDate`. | `AppStoreJwsVerifier.test.ts` (tampering, wrong root, expired chain, alg downgrade, forged extensions) |
| App Store binding | Notification bundle id, `appAppleId` (production) and environment are bound to configuration; a nested transaction must match the bundle id and the renewal info must share the original transaction id. | same |
| App Store replay | Notification UUID claim plus authoritative re-fetch from the App Store Server API on every apply, so a replayed signed payload cannot by itself change entitlement. | `StoreNotificationClaims.test.ts`, `StoreBillingAppStore.test.ts` |
| Google Play authenticity | Pub/Sub OIDC token verified against Google JWKS with RS256, issuer, audience, expiry and the configured verified service-account email. | `GooglePlayPushVerifier.test.ts` |
| Google Play replay | Message-id claim plus authoritative re-fetch from the Android Publisher API. | `StoreBillingGooglePlay.test.ts` |
| Concurrency | Per-purchase KV lock, optimistic version guard (`updatePurchase` returns null on a stale version), monotonic `last_event_at` guard, and bounded entitlement-write retries. | `StoreBillingRepository` stale-version tests, `StoreBillingStripeCoexistence` |
| Expiry and revocation | Expired-premium sweep strips dead subscriptions; Google voided purchases revoke; gift refunds reverse extensions; self-serve refunds cancel immediately; a full manual refund of the current period revokes through the shared refund policy (SIDRA-006). | `StripeWebhookRefund`, `StripeWebhookRefundPolicy`, `RefundRevocationPolicy`, `StripeGiftReversalHandler`, `StoreBillingGooglePlay` |

No signature bypass, replay, or duplicate-application defect was proven.

---

## SIDRA-005 — Subscription with no recorded end was treated as perpetual

- **Severity:** Medium
- **Component:** `services/api/src/api/user/UserHelpers.ts` (`evaluatePaidPremiumEntitlement`, reached through `checkIsPremium`)
- **Status:** Fixed

### Root cause

`getEffectivePremiumUntil()` returns `null` when both `premiumUntil` and `premiumGiftExtensionEndsAt` are `null`. The paid-premium branch treated a `null` effective end as “open-ended” for **any** positive `premiumType`, not only `LIFETIME`:

```ts
if (effective == null) {
	return {isPremium: true, reason: 'active-paid-premium'};
}
```

A row with `premium_type = SUBSCRIPTION` and no end date therefore behaved exactly like a lifetime entitlement. That state is reachable from a partial or legacy write, and from `StripeCheckoutService.repairProvisionableBlockingSubscriptionState`, which sets `premium_type` whenever Stripe reports a provisionable subscription but only sets `premium_until` when a period end is computable.

### Impact

Indefinite premium without a paid period. Because `checkIsPremium()` also gates the expired-premium sweep, the state was self-sustaining: the sweep would never strip it.

### Remediation

Only `LIFETIME` is open-ended. A non-lifetime entitlement with no recorded end now resolves to `{isPremium: false, reason: 'free'}`. A gift-only subscription still resolves through its gift extension, and lifetime rows are unchanged.

### Evidence

- `services/api/src/api/user/UserHelpers.test.ts`: subscription with no end is denied; gift-only subscription stays entitled through its extension; lifetime stays entitled.
- All 28 tests in that file pass, as do the full targeted billing suites.

---

## SIDRA-006 — Refunded subscriptions kept the paid entitlement

- **Severity:** Medium (billing integrity; refunded service remained available)
- **Component:** `services/api/src/api/stripe/services/StripeDisputeWebhookHandler.ts`, `services/api/src/api/stripe/services/RefundRevocationPolicy.ts`
- **Status:** Fixed — policy approved and enforced

### Approved policy

1. A verified **full** refund covering the current paid subscription period immediately revokes the corresponding Premium entitlement.
2. A **partial** refund does not automatically revoke Premium; it is recorded and handled by context.
3. A cancellation without a refund preserves Premium until the already-paid period expires (unchanged: `cancel_at_period_end`).
4. Chargebacks/disputes suspend or revoke entitlement through the existing dispute handler.
5. A refund for an older billing period must never revoke a newer, independently valid subscription.

### Root cause

`handleRefund` (the `charge.refunded` path used by dashboard/API refunds) marked the payment refunded and applied the refund allowance, but performed no entitlement action. Only the self-serve endpoint cancelled the subscription, so a manual refund left `premium_until` in place and the user kept access until the period rolled over.

A second, subtler problem blocked a naive fix: the pinned Stripe API version (SDK `22.6.2`, OpenAPI `v2442`) no longer exposes `Charge.invoice` or `PaymentIntent.invoice`, and the local `Payment` row's `invoice_id` is advanced on every renewal (one row per checkout session). Attributing the refund to the invoice that was actually refunded therefore cannot rely on the payment row; it must match the charge/payment intent against the invoice payment rows.

### Remediation

- `RefundRevocationPolicy.evaluateRefundEntitlementAction` is the single decision point. It revokes only when the refund is full, the refunded subscription equals the user's current subscription, and the refunded invoice's `period_start`/`period_end` contain the current time. Unknown periods and unattributable refunds fail closed (no revocation).
- `handleRefund` resolves the refunded invoice by matching the charge id or payment intent against the customer's invoice payments (last 100 invoices, expanded `payments.data.payment`). If the lookup fails or no invoice matches, the entitlement is left untouched and the event is logged.
- On a revoking decision the subscription is cancelled immediately through `cancelSubscriptionImmediately(userId, 'full_refund_current_period', expectedSubscriptionId)`, which clears `stripe_subscription_id` and downgrades `premium_type` while preserving any independently earned gift extension. The action is deduplicated by a durable claim keyed by charge id, so duplicate `charge.refunded` deliveries cancel once.
- Partial refunds keep the payment in `completed` state (not `refunded`) and are logged for finance review.
- Self-serve refunds already cancel immediately and pass the expected subscription id, so a stale refund cannot cancel a newer subscription.

### Verification

- `services/api/src/api/stripe/tests/RefundRevocationPolicy.test.ts` (8 tests): full/partial, missing subscription, different subscription, unknown period, stale/previous period, start/end boundaries.
- `services/api/src/api/stripe/tests/StripeWebhookRefundPolicy.test.ts` (6 tests): full refund revokes; partial refund keeps premium and payment state; duplicate + retried events cancel once; refund of a previous period after renewal — with the payment row deliberately pointing at the newer invoice — leaves the newer subscription intact; a separately earned gift extension survives the revocation; an unattributable refund fails closed.
- `services/api/src/api/stripe/tests/StripeWebhookRefund.test.ts` unchanged and passing (refund allowance, gift refunds, donation refunds, self-serve teardown).

---

## Phase 3 residual risks

| ID | Observation | Status |
|---|---|---|
| RS-01 | Manual Stripe refunds did not revoke the paid period. | **Resolved** by SIDRA-006: the approved refund policy is enforced on `charge.refunded`, with fail-closed invoice attribution and duplicate protection. |
| RS-02 | Stripe does not guarantee event ordering. A delayed `customer.subscription.updated` carrying a provisionable status can transiently restore access after a cancellation event; the reconciliation sweep and the next subscription event repair it, but the window is not eliminated at write time. | Mitigated, not eliminated. |
| RS-03 | The worker accepts Stripe signatures up to 7 days old so queued events survive queue delays. The durable event claim uses the same 7-day TTL, so the replay window and the dedupe window are aligned; the edge still enforces Stripe's default tolerance. | Accepted with rationale. |
| RS-04 | Store notification claims expire after 7 days. Replay after expiry is neutralized because every apply re-fetches authoritative state from Apple or Google, so the old payload cannot restore stale entitlement by itself. | Accepted with rationale. |
| RS-05 | The Google Play push envelope's `subscription` field is not pinned to a configured Pub/Sub subscription name. The trust boundary remains the OIDC audience + verified service-account email. | Low, open. |

---

## Phase 4 — Administration and identity

Audited 2026-10-21. Commands and results are in `TEST-MATRIX.md`. Coverage: `services/api/src/api/admin/tests` (68 files / 479 tests) and `cargo test -p sidra_admin --lib` (140 tests).

### Verified controls

| Property | Control | Evidence |
|---|---|---|
| Admin route coverage | All **119** `/admin/**` Hono routes register `requireAdminACL`/`requireAnyAdminACL`; a repository scan found no admin route without the middleware. | Route-inventory scan over every controller |
| Vertical authorization | `requireAdminAccess` demands `admin:authenticate` from the session/bearer user (or the key's ACL snapshot), wildcard-aware, and re-checks the key owner's current ACLs. | `AdminEndpointsAuthorization`, `AdminApiKeyAuthorization` |
| Admin API key delegation | A key may hold only ACLs its creator holds (`AdminApiKeyService.assertGrantableAcls`), is scoped to its creator for list/get/update/revoke, and stops working when the owner loses `admin:authenticate` or any ACL the route requires. | `AdminApiKeyACLValidation`, `AdminApiKeyAuthorization`, `AdminApiKeyLifecycle`, `AdminApiKeyRevocation` |
| Admin API key owner standing | Key authentication resolves the owner before trusting the key; a closed or actively banned owner now fails the request (SIDRA-008). | `AdminApiKeyAuthentication` |
| ACL mutation authority | `PUT /admin/users/:id/acls` refuses self-mutation, rejects unknown ACL strings with 400, refuses each new ACL the actor does not hold, and (SIDRA-007) refuses a target holding active ACLs the actor does not hold. | `AdminSetUserAclsValidation` |
| CSRF | Unsafe methods require a matching `Origin` **and** a per-user HMAC token supplied by header, query or URL-encoded form; GET/HEAD are exempt; `/oauth2_callback` and `/auth/start` are exempt because their signed state/verifier check is the CSRF control. The token cookie is `HttpOnly; SameSite=Lax`, and `Secure` with the `__Host-` prefix when secure cookies are configured. | `apps/admin/src/middleware/csrf.rs` tests: missing token, foreign token, GET exemption, token bound to one user |
| OAuth state | `state` is an HMAC-signed timestamp + nonce bound to a browser-generated verifier held by the callback page; a tampered, expired or unbound state is rejected before the code exchange. | `routes/auth.rs` state tests |
| Session cookie | `admin_session` is HMAC-SHA256 over JSON (user id, access token, creation time), with a 7-day age re-checked server-side, `HttpOnly; SameSite=Lax`, `Secure` when configured, path-scoped to the admin base path. | `session.rs` tests: tampered signature, wrong secret, expiry, garbage |
| Session rotation | Every successful login issues a new session and clears any previous cookie at both the base path and `/`; the CSRF token is re-derived for the new user id. | `routes/auth.rs` |
| Logout | `POST /logout` revokes the OAuth access token and clears the session cookie at both paths; `GET /logout` never mutates state (redirect only). | `routes/auth.rs` |

### SIDRA-007 — An admin could rewrite the ACLs of a more privileged account

- **Severity:** Medium
- **Component:** `services/api/src/api/admin/services/AdminUserSecurityService.ts` (`setUserAcls`)
- **Status:** Fixed

#### Root cause

Authorization checked only that the actor could **grant** the new ACL set:

```ts
requireGrantedAdminACLs(acls, data.acls);
```

The target's existing ACLs were never compared. Any holder of `acl:set:user` could therefore call `PUT /admin/users/:id/acls` for a wildcard superadmin (or a more privileged peer) and replace their permissions, removing `admin:authenticate`, `audit_log:view` or the wildcard. This is a destructive vertical action available to a lower-privileged role, recorded in the audit log as an ordinary `set_acls` write. Self-mutation was already refused, so the actor could not use it directly on their own account.

#### Remediation

`setUserAcls` now also requires the actor to hold every **active** ACL the target currently holds, evaluated before the grant check:

```ts
requireGrantedAdminACLs(acls, filterKnownAdminACLs(user.acls));
requireGrantedAdminACLs(acls, data.acls);
```

Wildcard actors are unaffected. Retired ACL strings are not authority and are ignored, so a legacy row cannot block its own cleanup.

#### Evidence

- `AdminSetUserAclsValidation.test.ts`, four new cases: strip refused (`MISSING_ACL`, stored set unchanged), grant refused, subset rewrite allowed, wildcard actor allowed.
- The file's other four cases (unknown ACL rejected with 400, retired ACL not listed, save over a retired ACL, `@me`) still pass.

### SIDRA-008 — Admin API keys outlived their owner's ban

- **Severity:** Medium
- **Component:** `services/api/src/api/middleware/UserMiddleware.ts` (admin API key branch)
- **Status:** Fixed

#### Root cause

Key authentication resolved `apiKey.createdById` and populated the request user whenever the owner row existed:

```ts
const user = await ctx.get('apiContext').services.users.findUnique(apiKey.createdById);
if (user) { /* authenticate as an admin */ }
```

`AdminMiddleware` re-checks the owner's current **ACLs**, but no path checked account standing. A key therefore kept working after its owner was suspended (temporary ban) or closed. The owner cannot sign in to revoke it, and an attacker holding the key needed no session at all — the ban did not remove the credential.

#### Remediation

Owner standing is now part of key authentication, using the same predicate that gates sessions and bearer tokens:

```ts
if (user && !isSignInRefused(user)) { /* authenticate */ }
else { recordAuthFailure(resolvedClientIp, tokenHash); }
```

A refused owner yields an unauthenticated request (401 at the admin middleware) and an auth-failure record. A self-disabled account with no active ban keeps its key, matching session behaviour.

#### Evidence

- `AdminApiKeyAuthentication.test.ts`: new case sets `temp_banned_until` in the future and `UserFlags.DISABLED` on the key owner, then asserts the key gets `401`. All 10 tests in the file pass, including valid/invalid/revoked/prefix cases.

### Phase 4 residual risks

| ID | Observation | Status |
|---|---|---|
| RS-06 | The admin session is a stateless HMAC-signed cookie. Logout revokes the OAuth access token and clears the cookie, but a copied cookie remains structurally valid until its 7-day age expires; every API call it makes fails because the token is revoked, so the practical impact is a shell UI rather than API access. | Accepted with rationale. Server-side session ids would be required to eliminate it. |
| RS-07 | The admin OAuth client is a confidential client (client secret, `client_secret_post`) and does not use PKCE. The `state` value is signed and bound to a per-login verifier held by the callback page, which prevents login CSRF and code injection, but an intercepted authorization code plus client secret would still redeem. | Accepted with rationale (confidential client, TLS-only redirect URI). |
| RS-08 | An admin API key's ACL snapshot is fixed at creation; a *widened* owner later cannot widen the key, and a narrowed owner immediately narrows every request through `ensureAdminApiKeyOwnerCanUseACLs`. Keys are not re-scoped automatically beyond that. | Accepted by design. |

---

## SIDRA-009 — Attachment URL re-signing had no channel authorization

- **Severity:** High (object-level authorization bypass; private media access survives removal from a channel)
- **Component:** `services/api/src/api/attachment/AttachmentController.ts` (`POST /attachments/refresh-urls`)
- **Status:** Fixed

### Root cause

The endpoint re-signed every attachment URL the caller named with no membership, channel-permission or existence check:

```ts
refreshed_urls: urls.map((original) => ({original, refreshed: signAttachmentUrl(original)}))
```

Attachment storage keys are `attachments/{channelId}/{attachmentId}/{filename}` and attachment ids are snowflakes. A user who had access to a private channel, saved the URLs and was later removed (or whose guild access was revoked) could keep every URL alive forever by re-signing it. Anyone who obtained such a URL could do the same. Nothing tied the re-signing to the ability to view the channel, and the OpenAPI description documented the omission.

### Reproduction

Regression test `AttachmentController.test.ts` creates a guild channel, an outsider account, and posts an attachment-shaped URL for that channel. With the fix removed the outsider receives `200` and a refreshed URL; with the fix in place the request is rejected (`403`/`404`) and no URL is returned.

### Remediation

The controller now parses the channel id out of each attachment storage key (`attachmentStorageKeyFromUrl`), deduplicates channels in the batch, and calls the standard `BaseChannelAuthService.getChannelAuthenticated` for each one before signing anything. Non-attachment URLs still pass through unchanged. This is the same VIEW_CHANNEL/DM-participant path used to read the channel itself, so bots and session callers are covered.

### Evidence

- `services/api/src/api/attachment/AttachmentController.test.ts` (4 tests): outsider rejected with no `refreshed_urls` payload, member refresh succeeds, foreign URL returned unchanged, unauthenticated caller gets 401. The outsider case fails with `200` when the authorization loop is removed.

---

## Phase 5 — application security (in progress)

Reviewed 2026-10-21, highest-risk areas first. Phase 5 is **not complete**; the table records what was verified and what remains unexamined.

### Verified or hardened in this pass

| Area | Result | Evidence |
|---|---|---|
| Admin authorization | Every mounted `/admin/**` route is runtime-checked for authentication and ACL denial; regression test enforces it. | `AdminRouteAclCoverage` (Phase 4) |
| Attachment capabilities | Re-signing now requires VIEW_CHANNEL/DM access to the owning channel (SIDRA-009). | `AttachmentController.test.ts` |
| Upload authorization and limits | `AttachmentUploadService` resolves the caller's channel permissions before minting presigned URLs and enforces `max_attachment_file_size` from resolved limits; multipart completion re-checks the channel. | code review of `AttachmentUploadService.ts` (lines 136, 368, 491, 510) |
| URL unfurling / SSRF | The unfurl service resolves and rejects loopback, link-local, private, CGNAT and encoded-IP targets, redirects re-validate the destination, and hostnames like `localhost` are refused. | `services/unfurl/src/network_policy.rs` and `http_fetch.rs` tests |
| Download redirects | `/dl/**` paths are normalised, empty/`.`/`..`/NUL segments are rejected, only the `desktop/` prefix is served, and redirects always target the fixed package origin. | `download/DownloadRedirects.ts` code review |
| SQL injection | Repository access is parameterised; the only interpolated identifiers are internal table/index names passed through `quoteIdentifier`, never request input. | code review of `database/PostgresKvQueryExecutor.ts`, `PostgresKvDefaultTtlExpiry.ts` |
| XSS | Admin HTML is rendered through `maud`, which escapes interpolated content; the web app renders message text through React with no raw message HTML injection. The four `dangerouslySetInnerHTML` call sites receive highlighter output, not raw message content. | code review of `apps/admin/src/templates`, `apps/web/src/features/messaging` |
| CSRF | Admin unsafe methods require a matching Origin plus a per-user token (Phase 4). | `apps/admin` CSRF tests |
| CORS | `credentials` defaults to `false`, the API allowlist comes from configuration, and `*` is used only for webhook and `/.well-known` discovery routes. A cross-origin browser caller therefore cannot attach cookies to a personalized response. | `packages/hono/src/middleware/Cors.ts`, `MiddlewarePipeline.ts` |
| Mass assignment (sampled) | 14 request-to-persistence paths sampled (`BanAdminController`, `ChannelController`, `UserAuthController`, admin config, store billing, user/guild settings). Bodies reach services only after zod validation, and server-derived fields (`type`, `url`, `hashes`, `guild_id`) are applied after the spread, so a caller cannot set them. No unbounded `repo.update(body)` pattern found. | code review |
| Realtime gateway (targeted) | Four highest-risk paths verified (below). | code review of `services/realtime-gateway/src` |
| Electron boundary | Hardened by construction (below); one residual hardening gap recorded as RS-10. | code review of `apps/desktop/src` |

### Realtime gateway — reviewed paths

The gateway is ~700 Erlang modules; this is a targeted review of the paths that decide *who may see or join what*, not an exhaustive audit.

| Path | Control verified |
|---|---|
| Identify | `handle_identify` is rate-limited per peer IP (`session_abuse_protection:check_identify_rate`) before any work; the token and properties are validated and the session is started through the API (`RpcSessionStart`), so the guild list is derived from the authenticated account, never from client input. |
| Guild connect | `session_connection_guild` reacts to a `not_member` result from the guild process by dropping the guild from the session (`handle_not_member`). Membership is decided server-side by the guild process, so a client cannot subscribe to a guild it does not belong to. |
| Voice join / move | `guild_voice_permissions:check_voice_permissions_and_limits/6` requires VIEW_CHANNEL **and** CONNECT, a member-timeout check, channel capacity, camera limit and per-user connection limit before the voice state is created. An invisible channel cannot be joined by naming its id. |
| Member-list subscribe | `guild_subscription_handler:process_lazy_subscribe_for_guild` requires `can_view_channel` **and** `can_view_channel_members` **and** the thread-visibility gate before a lazy subscription is created; the list itself filters members through a `can_view_channel` visibility memo, so a member who cannot see the channel is not disclosed. |

Rate limiting for identify, dispatch and heartbeat is present (`gateway_handler_rate_limit`, `session_abuse_protection`). The Erlang test suite was **not run**: this environment has no `erl`/`rebar3`.

### Electron boundary — reviewed controls

- `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, `allowRunningInsecureContent: false` on the main window; the preload exposes one typed object through `contextBridge` and never the raw `ipcRenderer` or a generic `invoke`.
- `setWindowOpenHandler` denies by default; allowed popouts must be named and match a trusted origin and a fixed path set. Every other URL goes through `openExternalDeduped`, which allows only `http`, `https`, `mailto`, `tel`, `appstream` and the app protocol, then de-duplicates within 500 ms.
- `will-navigate` and `will-frame-navigate` refuse untrusted origins and reserved local paths on the main window and on every child window (`attachChildWindowGuards`).
- `theme-local-files-read` only reads paths previously returned by a native open dialog (allowlist) and caps size, so it is not an arbitrary file read. The allowlist is process-global rather than per-`webContents` (RS-10 note).

### Still not audited (must not be read as clean)

- Exhaustive gateway audit: call/DM voice paths, presence fan-out target selection, cluster handoff state, and abuse under concurrency.
- Guild/role permission edge cases beyond the routes sampled (2,000+ permission call sites were not exhaustively traced).
- `apps/web` client-side injection sinks outside messaging, and the admin HTML templates beyond the escaping review.
- Container-image vulnerability scanning (Phase 6 covers the dependency audit, not image scanning).

---

## SIDRA-010 — Self-hosting example shipped live placeholder secrets

- **Severity:** High for a self-hosted deployment that copies the example without editing it (known signing keys and database password)
- **Component:** `deploy/self-hosting/.env.example` (consumed by `docker-compose.yml`)
- **Status:** Fixed

### Root cause

Every secret the compose stack requires was prefilled with the literal `CHANGE_ME`. Compose only rejects a *missing or empty* value (`${VAR:?message}`), so the placeholder satisfied every guard and the stack started with values published in this repository: `SIDRA_ADMIN_SECRET_KEY_BASE` (admin cookie HMAC), `SIDRA_GATEWAY_RPC_AUTH_TOKEN`, `SIDRA_MEDIA_PROXY_SECRET_KEY`, `SIDRA_SUDO_MODE_SECRET`, `SIDRA_CONNECTION_INITIATION_SECRET`, `SIDRA_PROFILE_PSEUDONYM_SECRET`, `LIVEKIT_API_SECRET`, `POSTGRES_PASSWORD`, `MEILI_MASTER_KEY` and the VAPID pair.

### Reproduction

```
cp deploy/self-hosting/.env.example /tmp/x.env
docker compose --env-file /tmp/x.env -f deploy/self-hosting/docker-compose.yml config | grep -c CHANGE_ME
```

Before the fix this exited `0` and printed `244` resolved occurrences, including `SIDRA_ADMIN_SECRET_KEY_BASE: CHANGE_ME` and `SIDRA_POSTGRES_PASSWORD: CHANGE_ME`. Anyone who knows the repository could forge an admin session signature or authenticate to the gateway RPC surface of such an instance.

### Remediation

The `.env.example` now leaves every required secret empty, so a copied file cannot boot: compose fails interpolation with `required variable … is missing a value: set … in .env` and names each one. Non-secret defaults (`SIDRA_DOMAIN`, `SIDRA_S3_ACCESS_KEY`, `LIVEKIT_API_KEY`) keep their values. A comment states which commands generate the values. Existing installs that already run with `CHANGE_ME` must rotate — the file change cannot protect them.

### Evidence

- `docker compose config` on the fixed example: exit `1` with a per-variable error; on the previous example: exit `0`, 244 occurrences.
- Regression test: `packages/config/src/__tests__/DeployEnvCoverage.test.ts` → "no required value ships a literal that a copy of the example would run with". It reads the compose `:?` names and fails when one has a non-empty value that is not a documented non-secret default. The same assertion run against the pre-fix file reports 15 unsafe names.

---

## Phase 6 — infrastructure, dependencies and CI

### Container and orchestration

| Control | Result |
|---|---|
| Runtime user | 13/13 Dockerfiles define a non-root `USER`. |
| Pod hardening | The shared Helm helpers apply `runAsNonRoot: true`, `seccompProfile: RuntimeDefault`, `automountServiceAccountToken: false`, `enableServiceLinks: false` to every workload, and `allowPrivilegeEscalation: false` plus `capabilities.drop: [ALL]` to every container. |
| Edge | Additionally sets `readOnlyRootFilesystem: true`, runs as uid 65532 and starts with `net.ipv4.ip_unprivileged_port_start` so it never needs a privileged port. |
| Secret material | The chart generates 64-character `randAlphaNum` values when `secrets.generate` is true, re-reads an existing release secret through `lookup` so upgrades do not rotate keys, fails when `secrets.generate` is false and a value is empty, and requires the VAPID pair together. No secret literal is committed in `values.yaml`. |
| Network policy | Ingress is default-deny per release; the edge accepts only 8080 (plus 80/443 when a load balancer is used) from the configured namespace selector, and LiveKit is isolated. The policy is opt-in via `networkPolicy.enabled`, and egress is not restricted (RS-12). |
| Gaps | `readOnlyRootFilesystem` is not set on the application workloads (RS-11), and base images use floating tags such as `node:26-trixie-slim` rather than digests, so a rebuild can pick up different bits (RS-13). |

### CI and supply chain

| Control | Result |
|---|---|
| Action pinning | Every third-party `uses:` is a full 40-character commit SHA (0 `@vN` references). Local workflow reuse (`./.github/workflows/_build-image.yaml`) is the only non-SHA reference. |
| Token scope | Every workflow declares an explicit `permissions:` block; the three that need no token (`validate`, `labeller`, `lock-closed-conversations`, `i18n-*`) declare `permissions: {}`. |
| `pull_request_target` | Used only by `labeller.yaml` and `lock-closed-conversations.yaml`. Neither checks out pull-request code; the labeller only runs `actions/labeler`, and the lock workflow runs `gh api` against the event's number with a short-lived GitHub App token scoped to discussions/issues/pull-requests. |
| Script injection | The only workflow that interpolates event data (`validate.yaml`) passes `github.event.pull_request.title` through `env:` and compares it in bash; no `${{ }}` appears inside a `run:` script with untrusted input. |
| Downloads | No `curl … | sh` or `wget … | sh` execution found in workflows or composite actions. |
| Missing controls | Branch protection, required reviews, tag protection and registry immutability are repository settings that were **not** changed or inspected; they are recommendations only. |

### Dependency audit

`pnpm audit --prod` (2026-10-21, 1,145 production dependencies): **0 critical, 8 high, 7 moderate, 1 low**. Triage:

| Advisory | Severity | Reachability | Fix |
|---|---|---|---|
| `sharp` librsvg `CVE-2026-96889` | High | **Reachable in principle.** `services/api` decodes untrusted avatar/asset images with sharp, and SVG is an accepted asset format (`EntityAssetService.isSvgMetadata`, `StorageObjectHelpers`). A crafted SVG that reaches a sharp rasterisation path runs through librsvg. Not reproduced here. | `sharp >= 0.35.5` (native rebuild required) |
| `devalue` (6 advisories: `uneval`/`stringify` amplification, ArrayBuffer revivers, `__proto__` handling) | High/moderate/low | `apps/docs` only (Astro SSR serialisation); not in the API or web client. | `devalue >= 5.9.3` |
| `vite` (3 advisories: `launch-editor` on Windows) | High/moderate | `apps/docs` build/dev dependency only; never shipped to users. | `vite >= 8.3.3` |
| `http-cache-semantics`, `source-map-js`, `smol-toml`, `postcss-selector-parser` | High/moderate | `apps/docs` transitive only. | see `pnpm audit` |
| `hono` `serveStatic` double-decode | Moderate | **Not reachable**: no route in `services/api`, `packages/hono` or `apps/web` calls `serveStatic`; only `apps/docs` has its own serving function. | `hono >= 4.13.11` |

No `cargo audit` or Erlang advisory scan was run: neither `cargo-audit` nor the Erlang toolchain is installed in this environment.

### Residual risks from Phase 6

| ID | Observation | Status |
|---|---|---|
| RS-11 | Application workloads do not set `readOnlyRootFilesystem`. Adding it needs a per-service check that no code writes to the image filesystem (temp uploads, cache dirs), which cannot be verified without running the chart. | Open — hardening recommendation, not applied |
| RS-12 | NetworkPolicy restricts ingress only; egress is unrestricted, so a compromised pod can reach arbitrary hosts. Adding egress rules needs the full dependency list (S3, Stripe, APNs, FCM, SMTP, DNS). | Open — accepted for now |
| RS-13 | Base images float on tags (`node:26-trixie-slim`, `debian:trixie-slim`, `rust:1-trixie`). A compromised or retagged upstream image would be picked up on the next build. | Open — recommend digest pinning plus a Renovate/Dependabot rule |
| RS-14 | Self-hosted installations that already started with the `CHANGE_ME` example keep those keys; the fix only prevents new installs. | Open — rotation guide needed |
| RS-15 | `sharp`/librsvg high advisory remains until the native dependency is upgraded; until then SVG processing of untrusted input is the exposure. | Open — upgrade tracked as the fix |

---

## Open / unverified observations

These are *suspicions or code-review observations*, not proven vulnerabilities. They are listed so they are not mistaken for verified findings.

| ID | Observation | Status |
|---|---|---|
| OBS-01 | `LiveKitService.createToken` grants publish rights per *source*, never per quality. This is the structural reason SIDRA-004 exists. | Open (by design of LiveKit grants) |
| OBS-02 | `checkHasActivePaidPremium` falls back to `premiumUntil + PREMIUM_GRACE_PERIOD_MS` when `premiumGraceEndsAt` is null. This extends entitlement beyond the recorded period; whether it matches billing policy has not been verified against Stripe state. | Unverified — Phase 3 |
| OBS-03 | `checkIsPremium` returns `true` for every bot account regardless of the owner's entitlement. This appears to be deliberate product policy for application limits but is not documented in code. | Unverified — needs product owner confirmation |
| OBS-04 | Admin session cookie is HMAC-signed but not encrypted, and carries an OAuth access token. Confidentiality relies on TLS only. | Reviewed in Phase 4: accepted, `Secure` when configured, `HttpOnly`, `SameSite=Lax`, 7-day cap. Not encrypted by design (stateless cookie). |
