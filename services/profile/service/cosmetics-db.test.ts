// SPDX-License-Identifier: AGPL-3.0-or-later

import {Database} from 'bun:sqlite';
import {expect, test} from 'bun:test';
import {BUILT_IN_COSMETICS, catalogBadgeOrder, ensureCosmeticsSchema, findCosmetic, listCosmetics} from './cosmetics-db';

test('cosmetics schema seeds all legacy definitions idempotently', () => {
	const db = new Database(':memory:');
	ensureCosmeticsSchema(db, 100);
	ensureCosmeticsSchema(db, 200);

	expect(listCosmetics(db, 'badge').map(({id}) => id)).toEqual([
		'staff', 'og', 'developer', 'moderator', 'partner', 'verified', 'subscriber', 'booster', 'early_supporter', 'bug_hunter',
	]);
	expect(listCosmetics(db, 'avatar_frame')).toHaveLength(10);
	expect(listCosmetics(db, 'profile_effect')).toHaveLength(17);
	expect(db.query('SELECT count(*) AS count FROM cosmetic_catalog').get()).toEqual({count: 37});
	expect(findCosmetic(db, 'profile_effect', 'seraph')?.enabled).toBe(0);
	expect(findCosmetic(db, 'avatar_frame', 'seraph')?.premium_required).toBe(1);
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
