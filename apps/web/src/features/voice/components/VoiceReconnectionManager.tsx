// SPDX-License-Identifier: AGPL-3.0-or-later

import Initialization from '@app/features/app/state/Initialization';
import Authentication from '@app/features/auth/state/Authentication';
import Channels from '@app/features/channel/state/Channels';
import GatewaySessions from '@app/features/gateway/transport/GatewaySessionPool';
import {Logger} from '@app/features/platform/utils/AppLogger';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import {AudioPlaybackPermissionModal} from '@app/features/voice/components/modals/AudioPlaybackPermissionModal';
import MediaEngine, {useMediaEngineVersion} from '@app/features/voice/engine/MediaEngineFacade';
import CallState from '@app/features/voice/state/CallState';
import VoiceSessionRestore from '@app/features/voice/state/VoiceSessionRestore';
import {
	getVoiceSessionRestoreSnapshotKey,
	isRestorableVoiceChannelType,
} from '@app/features/voice/utils/VoiceSessionRestoreUtils';
import {useAudioPlayback} from '@livekit/components-react';
import {ChannelTypes} from '@sidra/constants/src/ChannelConstants';
import type {Room} from 'livekit-client';
import {observer} from 'mobx-react-lite';
import {useEffect, useRef} from 'react';

const logger = new Logger('VoiceReconnectionManager');
const VOICE_SESSION_AUTO_RESTORE_TIMEOUT_MS = 20_000;
const VOICE_SESSION_AUTO_RESTORE_MAX_WAIT_MS = 60_000;
const AUDIO_PLAYBACK_UNLOCK_SESSION_KEY = 'sidra:voice:audio-playback-unlocked';
let audioPlaybackUnlockedInMemory = false;

function hasAudioPlaybackBeenUnlocked(): boolean {
	if (audioPlaybackUnlockedInMemory) return true;
	try {
		return window.sessionStorage.getItem(AUDIO_PLAYBACK_UNLOCK_SESSION_KEY) === 'true';
	} catch {
		return false;
	}
}

function rememberAudioPlaybackUnlock(): void {
	audioPlaybackUnlockedInMemory = true;
	try {
		window.sessionStorage.setItem(AUDIO_PLAYBACK_UNLOCK_SESSION_KEY, 'true');
	} catch {
		// Audio remains unlocked for this app session even when browser storage is unavailable.
	}
}

function clearAudioPlaybackUnlock(): void {
	audioPlaybackUnlockedInMemory = false;
	try {
		window.sessionStorage.removeItem(AUDIO_PLAYBACK_UNLOCK_SESSION_KEY);
	} catch {
		// Ignore storage failures; the playback attempt still determines whether audio is available.
	}
}

