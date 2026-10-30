// SPDX-License-Identifier: AGPL-3.0-or-later

import {Database} from 'bun:sqlite';
import {expect, test} from 'bun:test';
import {BUILT_IN_COSMETICS, catalogBadgeOrder, countCosmetics, createCosmetic, CosmeticCatalogCapacityError, ensureCosmeticsSchema, findCosmetic, listCosmetics, setCosmeticArchived} from './cosmetics-db';

test('cosmetics schema seeds all legacy definitions idempotently', () => {
	const db = new Database(':memory:');
	ensureCosmeticsSchema(db, 100);
	ensureCosmeticsSchema(db, 200);

	expect(listCosmetics(db, 'badge').map(({id}) => id)).toEqual([
		'staff', 'og', 'developer', 'moderator', 'partner', 'verified', 'subscriber', 'booster', 'early_supporter', 'bug_hunter',
	]);
	expect(listCosmetics(db, 'avatar_frame')).toHaveLength(5);
	expect(findCosmetic(db, 'avatar_frame', 'kitty_ears')?.renderer_config_json).toContain('paw-right');
	expect(listCosmetics(db, 'profile_effect')).toHaveLength(12);
	expect(db.query('SELECT count(*) AS count FROM cosmetic_catalog').get()).toEqual({count: 27});
	expect(findCosmetic(db, 'profile_effect', 'seraph')).toBeNull();
	expect(findCosmetic(db, 'avatar_frame', 'seraph')).toBeNull();
	expect(catalogBadgeOrder(db)).toHaveLength(10);
	db.close();
});

test('catalog bootstrap preserves existing assignment and selection records', () => {
	const db = new Database(':memory:');
	db.exec(`
		CREATE TABLE user_badges (user_id TEXT NOT NULL, badge_id TEXT NOT NULL, granted_at INTEGER NOT NULL, PRIMARY KEY (user_id, badge_id));
		CREATE TABLE profile_effects (user_id TEXT PRIMARY KEY, effect TEXT NOT NULL, updated_at INTEGER NOT NULL);
		CREATE TABLE profile_frames (user_id TEXT PRIMARY KEY, frame TEXT NOT NULL, updated_at INTEGER NOT NULL);
		INSERT INTO user_badges VALUES ('1', 'og', 123);
		INSERT INTO profile_effects VALUES ('1', 'spark_surge', 456);
		INSERT INTO profile_frames VALUES ('1', 'starlit_sparkles', 789);
	`);
	ensureCosmeticsSchema(db);

	expect(db.query('SELECT * FROM user_badges').all()).toEqual([{user_id: '1', badge_id: 'og', granted_at: 123}]);
	expect(db.query('SELECT * FROM profile_effects').all()).toEqual([{user_id: '1', effect: 'spark_surge', updated_at: 456}]);
	expect(db.query('SELECT * FROM profile_frames').all()).toEqual([{user_id: '1', frame: 'starlit_sparkles', updated_at: 789}]);
	expect(BUILT_IN_COSMETICS.filter(({kind}) => kind === 'badge')).toHaveLength(10);
	db.close();
});

test('catalog allows 100 custom badges without counting built-ins or limiting other cosmetics', () => {
	const db = new Database(':memory:');
	ensureCosmeticsSchema(db);
	for (let index = 0; index < 100; index++) {
		createCosmetic(db, {
			id: `capacity_${index}`,
			kind: 'badge',
			name: `Capacity ${index}`,
			renderer: 'badge_icon',
		});
	}

	expect(() =>
		createCosmetic(db, {
			id: 'capacity_overflow',
			kind: 'badge',
			name: 'Capacity overflow',
			renderer: 'badge_icon',
		}),
	).toThrow(CosmeticCatalogCapacityError);
	expect(
		createCosmetic(db, {
			id: 'frame_after_badge_limit',
			kind: 'avatar_frame',
			name: 'Frame after badge limit',
			renderer: 'image_layers',
		}).kind,
	).toBe('avatar_frame');
	expect(countCosmetics(db, 'badge')).toBe(110);
	db.close();
});

test('public cosmetic pagination counts enabled items after filtering', () => {
	const db = new Database(':memory:');
	ensureCosmeticsSchema(db);
	for (let index = 0; index < 99; index++) {
		createCosmetic(db, {
			id: `page_${index}`,
			kind: 'badge',
			name: `Page ${index}`,
			renderer: 'badge_icon',
			sortOrder: index,
		});
	}
	createCosmetic(db, {
		id: 'disabled_first',
		kind: 'badge',
		name: 'Disabled first',
		enabled: false,
		renderer: 'badge_icon',
		sortOrder: -1,
	});

	const firstPage = listCosmetics(db, 'badge', {enabledOnly: true, limit: 100, offset: 0});
	const secondPage = listCosmetics(db, 'badge', {enabledOnly: true, limit: 100, offset: 100});
	expect(countCosmetics(db, 'badge', {enabledOnly: true})).toBe(109);
	expect(firstPage).toHaveLength(100);
	expect(secondPage).toHaveLength(9);
	expect([...firstPage, ...secondPage].some(({id}) => id === 'disabled_first')).toBe(false);
	expect(new Set([...firstPage, ...secondPage].map(({id}) => id)).size).toBe(109);
	db.close();
});

test('admin cosmetic totals use the same search and archive filters as the page', () => {
	const db = new Database(':memory:');
	ensureCosmeticsSchema(db);
	createCosmetic(db, {id: 'needle_active', kind: 'badge', name: 'Needle active', renderer: 'badge_icon'});
	createCosmetic(db, {id: 'needle_archived', kind: 'badge', name: 'Needle archived', renderer: 'badge_icon'});
	setCosmeticArchived(db, 'badge', 'needle_archived', true);
	expect(countCosmetics(db, 'badge', {search: 'needle'})).toBe(1);
	expect(countCosmetics(db, 'badge', {search: 'needle', includeArchived: true})).toBe(2);
	db.close();
});
