// SPDX-License-Identifier: AGPL-3.0-or-later

import type { AdminAuditLog } from "@app/api/admin/AdminRepository";
import type { TestAccount } from "@app/api/auth/tests/AuthTestUtils";
import { createTestAccount, setUserACLs } from "@app/api/auth/tests/AuthTestUtils";
import { getConfig } from "@app/api/Config";
import { setCassandraQueryExecutorForTesting } from "@app/api/database/CassandraQueryExecution";
import { NatsConfigPublisher } from "@app/api/instance/NatsConfigPublisher";
import { InstanceConfigWriteRaceExecutor } from "@app/api/instance/tests/InstanceConfigWriteRaceExecutor";
import { getAdminRepository } from "@app/api/middleware/ServiceSingletons";
import type { ApiTestHarness } from "@app/api/test/ApiTestHarness";
import { createApiTestHarness } from "@app/api/test/ApiTestHarness";
import { InMemoryCassandraQueryExecutor } from "@app/api/test/InMemoryCassandraQueryExecutor";
import { HTTP_STATUS } from "@app/api/test/TestConstants";
import { createBuilder, createBuilderWithoutAuth } from "@app/api/test/TestRequestBuilder";
import { AdminACLs } from "@sidra/constants/src/AdminACLs";
import { APIErrorCodes } from "@sidra/constants/src/ApiErrorCodes";
import type { InstanceConfigResponse } from "@sidra/schema/src/domains/admin/AdminSchemas";
import {
	type LegacyPushServiceDeliveryWire,
	toLegacyPushServiceDeliveryWire,
} from "@sidra/schema/src/domains/admin/PushRelaySchemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const PUSH_RELAY_CONFIG_KEY = "push_service_delivery_config";

