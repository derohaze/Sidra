// SPDX-License-Identifier: AGPL-3.0-or-later

import {createChannelID, createGuildID} from '@app/api/BrandedTypes';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import type {ILiveKitService} from '@app/api/infrastructure/ILiveKitService';
import type {IVoiceRoomStore} from '@app/api/infrastructure/IVoiceRoomStore';
import {SERVER_MUTE_ATTRIBUTE} from '@app/api/infrastructure/LiveKitService';
import {LiveKitWebhookService} from '@app/api/infrastructure/LiveKitWebhookService';
import type {VoiceRepository} from '@app/api/voice/VoiceRepository';
import {VoiceTopology} from '@app/api/voice/VoiceTopology';
import {TrackSource, type WebhookEvent} from 'livekit-server-sdk';
import {describe, expect, it, vi} from 'vitest';

const GUILD_ID = createGuildID(1n);
const CHANNEL_ID = createChannelID(2n);

function roomFinished(name: string): WebhookEvent {
	return {
		event: 'room_finished',
		room: {name, sid: 'RM_test', emptyTimeout: 300, creationTime: 0n},
	} as unknown as WebhookEvent;
}

function harness(pinnedServerId: string | null) {
	const deleteRoomServer = vi.fn(async () => {});
	const voiceRoomStore = {
		getPinnedRoomServer: vi.fn(async () => (pinnedServerId ? {regionId: 'eu', serverId: pinnedServerId} : null)),
		deleteRoomServer,
	} as unknown as IVoiceRoomStore;
	const gatewayService = {} as unknown as IGatewayService;
	const liveKitService = {} as unknown as ILiveKitService;
	const service = new LiveKitWebhookService(
		voiceRoomStore,
		gatewayService,
		liveKitService,
		new VoiceTopology({} as unknown as VoiceRepository, null),
		async () => false,
	);
	return {service, deleteRoomServer};
}

describe('LiveKitWebhookService room_finished', () => {
	it('clears the guild pin without disconnecting anybody', async () => {
		const {service, deleteRoomServer} = harness('eu-1');

		await service.handleRoomFinished(roomFinished(`guild_${GUILD_ID}_channel_${CHANNEL_ID}`), 'unknown-key');

		expect(deleteRoomServer).toHaveBeenCalledTimes(1);
	});

	it('clears the pin even when no server is pinned, and still disconnects nobody', async () => {
		const {service, deleteRoomServer} = harness(null);

		await service.handleRoomFinished(roomFinished(`guild_${GUILD_ID}_channel_${CHANNEL_ID}`), 'unknown-key');

		expect(deleteRoomServer).toHaveBeenCalledTimes(1);
	});

	it('ignores a room name it cannot parse', async () => {
		const {service, deleteRoomServer} = harness('eu-1');

		await service.handleRoomFinished(roomFinished('not_a_voice_room'), 'unknown-key');

		expect(deleteRoomServer).not.toHaveBeenCalled();
	});
});

function trackPublished(
	source: TrackSource,
	attributes: Record<string, string>,
	geometry: {width?: number; height?: number} = {},
): WebhookEvent {
	return {
		event: 'track_published',
		room: {name: `guild_${GUILD_ID}_channel_${CHANNEL_ID}`},
		participant: {
			identity: 'user_3_conn-1',
			attributes,
			metadata: JSON.stringify({
				user_id: '3',
				channel_id: CHANNEL_ID.toString(),
				guild_id: GUILD_ID.toString(),
				connection_id: 'conn-1',
				region_id: 'eu',
				server_id: 'eu-1',
				token_nonce: 'nonce',
				issued_at: '0',
			}),
		},
		track: {sid: 'TR_new', source, ...geometry},
	} as unknown as WebhookEvent;
}

function trackHarness(isPremium: () => Promise<boolean> = async () => false) {
	const mutePublishedTrack = vi.fn(async () => {});
	const service = new LiveKitWebhookService(
		{} as unknown as IVoiceRoomStore,
		{} as unknown as IGatewayService,
		{mutePublishedTrack} as unknown as ILiveKitService,
		new VoiceTopology({} as unknown as VoiceRepository, null),
		isPremium,
	);
	return {service, mutePublishedTrack};
}

