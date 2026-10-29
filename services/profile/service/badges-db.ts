// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Sidra profile badges: storage shared by the sidecar (server.ts) and the admin CLI (badges-cli.ts).

import type {Database} from 'bun:sqlite';
import {SIDRA_BADGE_IDS} from '../../../packages/constants/src/SidraBadgeConstants';
import {catalogBadgeOrder} from './cosmetics-db';

/** Canonical order shared with the client and badge artwork catalog. */
export const BADGE_ORDER = SIDRA_BADGE_IDS;

export const BADGE_IDS: ReadonlySet<string> = new Set(BADGE_ORDER);
const RANK = new Map<string, number>(BADGE_ORDER.map((id, index) => [id, index]));

export function sortBadges(ids: Iterable<string>): Array<string> {
	return [...new Set(ids)].filter((id) => RANK.has(id)).sort((a, b) => RANK.get(a)! - RANK.get(b)!);
}

export function openBadgeDb(db: Database) {
	db.exec(
		'CREATE TABLE IF NOT EXISTS user_badges (user_id TEXT NOT NULL, badge_id TEXT NOT NULL, granted_at INTEGER NOT NULL, PRIMARY KEY (user_id, badge_id))',
	);
	// user id ↔ username, remembered whenever someone authenticates with the sidecar (lets the CLI take usernames).
	db.exec(
		'CREATE TABLE IF NOT EXISTS known_users (user_id TEXT PRIMARY KEY, username TEXT NOT NULL, updated_at INTEGER NOT NULL)',
	);
	const insert = db.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id, granted_at) VALUES (?1, ?2, ?3)');
	const remove = db.prepare('DELETE FROM user_badges WHERE user_id = ?1 AND badge_id = ?2');
	const remember = db.prepare(
		'INSERT INTO known_users (user_id, username, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET username = ?2, updated_at = ?3',
	);
	const byName = db.prepare('SELECT user_id FROM known_users WHERE lower(username) = lower(?1)');
	const activeIds = () => catalogBadgeOrder(db);
	const sortCatalogBadges = (ids: Iterable<string>) => {
		const order = activeIds();
		const rank = new Map(order.map((id, index) => [id, index]));
		return [...new Set(ids)].filter((id) => rank.has(id)).sort((a, b) => rank.get(a)! - rank.get(b)!);
	};

	return {
		/** userId → badge ids (display order); users without badges are left out. */
		lookup(userIds: ReadonlyArray<string>): Record<string, Array<string>> {
			if (userIds.length === 0) return {};
			const rows = db
				.query(`
					SELECT user_id, badge_id FROM user_badges WHERE user_id IN (${userIds.map(() => '?').join(',')})
					UNION
					SELECT a.user_id, c.id AS badge_id FROM cosmetic_user_assignments a
					JOIN cosmetic_catalog c ON c.internal_id = a.cosmetic_internal_id
					WHERE a.user_id IN (${userIds.map(() => '?').join(',')}) AND a.revoked_at IS NULL AND c.kind = 'badge'
				`)
				.all(...userIds, ...userIds) as Array<{user_id: string; badge_id: string}>;
			const grouped: Record<string, Array<string>> = {};
			for (const row of rows) (grouped[row.user_id] ??= []).push(row.badge_id);
			for (const id of Object.keys(grouped)) grouped[id] = sortCatalogBadges(grouped[id]);
			return grouped;
		},
		grant(userId: string, badgeId: string): void {
			const now = Date.now();
			insert.run(userId, badgeId, now);
			db.query(`INSERT INTO cosmetic_user_assignments (cosmetic_internal_id, user_id, assigned_at, source)
				SELECT c.internal_id, ?, ?, 'legacy' FROM cosmetic_catalog c WHERE c.kind = 'badge' AND c.id = ?
				AND NOT EXISTS (SELECT 1 FROM cosmetic_user_assignments a WHERE a.cosmetic_internal_id = c.internal_id AND a.user_id = ? AND a.revoked_at IS NULL)`)
				.run(userId, now, badgeId, userId);
		},
		revoke(userId: string, badgeId: string): void {
			remove.run(userId, badgeId);
			db.query(`UPDATE cosmetic_user_assignments SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL
				AND cosmetic_internal_id IN (SELECT internal_id FROM cosmetic_catalog WHERE kind = 'badge' AND id = ?)`).run(Date.now(), userId, badgeId);
		},
		/** Replace a user's whole badge set (keeps the original grant time of badges they already had). */
		set(userId: string, badgeIds: ReadonlyArray<string>): void {
			const wanted = new Set(badgeIds);
			db.transaction(() => {
				const current = (this.lookup([userId])[userId] ?? []) as Array<string>;
				for (const id of current) if (!wanted.has(id)) this.revoke(userId, id);
				for (const id of wanted) this.grant(userId, id);
			})();
		},
		rememberName(userId: string, username: string): void {
			remember.run(userId, username, Date.now());
		},
		resolveName(username: string): string | null {
			return (byName.get(username) as {user_id: string} | null)?.user_id ?? null;
		},
		all(): Array<{user_id: string; badge_id: string; granted_at: number}> {
			return db.query('SELECT user_id, badge_id, granted_at FROM user_badges ORDER BY user_id, granted_at').all() as Array<{
				user_id: string;
				badge_id: string;
				granted_at: number;
			}>;
		},
		validIds(): ReadonlySet<string> {
			return new Set(activeIds());
		},
		order(): Array<string> {
			return activeIds();
		},
	};
}