describe("instance config admin PATCH under concurrent writes", () => {
	let harness: ApiTestHarness;
	let executor: InstanceConfigWriteRaceExecutor;

	beforeAll(async () => {
		harness = await createApiTestHarness();
		executor = new InstanceConfigWriteRaceExecutor(new InMemoryCassandraQueryExecutor());
		setCassandraQueryExecutorForTesting(executor);
	});

	beforeEach(async () => {
		await harness.reset();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	afterAll(async () => {
		await harness.shutdown();
	});

	const createAdmin = async (): Promise<TestAccount> =>
		await setUserACLs(harness, await createTestAccount(harness), [
			AdminACLs.AUTHENTICATE,
			AdminACLs.INSTANCE_CONFIG_VIEW,
			AdminACLs.INSTANCE_CONFIG_UPDATE,
		]);

	const patchConfig = (admin: TestAccount, body: Record<string, unknown>) =>
		createBuilder<InstanceConfigResponse>(harness, admin.token).patch("/admin/instance/config").body(body);

	const spyOnPushRelayPublishes = () => vi.spyOn(NatsConfigPublisher.prototype, "publish").mockResolvedValue(undefined);

	async function readStoredPushRelay(): Promise<LegacyPushServiceDeliveryWire> {
		const raw = await executor.readDirectly(PUSH_RELAY_CONFIG_KEY);
		if (raw === null) throw new Error("push relay config was never stored");
		return JSON.parse(raw) as LegacyPushServiceDeliveryWire;
	}

	async function listConfigUpdateAudits(): Promise<Array<AdminAuditLog>> {
		const logs = await getAdminRepository().listAllAuditLogsPaginated(100000);
		return logs.filter((log) => log.action === "update_instance_config");
	}

	it("merges a standalone forwarding patch into the stored domain migration config", async () => {
		const admin = await createAdmin();
		await patchConfig(admin, { domain_migration: { enabled: true, rollout_basis_points: 250 } }).execute();

		const updated = await patchConfig(admin, { domain_migration: { standalone_forwarding: true } }).execute();

		expect(updated.domain_migration).toMatchObject({
			enabled: true,
			rollout_basis_points: 250,
			standalone_forwarding: true,
			config_version: 2,
		});
	});

	it("persists the self-hosted inactivity warning threshold and returns it from the config API", async () => {
		const config = getConfig();
		const originalSelfHosted = config.instance.selfHosted;
		config.instance.selfHosted = true;
		try {
			const admin = await createAdmin();
			const updated = await patchConfig(admin, {
				accounts: { inactivity_deletion_threshold_days: 180 },
			}).execute();
			const reread = await createBuilder<InstanceConfigResponse>(harness, admin.token)
				.get("/admin/instance/config")
				.execute();

			expect(updated.accounts.inactivity_deletion_threshold_days).toBe(180);
			expect(reread.accounts.inactivity_deletion_threshold_days).toBe(180);
		} finally {
			config.instance.selfHosted = originalSelfHosted;
		}
	});

	it("stores and publishes the personal notes policy", async () => {
		const admin = await createAdmin();
		const updated = await patchConfig(admin, { policy: { personal_notes_enabled: false } }).execute();
		expect(updated.policy.personal_notes_enabled).toBe(false);

		const discovery = await createBuilderWithoutAuth<{ community: { personal_notes_enabled: boolean } }>(harness)
			.get("/.well-known/sidra")
			.execute();
		expect(discovery.community.personal_notes_enabled).toBe(false);

		const reenabled = await patchConfig(admin, { policy: { personal_notes_enabled: true } }).execute();
		expect(reenabled.policy.personal_notes_enabled).toBe(true);
	});

	it("rejects account lifecycle updates on the hosted instance", async () => {
		const config = getConfig();
		const originalSelfHosted = config.instance.selfHosted;
		config.instance.selfHosted = false;
		try {
			const admin = await createAdmin();
			await patchConfig(admin, { accounts: { inactivity_deletion_threshold_days: 180 } })
				.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
				.execute();
		} finally {
			config.instance.selfHosted = originalSelfHosted;
		}
	});

	it("stores and returns SSO button labels and group role mappings", async () => {
		const admin = await createAdmin();
		const updated = await patchConfig(admin, {
			sso: {
				button_label: "Continue with Sidra",
				groups_claim: "memberOf",
				group_role_mappings: [{ group: "admins", role_id: "123456789012345678" }],
			},
		}).execute();
		expect(updated.sso.button_label).toBe("Continue with Sidra");
		expect(updated.sso.groups_claim).toBe("memberOf");
		expect(updated.sso.group_role_mappings).toEqual([{ group: "admins", role_id: "123456789012345678" }]);
		const reread = await createBuilder<InstanceConfigResponse>(harness, admin.token)
			.get("/admin/instance/config")
			.execute();
		expect(reread.sso.group_role_mappings).toEqual(updated.sso.group_role_mappings);
	});

	it("stores, publishes, and clears custom CSS without changing its whitespace", async () => {
		const admin = await createAdmin();
		const css = ":root { --sidra-brand: #4641d9; }\n";
		const updated = await patchConfig(admin, { app_public: { branding: { custom_css: css } } }).execute();
		expect(updated.app_public.branding.custom_css).toBe(css);

		const discovery = await createBuilderWithoutAuth<{
			app_public: { branding: { custom_css?: string | null } };
		}>(harness)
			.get("/.well-known/sidra")
			.execute();
		expect(discovery.app_public.branding.custom_css).toBe(css);

		const cleared = await patchConfig(admin, { app_public: { branding: { custom_css: null } } }).execute();
		expect(cleared.app_public.branding.custom_css).toBeNull();
	});

	it("rejects custom CSS over the published size limit", async () => {
		const admin = await createAdmin();
		await patchConfig(admin, {
			app_public: { branding: { custom_css: "x".repeat(32769) } },
		})
			.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
			.execute();
	});

	it("stores normalized trusted link domains and publishes them through discovery", async () => {
		const config = getConfig();
		const originalSelfHosted = config.instance.selfHosted;
		config.instance.selfHosted = true;
		try {
			const admin = await createAdmin();
			const updated = await patchConfig(admin, {
				app_public: { branding: { trusted_domains: [" Example.COM ", "*.example.com", "bücher.example"] } },
			}).execute();
			expect(updated.app_public.branding.trusted_domains).toEqual([
				"example.com",
				"*.example.com",
				"xn--bcher-kva.example",
			]);

			const discovery = await createBuilderWithoutAuth<{
				app_public: { branding: { trusted_domains: Array<string> } };
			}>(harness)
				.get("/.well-known/sidra")
				.execute();
			expect(discovery.app_public.branding.trusted_domains).toEqual(updated.app_public.branding.trusted_domains);

			const cleared = await patchConfig(admin, { app_public: { branding: { trusted_domains: [] } } }).execute();
			expect(cleared.app_public.branding.trusted_domains).toEqual([]);
		} finally {
			config.instance.selfHosted = originalSelfHosted;
		}
	});

	it("rejects malformed and oversized trusted domain configuration", async () => {
		const admin = await createAdmin();
		for (const trusted_domains of [
			["https://example.com"],
			["127.0.0.1"],
			["example.com/path"],
			Array.from({ length: 51 }, (_, index) => `host${index}.example`),
		]) {
			await patchConfig(admin, { app_public: { branding: { trusted_domains } } })
				.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
				.execute();
		}
	});

	it("rejects trusted domain updates for hosted instances", async () => {
		const config = getConfig();
		const originalSelfHosted = config.instance.selfHosted;
		config.instance.selfHosted = false;
		try {
			const admin = await createAdmin();
			await patchConfig(admin, { app_public: { branding: { trusted_domains: ["example.com"] } } })
				.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
				.execute();
		} finally {
			config.instance.selfHosted = originalSelfHosted;
		}
	});

	it("publishes a notice with a stable ID until its content changes", async () => {
		const admin = await createAdmin();
		const startsAt = new Date(Date.now() - 60_000).toISOString();
		const endsAt = new Date(Date.now() + 7_200_000).toISOString();
		const notice = {
			message: "Maintenance tonight",
			url: "https://status.onsidra.com",
			starts_at: startsAt,
			ends_at: endsAt,
		};

		const created = await patchConfig(admin, { notice }).execute();
		expect(created.notice).toMatchObject(notice);
		expect(created.notice?.id).toBeTruthy();

		const resaved = await patchConfig(admin, { notice }).execute();
		expect(resaved.notice?.id).toBe(created.notice?.id);

		const changed = await patchConfig(admin, {
			notice: { ...notice, message: "Maintenance moved to tomorrow" },
		}).execute();
		expect(changed.notice?.message).toBe("Maintenance moved to tomorrow");
		expect(changed.notice?.id).not.toBe(created.notice?.id);
	});

	it("shows an active notice in the discovery document and hides it after it ends", async () => {
		const admin = await createAdmin();
		const startsAt = new Date(Date.now() + 3_600_000).toISOString();
		const endsAt = new Date(Date.now() + 7_200_000).toISOString();
		await patchConfig(admin, {
			notice: { message: "Read-only mode soon", starts_at: startsAt, ends_at: endsAt },
		}).execute();

		const beforeStart = await createBuilderWithoutAuth<{ notice: unknown }>(harness)
			.get("/.well-known/sidra")
			.execute();
		expect(beforeStart.notice).toBeNull();

		await patchConfig(admin, {
			notice: {
				message: "Read-only mode soon",
				starts_at: new Date(Date.now() - 60_000).toISOString(),
				ends_at: new Date(Date.now() + 3_600_000).toISOString(),
			},
		}).execute();
		const discovery = await createBuilderWithoutAuth<{ notice: { message: string; ends_at: string } | null }>(harness)
			.get("/.well-known/sidra")
			.execute();
		expect(discovery.notice?.message).toBe("Read-only mode soon");

		await patchConfig(admin, {
			notice: {
				message: "Read-only mode soon",
				starts_at: new Date(Date.now() - 7_200_000).toISOString(),
				ends_at: new Date(Date.now() - 3_600_000).toISOString(),
			},
		}).execute();
		const afterEnd = await createBuilderWithoutAuth<{ notice?: unknown }>(harness).get("/.well-known/sidra").execute();
		expect(afterEnd.notice).toBeNull();
	});

	it("removes the notice when the message is cleared", async () => {
		const admin = await createAdmin();
		await patchConfig(admin, { notice: { message: "Temporary notice" } }).execute();

		const cleared = await patchConfig(admin, { notice: { message: null } }).execute();
		expect(cleared.notice).toBeNull();
	});

	it("rejects a notice that ends before it starts", async () => {
		const admin = await createAdmin();
		await patchConfig(admin, {
			notice: {
				message: "Bad window",
				starts_at: "2026-10-26T12:00:00.000Z",
				ends_at: "2026-10-26T11:00:00.000Z",
			},
		})
			.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
			.execute();
	});

	it("rejects duplicate SSO group role mappings", async () => {
		const admin = await createAdmin();
		await patchConfig(admin, {
			sso: {
				group_role_mappings: [
					{ group: "admins", role_id: "123456789012345678" },
					{ group: "admins", role_id: "234567890123456789" },
				],
			},
		})
			.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
			.execute();
	});

	it("answers with a conflict and neither writes, publishes nor audits once every attempt has lost the race", async () => {
		const publish = spyOnPushRelayPublishes();
		const admin = await createAdmin();
		await patchConfig(admin, { push_relay: { relay_consent_accepted: false } }).execute();
		publish.mockClear();
		const auditsBefore = await listConfigUpdateAudits();
		executor.watch(PUSH_RELAY_CONFIG_KEY);
		const unaccepted = {
			relay_consent_accepted: false,
			relay_consent_accepted_at: null,
			relay_consent_accepted_by: null,
		};
		let competingWrites = 0;
		executor.competeBeforeEachWrite(async () => {
			competingWrites++;
			await executor.writeDirectly(
				PUSH_RELAY_CONFIG_KEY,
				JSON.stringify(toLegacyPushServiceDeliveryWire(unaccepted, 100 + competingWrites)),
			);
		});

		await patchConfig(admin, { push_relay: { relay_consent_accepted: true } })
			.expect(HTTP_STATUS.CONFLICT, APIErrorCodes.CONFLICT)
			.execute();

		expect(executor.events).not.toContain("write");
		expect(await readStoredPushRelay()).toEqual(toLegacyPushServiceDeliveryWire(unaccepted, 100 + competingWrites));
		expect(publish).not.toHaveBeenCalled();
		expect(await listConfigUpdateAudits()).toHaveLength(auditsBefore.length);
	});
});
