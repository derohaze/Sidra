// SPDX-License-Identifier: AGPL-3.0-or-later

import type {
	AccountEngineAccountActivity,
	AccountEngineMention,
	AccountEngineNotification,
	AccountEngineSnapshotCapture,
	AccountEngineUser,
} from '@sidra/desktop_ipc/src/AccountEngineContract';
import type {SnapshotStorage} from '@app/features/gateway/snapshot/InMemorySnapshotStore';

export interface AccountEngineRowStore extends SnapshotStorage {
	replaceAccount(accountKey: string, capture: AccountEngineSnapshotCapture): void;
}

export interface AccountEngineCoreCounts {
	readonly mentionCount: number;
	readonly unreadChannelCount: number;
	readonly lastMessageAt: number | null;
	readonly degraded: boolean;
}

export interface AccountEngineCoreOptions {
	readonly accountKey: string;
	readonly userId: string;
	readonly store: AccountEngineRowStore;
	onSelfUser(user: AccountEngineUser): void;
	onChannelRead(channelId: string): void;
	onTokenRotated(token: string): void;
	onNotification(notification: AccountEngineNotification): void;
	onMention(mention: AccountEngineMention): void;
	onCountsChanged(counts: AccountEngineCoreCounts): void;
	onInvalid(error: Error): void;
}

export interface AccountEngineCore {
	seedFromStore(mentionCounts: Readonly<Record<string, number>> | null): boolean;
	applyReady(data: unknown): {readonly sessionId: string | null};
	applyDispatch(type: string, data: unknown): void;
	replaceFromCapture(
		capture: AccountEngineSnapshotCapture,
		mentionCounts: Readonly<Record<string, number>> | null,
	): void;
	mentionCounts(): Record<string, number>;
	refreshUnread(): void;
	setUnreadBadgeCustomization(enabled: boolean): void;
	activity(channelLimit: number): Omit<AccountEngineAccountActivity, 'mentions' | 'accountKey'>;
	dispose(): void;
}

export type CreateAccountEngineCore = (options: AccountEngineCoreOptions) => AccountEngineCore;
