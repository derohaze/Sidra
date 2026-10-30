// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {Config} from '@app/api/Config';
import {upsertOne} from '@app/api/database/CassandraQueryExecution';
import {Db} from '@app/api/database/CassandraTypes';
import {createGuild, createRole, getMember} from '@app/api/guild/tests/GuildTestUtils';
import {getUserRepository} from '@app/api/middleware/ServiceSingletons';
import {GiftCodes} from '@app/api/Tables';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {createBuilder, createBuilderWithoutAuth} from '@app/api/test/TestRequestBuilder';
import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {UserPremiumTypes} from '@sidra/constants/src/UserConstants';
import {createUserID} from '@app/api/BrandedTypes';
import {afterAll, beforeAll, beforeEach, describe, expect, test} from 'vitest';

describe('Stripe Webhook Edge Cases', () => {
	let harness: ApiTestHarness;
	let originalVisionariesGuildId: string | undefined;
	let originalVisionariesGuildVisionaryRoleId: string | undefined;
	beforeAll(async () => {
		harness = await createApiTestHarness();
		originalVisionariesGuildId = Config.instance.visionariesGuildId ?? undefined;
		originalVisionariesGuildVisionaryRoleId = Config.instance.visionariesGuildVisionaryRoleId ?? undefined;
	});
	afterAll(async () => {
		await harness.shutdown();
		Config.instance.visionariesGuildId = originalVisionariesGuildId;
		Config.instance.visionariesGuildVisionaryRoleId = originalVisionariesGuildVisionaryRoleId;
	});
	beforeEach(async () => {
		await harness.resetData();
		const owner = await createTestAccount(harness);
		const visionariesGuild = await createGuild(harness, owner.token, 'Visionaries Webhook Test Guild');
		const visionaryRole = await createRole(harness, owner.token, visionariesGuild.id, {name: 'Visionary'});
		Config.instance.visionariesGuildId = visionariesGuild.id;
		Config.instance.visionariesGuildVisionaryRoleId = visionaryRole.id;
	});
	describe('Lifetime + subscription conflicts', () => {
		test('cannot redeem plutonium gift when already have visionary', async () => {
			const account = await createTestAccount(harness);
			await createBuilder(harness, account.token)
				.post(`/test/users/${account.userId}/premium`)
				.body({
					premium_type: UserPremiumTypes.LIFETIME,
					premium_lifetime_sequence: 5,
				})
				.execute();
			await createBuilder(harness, account.token)
				.post(`/test/gifts/PLUTONIUMGIFT`)
				.body({
					duration_type: 'months',
					duration_quantity: 1,
					created_by_user_id: account.userId.toString(),
				})
				.execute();
			await createBuilder(harness, account.token)
				.post('/gifts/PLUTONIUMGIFT/redeem')
				.expect(400, APIErrorCodes.CANNOT_REDEEM_PLUTONIUM_WITH_VISIONARY)
				.execute();
		});
	});
	describe('Gift code redemption behavior', () => {
		test('redeeming lifetime gift code grants visionary', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			await createBuilder(harness, gifter.token)
				.post('/test/gifts/LIFETIMEGIFT123')
				.body({
					duration_type: 'months',
					duration_quantity: 0,
					created_by_user_id: gifter.userId.toString(),
					visionary_sequence_number: 0,
				})
				.execute();
			const receiverBefore = await createBuilder<{
				premium_type: number;
			}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(receiverBefore.premium_type).toBe(UserPremiumTypes.NONE);
			await createBuilder(harness, receiver.token).post('/gifts/LIFETIMEGIFT123/redeem').expect(204).execute();
			const receiverAfter = await createBuilder<{
				premium_type: number;
				premium_lifetime_sequence: number | null;
			}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(receiverAfter.premium_type).toBe(UserPremiumTypes.LIFETIME);
			expect(receiverAfter.premium_lifetime_sequence).toBe(0);
			const member = await getMember(harness, receiver.token, Config.instance.visionariesGuildId!, receiver.userId);
			expect(member.roles).toContain(Config.instance.visionariesGuildVisionaryRoleId);
		});
		test('redeeming 1-month gift code grants subscription premium', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			await createBuilder(harness, gifter.token)
				.post('/test/gifts/MONTHGIFT456')
				.body({
					duration_type: 'months',
					duration_quantity: 1,
					created_by_user_id: gifter.userId.toString(),
				})
				.execute();
			await createBuilder(harness, receiver.token).post('/gifts/MONTHGIFT456/redeem').expect(204).execute();
			const receiverAfter = await createBuilder<{
				premium_type: number;
				premium_until: string | null;
			}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(receiverAfter.premium_type).toBe(UserPremiumTypes.SUBSCRIPTION);
			expect(receiverAfter.premium_until).not.toBeNull();
			const premiumUntil = new Date(receiverAfter.premium_until!);
			const now = new Date();
			const daysDiff = (premiumUntil.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
			expect(daysDiff).toBeGreaterThanOrEqual(27);
			expect(daysDiff).toBeLessThanOrEqual(32);
		});
		test('recovers a pending redemption and does not extend premium again on retry', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			await createBuilder(harness, gifter.token)
				.post('/test/gifts/RECOVERGIFT123')
				.body({
					duration_type: 'months',
					duration_quantity: 1,
					created_by_user_id: gifter.userId.toString(),
				})
				.execute();
			const receiverId = createUserID(BigInt(receiver.userId));
			await getUserRepository().redeemGiftCode('RECOVERGIFT123', receiverId);

			await createBuilder(harness, receiver.token).post('/gifts/RECOVERGIFT123/redeem').expect(204).execute();
			const firstGift = await getUserRepository().findGiftCode('RECOVERGIFT123');
			const firstPremium = await createBuilder<{premium_until: string | null}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			await createBuilder(harness, receiver.token).post('/gifts/RECOVERGIFT123/redeem').expect(204).execute();
			const retriedGift = await getUserRepository().findGiftCode('RECOVERGIFT123');
			const retriedPremium = await createBuilder<{premium_until: string | null}>(harness, receiver.token)
				.get('/users/@me')
				.execute();

			expect(firstGift?.redemptionStatus).toBe('completed');
			expect(firstGift?.redemptionMode).toBe('premium_until');
			expect(firstGift?.redemptionPremiumTargetUntil).not.toBeNull();
			expect(retriedGift?.redemptionPremiumTargetUntil?.getTime()).toBe(
				firstGift?.redemptionPremiumTargetUntil?.getTime(),
			);
			expect(retriedPremium.premium_until).toBe(firstPremium.premium_until);
		});
		test('treats a legacy redeemed gift as complete without granting premium twice', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			const code = 'LEGACYREDEEMED';
			await createBuilderWithoutAuth(harness)
				.post(`/test/gifts/${code}`)
				.body({
					duration_type: 'months',
					duration_quantity: 1,
					created_by_user_id: gifter.userId.toString(),
				})
				.execute();
			await createBuilder(harness, receiver.token).post(`/gifts/${code}/redeem`).expect(204).execute();
			const premiumBeforeRetry = await createBuilder<{premium_until: string | null}>(harness, receiver.token)
				.get('/users/@me')
				.execute();

			await upsertOne(
				GiftCodes.patchByPk(
					{code},
					{
						redemption_status: Db.set(null),
						redemption_mode: Db.set(null),
						redemption_premium_target_until: Db.set(null),
						redemption_completed_at: Db.set(null),
					},
				),
			);

			await createBuilder(harness, receiver.token).post(`/gifts/${code}/redeem`).expect(204).execute();
			const premiumAfterRetry = await createBuilder<{premium_until: string | null}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(premiumAfterRetry.premium_until).toBe(premiumBeforeRetry.premium_until);
			expect((await getUserRepository().findGiftCode(code))?.redemptionStatus).toBeNull();
		});
		test('preserves both durations when retrying a gift with a saved pending target', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			const firstCode = 'RESERVEDGIFT_A';
			const secondCode = 'RESERVEDGIFT_B';
			for (const code of [firstCode, secondCode]) {
				await createBuilderWithoutAuth(harness)
					.post(`/test/gifts/${code}`)
					.body({
						duration_type: 'months',
						duration_quantity: 1,
						created_by_user_id: gifter.userId.toString(),
					})
					.execute();
			}
			const receiverId = createUserID(BigInt(receiver.userId));
			await getUserRepository().redeemGiftCode(firstCode, receiverId);
			const firstTarget = new Date(Date.now());
			firstTarget.setMonth(firstTarget.getMonth() + 1);
			await getUserRepository().prepareGiftCodeRedemption(firstCode, receiverId, 'premium_until', firstTarget);

			await createBuilder(harness, receiver.token).post(`/gifts/${secondCode}/redeem`).expect(204).execute();
			const secondGift = await getUserRepository().findGiftCode(secondCode);
			expect(secondGift?.redemptionPremiumTargetUntil).not.toBeNull();
			expect(secondGift!.redemptionPremiumTargetUntil!.getTime() - firstTarget.getTime()).toBeGreaterThanOrEqual(
				27 * 24 * 60 * 60 * 1000,
			);

			await createBuilder(harness, receiver.token).post(`/gifts/${firstCode}/redeem`).expect(204).execute();
			const firstGiftAfterRetry = await getUserRepository().findGiftCode(firstCode);
			const premiumAfterRetry = await createBuilder<{premium_until: string | null}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(firstGiftAfterRetry?.redemptionStatus).toBe('completed');
			expect(firstGiftAfterRetry?.redemptionPremiumTargetUntil?.getTime()).toBe(firstTarget.getTime());
			expect(premiumAfterRetry.premium_until).toBe(secondGift?.redemptionPremiumTargetUntil?.toISOString());
		});
		test('does not report success for a pending redemption without a saved entitlement target', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			await createBuilder(harness, gifter.token)
				.post('/test/gifts/INCOMPLETEGIFT')
				.body({
					duration_type: 'months',
					duration_quantity: 1,
					created_by_user_id: gifter.userId.toString(),
				})
				.execute();
			const receiverId = createUserID(BigInt(receiver.userId));
			await getUserRepository().redeemGiftCode('INCOMPLETEGIFT', receiverId);
			await getUserRepository().prepareGiftCodeRedemption('INCOMPLETEGIFT', receiverId, 'premium_until', null);

			await createBuilder(harness, receiver.token)
				.post('/gifts/INCOMPLETEGIFT/redeem')
				.expect(400, APIErrorCodes.STRIPE_GIFT_REDEMPTION_IN_PROGRESS)
				.execute();
			const receiverAfter = await createBuilder<{premium_type: number}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(receiverAfter.premium_type).toBe(UserPremiumTypes.NONE);
		});
		test('redeeming 12-month gift code grants full year', async () => {
			const gifter = await createTestAccount(harness);
			const receiver = await createTestAccount(harness);
			await createBuilder(harness, gifter.token)
				.post('/test/gifts/YEARGIFT789')
				.body({
					duration_type: 'years',
					duration_quantity: 1,
					created_by_user_id: gifter.userId.toString(),
				})
				.execute();
			await createBuilder(harness, receiver.token).post('/gifts/YEARGIFT789/redeem').expect(204).execute();
			const receiverAfter = await createBuilder<{
				premium_type: number;
				premium_until: string | null;
			}>(harness, receiver.token)
				.get('/users/@me')
				.execute();
			expect(receiverAfter.premium_type).toBe(UserPremiumTypes.SUBSCRIPTION);
			const premiumUntil = new Date(receiverAfter.premium_until!);
			const now = new Date();
			const daysDiff = (premiumUntil.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
			expect(daysDiff).toBeGreaterThanOrEqual(360);
			expect(daysDiff).toBeLessThanOrEqual(370);
		});
		test('gift codes can only be redeemed once', async () => {
			const gifter = await createTestAccount(harness);
			const receiver1 = await createTestAccount(harness);
			const receiver2 = await createTestAccount(harness);
			await createBuilder(harness, gifter.token)
				.post('/test/gifts/ONCECODE')
				.body({
					duration_type: 'months',
					duration_quantity: 1,
					created_by_user_id: gifter.userId.toString(),
				})
				.execute();
			await createBuilder(harness, receiver1.token).post('/gifts/ONCECODE/redeem').expect(204).execute();
			const receiverAfterFirstRedeem = await createBuilder<{
				premium_until: string | null;
			}>(harness, receiver1.token)
				.get('/users/@me')
				.execute();
			await createBuilder(harness, receiver1.token).post('/gifts/ONCECODE/redeem').expect(204).execute();
			const receiverAfterRepeatRedeem = await createBuilder<{
				premium_until: string | null;
			}>(harness, receiver1.token)
				.get('/users/@me')
				.execute();
			expect(receiverAfterRepeatRedeem.premium_until).toBe(receiverAfterFirstRedeem.premium_until);
			await createBuilder(harness, receiver2.token)
				.post('/gifts/ONCECODE/redeem')
				.expect(400, APIErrorCodes.GIFT_CODE_ALREADY_REDEEMED)
				.execute();
		});
	});
});