describe('LiveKitWebhookService track_published', () => {
	it('mutes a microphone published by a participant the guild has muted', async () => {
		const {service, mutePublishedTrack} = trackHarness();

		await service.processEvent({
			event: trackPublished(TrackSource.MICROPHONE, {[SERVER_MUTE_ATTRIBUTE]: 'true'}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).toHaveBeenCalledWith({
			guildId: GUILD_ID,
			channelId: CHANNEL_ID,
			userId: 3n,
			connectionId: 'conn-1',
			regionId: 'eu',
			serverId: 'eu-1',
			trackSid: 'TR_new',
		});
	});

	it('leaves a microphone alone when the participant is not muted by the guild', async () => {
		const {service, mutePublishedTrack} = trackHarness();

		await service.processEvent({event: trackPublished(TrackSource.MICROPHONE, {}), apiKey: 'key'});

		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});

	it('leaves non-video track sources alone', async () => {
		const {service, mutePublishedTrack} = trackHarness();

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE_AUDIO, {[SERVER_MUTE_ATTRIBUTE]: 'true'}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});
});

describe('LiveKitWebhookService free video ceiling', () => {
	const ceiling = {width: 1280, height: 720};

	it('mutes an over-ceiling screen share published by a free account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => false);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}, {width: 1920, height: 1080}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).toHaveBeenCalledWith({
			guildId: GUILD_ID,
			channelId: CHANNEL_ID,
			userId: 3n,
			connectionId: 'conn-1',
			regionId: 'eu',
			serverId: 'eu-1',
			trackSid: 'TR_new',
		});
	});

	it('leaves a screen share at the ceiling alone for a free account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => false);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}, ceiling),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});

	it.each([
		{width: 1024, height: 768},
		{width: 768, height: 1024},
	])(
		'leaves an aspect-ratio-fitted screen share within the pixel budget alone ($width x $height)',
		async (dimensions) => {
			const {service, mutePublishedTrack} = trackHarness(async () => false);

			await service.processEvent({
				event: trackPublished(TrackSource.SCREEN_SHARE, {}, dimensions),
				apiKey: 'key',
			});

			expect(mutePublishedTrack).not.toHaveBeenCalled();
		},
	);

	it('mutes a screen share that exceeds the free pixel budget', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => false);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}, {width: 1080, height: 1080}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).toHaveBeenCalledTimes(1);
	});

	it('leaves an over-ceiling screen share alone for a premium account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => true);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}, {width: 2560, height: 1440}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});

	it('mutes an over-ceiling camera track for a free account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => false);

		await service.processEvent({
			event: trackPublished(TrackSource.CAMERA, {}, {width: 1920, height: 1080}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).toHaveBeenCalledTimes(1);
	});

	it('leaves an at-ceiling camera track alone for a free account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => false);

		await service.processEvent({
			event: trackPublished(TrackSource.CAMERA, {}, ceiling),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});

	it('mutes a screen share with unknown geometry for a free account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => false);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).toHaveBeenCalledTimes(1);
	});

	it('leaves unknown geometry alone for a premium account', async () => {
		const {service, mutePublishedTrack} = trackHarness(async () => true);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}),
			apiKey: 'key',
		});

		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});

	it('fails closed and mutes when premium state cannot be resolved', async () => {
		const isPremium = vi.fn(async () => {
			throw new Error('database unavailable');
		});
		const {service, mutePublishedTrack} = trackHarness(isPremium);

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}, {width: 1920, height: 1080}),
			apiKey: 'key',
		});

		expect(isPremium).toHaveBeenCalledTimes(2);
		expect(mutePublishedTrack).toHaveBeenCalledTimes(1);
	});

	it('recovers when a retried premium lookup succeeds', async () => {
		let attempts = 0;
		const {service, mutePublishedTrack} = trackHarness(async () => {
			attempts += 1;
			if (attempts === 1) {
				throw new Error('transient read failure');
			}
			return true;
		});

		await service.processEvent({
			event: trackPublished(TrackSource.SCREEN_SHARE, {}, {width: 2560, height: 1440}),
			apiKey: 'key',
		});

		expect(attempts).toBe(2);
		expect(mutePublishedTrack).not.toHaveBeenCalled();
	});
});
