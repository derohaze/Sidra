// SPDX-License-Identifier: AGPL-3.0-or-later

function planSync(sourceHash, targetHash, previousHash) {
	if (sourceHash === targetHash) {
		return {action: 'keep', nextHash: sourceHash};
	}
	if (previousHash === undefined) {
		if (sourceHash !== null && targetHash === null) return {action: 'copy', nextHash: sourceHash};
		if (sourceHash === null && targetHash === null) return {action: 'keep', nextHash: undefined};
		return {action: 'conflict', nextHash: undefined};
	}
	if (sourceHash === null) {
		return targetHash === previousHash
			? {action: 'delete', nextHash: undefined}
			: {action: 'conflict', nextHash: undefined};
	}
	if (targetHash === null || targetHash === previousHash) return {action: 'copy', nextHash: sourceHash};
	return {action: 'conflict', nextHash: undefined};
}

function shouldQueuePath(relativePath, isDirectory) {
	return relativePath.length > 0 && !isDirectory;
}

module.exports = {planSync, shouldQueuePath};
