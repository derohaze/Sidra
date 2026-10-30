// SPDX-License-Identifier: AGPL-3.0-or-later

import {createRequire} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const {planSync, shouldQueuePath} = require('./wsl-sync.cjs');

test('copies changed source when target still matches last sync', () => {
	assert.deepEqual(planSync('source-v2', 'source-v1', 'source-v1'), {action: 'copy', nextHash: 'source-v2'});
});

test('does not copy when a source change was reverted before startup reconciliation', () => {
	assert.deepEqual(planSync('source-v1', 'source-v1', 'source-v1'), {action: 'keep', nextHash: 'source-v1'});
});

test('removes a previously synced untracked file after it is deleted in the source', () => {
	assert.deepEqual(planSync(null, 'untracked-v1', 'untracked-v1'), {action: 'delete', nextHash: undefined});
});

test('removes a tracked file deleted from the source after it was synced', () => {
	assert.deepEqual(planSync(null, 'tracked-v1', 'tracked-v1'), {action: 'delete', nextHash: undefined});
});

test('reports concurrent source and target edits without overwriting either', () => {
	assert.deepEqual(planSync('source-v2', 'target-v2', 'source-v1'), {action: 'conflict', nextHash: undefined});
});

test('new source files copy only into an unused target path', () => {
	assert.deepEqual(planSync('new-file', null, undefined), {action: 'copy', nextHash: 'new-file'});
	assert.deepEqual(planSync('source-file', 'untracked-target-file', undefined), {action: 'conflict', nextHash: undefined});
});

test('watcher ignores directories but still queues deleted file paths', () => {
	assert.equal(shouldQueuePath('apps/web/src/features', true), false);
	assert.equal(shouldQueuePath('apps/web/src/features/Invite.tsx', false), true);
	assert.equal(shouldQueuePath('apps/web/src/features/Deleted.tsx', false), true);
});
