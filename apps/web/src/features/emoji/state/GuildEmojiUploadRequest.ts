// SPDX-License-Identifier: AGPL-3.0-or-later

import {makeAutoObservable} from 'mobx';

interface PendingGuildEmojiUpload {
	guildId: string;
	files: ReadonlyArray<File>;
}

class GuildEmojiUploadRequest {
	pendingUpload: PendingGuildEmojiUpload | null = null;

	constructor() {
		makeAutoObservable(this, {}, {autoBind: true});
	}

	requestUpload(guildId: string, files: ReadonlyArray<File>): void {
		this.pendingUpload = {guildId, files};
	}

	takePendingUpload(guildId: string): ReadonlyArray<File> | null {
		if (this.pendingUpload?.guildId !== guildId) return null;
		const files = this.pendingUpload.files;
		this.pendingUpload = null;
		return files;
	}

	clearPendingUpload(guildId: string): void {
		if (this.pendingUpload?.guildId === guildId) {
			this.pendingUpload = null;
		}
	}
}

export default new GuildEmojiUploadRequest();