const StartupVoiceSessionRestoreHandler = observer(() => {
	useMediaEngineVersion();
	const socket = GatewaySessions.foregroundConnection.socket;
	const currentUserId = Authentication.currentUserId;
	const snapshot = VoiceSessionRestore.isHydrated ? VoiceSessionRestore.getSnapshotForUser(currentUserId) : null;
	const snapshotKey = getVoiceSessionRestoreSnapshotKey(snapshot);
	const channel = snapshot ? Channels.getChannel(snapshot.channelId) : null;
	const isDirectCall = channel?.type === ChannelTypes.DM || channel?.type === ChannelTypes.GROUP_DM;
	const isEligibleChannel = Boolean(
		channel &&
			isRestorableVoiceChannelType(channel.type) &&
			(isDirectCall ? CallState.hasActiveCall(channel.id) : Boolean(snapshot?.guildId ?? channel.guildId)),
	);
	const canRestore = Boolean(
		socket &&
			Initialization.canNavigateToProtectedRoutes &&
			currentUserId &&
			snapshot &&
			snapshotKey &&
			channel &&
			isEligibleChannel &&
			!MediaEngine.connected &&
			!MediaEngine.connecting &&
			!MediaEngine.getShouldReconnect(),
	);
	const attemptedSnapshotKey = useRef<string | null>(null);
	useEffect(() => {
		if (!canRestore || !snapshot || !snapshotKey || attemptedSnapshotKey.current === snapshotKey) return;
		attemptedSnapshotKey.current = snapshotKey;
		const timerId = window.setTimeout(() => {
			const latestSnapshot = VoiceSessionRestore.getSnapshotForUser(Authentication.currentUserId);
			if (
				!latestSnapshot ||
				getVoiceSessionRestoreSnapshotKey(latestSnapshot) !== snapshotKey ||
				MediaEngine.connected ||
				MediaEngine.connecting ||
				MediaEngine.getShouldReconnect() ||
				!Initialization.canNavigateToProtectedRoutes
			) {
				return;
			}
			if (
				(isDirectCall && (!channel || !CallState.hasActiveCall(channel.id))) ||
				!channel ||
				!isRestorableVoiceChannelType(channel.type)
			) {
				VoiceSessionRestore.clearSnapshot();
				return;
			}
			const restoreSnapshot = {
				...latestSnapshot,
				guildId: latestSnapshot.guildId ?? channel.guildId ?? null,
			};
			VoiceSessionRestore.beginAutoRestore(snapshotKey);
			logger.info('Restoring voice session after app restart', {
				guildId: restoreSnapshot.guildId,
				channelId: restoreSnapshot.channelId,
			});
			void MediaEngine.restoreVoiceSession(restoreSnapshot).catch((error) => {
				logger.error('Failed to restore voice session after app restart', error);
			});
		}, 500);
		return () => window.clearTimeout(timerId);
	}, [canRestore, channel, isDirectCall, snapshot, snapshotKey]);
	return null;
});
const AutoRestoreStatusHandler = observer(() => {
	useMediaEngineVersion();
	const pendingSnapshotKey = VoiceSessionRestore.autoRestorePendingSnapshotKey;
	const startedAt = VoiceSessionRestore.autoRestoreStartedAt;
	const snapshot = VoiceSessionRestore.getSnapshotForUser(Authentication.currentUserId);
	const connectedToSnapshot = Boolean(
		pendingSnapshotKey &&
			snapshot &&
			MediaEngine.connected &&
			MediaEngine.guildId === (snapshot.guildId ?? null) &&
			MediaEngine.channelId === snapshot.channelId,
	);
	useEffect(() => {
		if (!pendingSnapshotKey || startedAt === null) return;
		if (connectedToSnapshot) {
			VoiceSessionRestore.completeAutoRestore(pendingSnapshotKey);
			return;
		}
		let timeoutId: number;
		const checkRestoreStatus = () => {
			const latestSnapshot = VoiceSessionRestore.getSnapshotForUser(Authentication.currentUserId);
			const restored = Boolean(
				latestSnapshot &&
					MediaEngine.connected &&
					MediaEngine.guildId === (latestSnapshot.guildId ?? null) &&
					MediaEngine.channelId === latestSnapshot.channelId,
			);
			if (restored) {
				VoiceSessionRestore.completeAutoRestore(pendingSnapshotKey);
			} else if (
				(MediaEngine.connecting || MediaEngine.reconnecting) &&
				Date.now() - startedAt < VOICE_SESSION_AUTO_RESTORE_MAX_WAIT_MS
			) {
				timeoutId = window.setTimeout(checkRestoreStatus, 5_000);
			} else {
				VoiceSessionRestore.failAutoRestore(pendingSnapshotKey);
				logger.warn('Automatic voice session restore timed out', {snapshotKey: pendingSnapshotKey});
			}
		};
		timeoutId = window.setTimeout(
			checkRestoreStatus,
			Math.max(0, startedAt + VOICE_SESSION_AUTO_RESTORE_TIMEOUT_MS - Date.now()),
		);
		return () => window.clearTimeout(timeoutId);
	}, [connectedToSnapshot, pendingSnapshotKey, startedAt]);
	return null;
});
const AutoReconnectHandler = observer(() => {
	useMediaEngineVersion();
	const socket = GatewaySessions.foregroundConnection.socket;
	const hasAttemptedReconnection = useRef(false);
	const lastChannel = MediaEngine.getLastConnectedChannel();
	const shouldReconnect = MediaEngine.getShouldReconnect();
	const lastChannelGuildId = lastChannel?.guildId ?? null;
	const lastChannelId = lastChannel?.channelId ?? null;
	useEffect(() => {
		if (!socket || hasAttemptedReconnection.current) {
			return;
		}
		if (!lastChannelGuildId || !lastChannelId || !shouldReconnect) {
			return;
		}
		const lastChannel = {guildId: lastChannelGuildId, channelId: lastChannelId};
		logger.info('Attempting to reconnect to last voice channel', lastChannel);
		hasAttemptedReconnection.current = true;
		const timerId = setTimeout(() => {
			const stillShouldReconnect = MediaEngine.getShouldReconnect();
			if (stillShouldReconnect) {
				MediaEngine.connectToVoiceChannel(lastChannel.guildId, lastChannel.channelId);
				MediaEngine.markReconnectionAttempted();
			} else {
				logger.info('Reconnection was cancelled, skipping');
			}
		}, 1500);
		return () => clearTimeout(timerId);
	}, [lastChannelGuildId, lastChannelId, shouldReconnect, socket]);
	return null;
});
const AudioPlaybackHandler = observer(({room}: {room: Room}) => {
	useMediaEngineVersion();
	const {canPlayAudio, startAudio} = useAudioPlayback(room);
	const hasShownAudioModal = useRef(false);
	const hasAttemptedAutomaticStart = useRef(false);
	const startAudioRef = useRef(startAudio);
	startAudioRef.current = startAudio;
	useEffect(() => {
		if (canPlayAudio) {
			rememberAudioPlaybackUnlock();
			return;
		}
		if (!MediaEngine.connected || hasShownAudioModal.current) return;
		const showAudioPermissionModal = () => {
			hasShownAudioModal.current = true;
			logger.info('Audio playback not allowed, showing permission modal');
			ModalCommands.pushWithKey(
				modal(() => (
					<AudioPlaybackPermissionModal
						onStartAudio={async () => {
							try {
								await startAudioRef.current();
								rememberAudioPlaybackUnlock();
								logger.info('Audio playback enabled');
							} catch (error) {
								clearAudioPlaybackUnlock();
								logger.error('Failed to enable audio playback', error);
							}
						}}
						data-flx="voice.voice-reconnection-manager.audio-playback-handler.audio-playback-permission-modal"
					/>
				)),
				'audio-playback-permission',
			);
		};

		if (!hasAudioPlaybackBeenUnlocked()) {
			showAudioPermissionModal();
			return;
		}
		if (hasAttemptedAutomaticStart.current) return;
		hasAttemptedAutomaticStart.current = true;
		let active = true;
		void startAudioRef
			.current()
			.then(() => {
				rememberAudioPlaybackUnlock();
				logger.info('Restored voice audio playback after reconnection');
			})
			.catch((error) => {
				clearAudioPlaybackUnlock();
				logger.info('Automatic voice audio playback was blocked; requesting user interaction', {error});
				if (active) showAudioPermissionModal();
			});
		return () => {
			active = false;
		};
	}, [canPlayAudio]);
	return null;
});
export const VoiceReconnectionManager = observer(() => {
	useMediaEngineVersion();
	const room = MediaEngine.room;
	return (
		<>
			<StartupVoiceSessionRestoreHandler data-flx="voice.voice-reconnection-manager.startup-session-restore-handler" />
			<AutoRestoreStatusHandler data-flx="voice.voice-reconnection-manager.auto-restore-status-handler" />
			<AutoReconnectHandler data-flx="voice.voice-reconnection-manager.auto-reconnect-handler" />
			{room && <AudioPlaybackHandler room={room} data-flx="voice.voice-reconnection-manager.audio-playback-handler" />}
		</>
	);
});
