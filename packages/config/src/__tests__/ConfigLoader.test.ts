// SPDX-License-Identifier: AGPL-3.0-or-later

import {generateKeyPairSync} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {loadConfig, resetConfig} from '@sidra/config/src/ConfigLoader';
import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

const MINIMAL_ENV: Record<string, string> = {
	SIDRA_ENV: 'test',
	SIDRA_BASE_DOMAIN: 'localhost',
	SIDRA_PUBLIC_SCHEME: 'http',
	SIDRA_PUBLIC_PORT: '8088',
	SIDRA_CASSANDRA_HOSTS: '127.0.0.1',
	SIDRA_CASSANDRA_PORT: '9042',
	SIDRA_CASSANDRA_KEYSPACE: 'sidra_test',
	SIDRA_CASSANDRA_LOCAL_DC: 'datacenter1',
	SIDRA_CASSANDRA_USERNAME: 'test-user',
	SIDRA_CASSANDRA_PASSWORD: 'test-password',
	SIDRA_S3_ENDPOINT: 'http://127.0.0.1:3900',
	SIDRA_S3_ACCESS_KEY_ID: 'test-key',
	SIDRA_S3_SECRET_ACCESS_KEY: 'test-secret',
	SIDRA_MEDIA_PROXY_SECRET_KEY: 'test-media-secret',
	SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64: 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=',
	SIDRA_ADMIN_SECRET_KEY_BASE: 'test-admin-secret',
	SIDRA_ADMIN_OAUTH_CLIENT_SECRET: 'test-admin-oauth-secret',
	SIDRA_GATEWAY_RPC_AUTH_TOKEN: 'test-gateway-token',
	SIDRA_SUDO_MODE_SECRET: 'test-sudo-secret',
	SIDRA_CONNECTION_INITIATION_SECRET: 'test-connection-secret',
	SIDRA_PROFILE_PSEUDONYM_SECRET: 'test-profile-pseudonym-secret',
	SIDRA_VAPID_PUBLIC_KEY: 'BB76bTFIuoqmxJtTfZX0yGTn1f_qu9H03B_nkj8OyExJFkN7Y-HBZZzShnHZoEhXKc5ZRy3jFu7OkBbnaQG-4aw',
	SIDRA_VAPID_PRIVATE_KEY: 'Xgi-3P8J-I3Q6U1HlCcXMuc_tKLGAM9nIfznX3Hz68o',
};

function generateVapidPair(): {publicKey: string; privateKey: string} {
	const {privateKey} = generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
	const jwk = privateKey.export({format: 'jwk'});
	const x = Buffer.from(jwk.x ?? '', 'base64url');
	const y = Buffer.from(jwk.y ?? '', 'base64url');
	const d = Buffer.from(jwk.d ?? '', 'base64url');
	return {
		publicKey: Buffer.concat([Buffer.from([0x04]), x, y]).toString('base64url'),
		privateKey: d.toString('base64url'),
	};
}

function stubMinimalEnv(overrides: Record<string, string> = {}): void {
	for (const [key, value] of Object.entries({...MINIMAL_ENV, ...overrides})) {
		vi.stubEnv(key, value);
	}
}

function clearSidraEnv(): void {
	for (const key of Object.keys(process.env)) {
		if (key.startsWith('SIDRA_')) {
			vi.stubEnv(key, undefined);
		}
	}
}

describe('ConfigLoader', () => {
	beforeEach(() => {
		resetConfig();
		clearSidraEnv();
	});

	test('self-hosting VAPID documentation matches the required startup configuration', async () => {
		const example = await readFile(new URL('../../../../deploy/self-hosting/.env.example', import.meta.url), 'utf8');
		expect(example).toContain('Both VAPID keys are required to start the system');
		expect(example).toContain('npx web-push generate-vapid-keys');
		expect(example).not.toMatch(/both or neither|both or none/iu);
	});

	afterEach(() => {
		resetConfig();
		vi.unstubAllEnvs();
	});

	test('loadConfig builds and caches config from SIDRA environment variables', async () => {
		stubMinimalEnv();
		const config = await loadConfig();
		expect(config.env).toBe('test');
		expect(config.domain.base_domain).toBe('localhost');
		expect(config.database.backend).toBe('postgres');
		expect(config.database.postgres.database).toBe('sidra');
		expect(config.database.cassandra.hosts).toEqual(['127.0.0.1']);

		vi.stubEnv('SIDRA_BASE_DOMAIN', 'changed.example');
		expect((await loadConfig()).domain.base_domain).toBe('localhost');
	});

	test('a self-hosted instance without SIDRA_ENV runs in production', async () => {
		stubMinimalEnv({
			SIDRA_SELF_HOSTED: 'true',
			SIDRA_PROFILE_PSEUDONYM_SECRET: 'self-hosted-secret',
			SIDRA_POSTGRES_HOST: 'postgres',
			SIDRA_POSTGRES_DATABASE: 'sidra',
			SIDRA_POSTGRES_PASSWORD: 'self-hosted-password',
		});
		vi.stubEnv('SIDRA_ENV', undefined);
		expect((await loadConfig()).env).toBe('production');
	});

	test('a self-hosted instance keeps an explicit SIDRA_ENV', async () => {
		stubMinimalEnv({SIDRA_SELF_HOSTED: 'true', SIDRA_ENV: 'development'});
		expect((await loadConfig()).env).toBe('development');
	});

	test('an instance that is not self-hosted still defaults to development', async () => {
		stubMinimalEnv();
		vi.stubEnv('SIDRA_ENV', undefined);
		expect((await loadConfig()).env).toBe('development');
	});

	test('endpoint overrides take precedence over derived endpoints', async () => {
		stubMinimalEnv({
			SIDRA_API_ENDPOINT: 'https://custom-api.example.com',
			SIDRA_API_CLIENT_ENDPOINT: 'https://custom-api-client.example.com',
			SIDRA_GATEWAY_ENDPOINT: 'wss://custom-gw.example.com',
		});

		const config = await loadConfig();

		expect(config.endpoints.api).toBe('https://custom-api.example.com');
		expect(config.endpoints.api_client).toBe('https://custom-api-client.example.com');
		expect(config.endpoints.gateway).toBe('wss://custom-gw.example.com');
		expect(config.endpoints.app).toBe('http://localhost:8088');
	});

	test('inserts the public port into portless endpoints on a non-standard port', async () => {
		stubMinimalEnv({
			SIDRA_MARKETING_ENDPOINT: 'http://localhost',
			SIDRA_MEDIA_ENDPOINT: 'http://localhost/media',
			SIDRA_MEDIA_PROXY_UPLOAD_RELAY_ENDPOINT: 'http://localhost/media',
			SIDRA_PASSKEY_ADDITIONAL_ALLOWED_ORIGINS: 'http://localhost',
		});

		const config = await loadConfig();

		expect(config.endpoints.marketing).toBe('http://localhost:8088');
		expect(config.endpoints.media).toBe('http://localhost:8088/media');
		expect(config.services.media_proxy.upload_relay.endpoint).toBe('http://localhost:8088/media');
		expect(config.auth.passkeys.additional_allowed_origins).toEqual(['http://localhost:8088']);
	});

	test('leaves a default https install untouched', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '443',
			SIDRA_MARKETING_ENDPOINT: 'https://chat.example',
			SIDRA_MEDIA_ENDPOINT: 'https://chat.example/media',
			SIDRA_MEDIA_PROXY_UPLOAD_RELAY_ENDPOINT: 'https://chat.example/media',
			SIDRA_PASSKEY_ADDITIONAL_ALLOWED_ORIGINS: 'https://chat.example',
		});

		const config = await loadConfig();

		expect(config.endpoints.marketing).toBe('https://chat.example');
		expect(config.endpoints.media).toBe('https://chat.example/media');
		expect(config.endpoints.api).toBe('https://chat.example/api');
		expect(config.endpoints.gateway).toBe('wss://chat.example/gateway');
		expect(config.services.media_proxy.upload_relay.endpoint).toBe('https://chat.example/media');
		expect(config.auth.passkeys.additional_allowed_origins).toEqual(['https://chat.example']);
	});

	test('leaves a default http install untouched', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example',
			SIDRA_PUBLIC_SCHEME: 'http',
			SIDRA_PUBLIC_PORT: '80',
			SIDRA_MARKETING_ENDPOINT: 'http://chat.example',
			SIDRA_MEDIA_ENDPOINT: 'http://chat.example/media',
			SIDRA_MEDIA_PROXY_UPLOAD_RELAY_ENDPOINT: 'http://chat.example/media',
		});

		const config = await loadConfig();

		expect(config.endpoints.marketing).toBe('http://chat.example');
		expect(config.endpoints.media).toBe('http://chat.example/media');
		expect(config.endpoints.gateway).toBe('ws://chat.example/gateway');
		expect(config.services.media_proxy.upload_relay.endpoint).toBe('http://chat.example/media');
	});

	test('leaves foreign hosts and already ported endpoints untouched', async () => {
		stubMinimalEnv({
			SIDRA_STATIC_CDN_ENDPOINT: 'https://cdn.example.net',
			SIDRA_MEDIA_ENDPOINT: 'https://media.example.net/media',
			SIDRA_MARKETING_ENDPOINT: 'http://localhost:9999',
			SIDRA_MEDIA_PROXY_UPLOAD_RELAY_ENDPOINT: 'http://localhost:8088/media',
		});

		const config = await loadConfig();

		expect(config.endpoints.static_cdn).toBe('https://cdn.example.net');
		expect(config.endpoints.media).toBe('https://media.example.net/media');
		expect(config.endpoints.marketing).toBe('http://localhost:9999');
		expect(config.services.media_proxy.upload_relay.endpoint).toBe('http://localhost:8088/media');
	});

	test('normalizes each passkey origin independently', async () => {
		stubMinimalEnv({
			SIDRA_PASSKEY_ADDITIONAL_ALLOWED_ORIGINS:
				'http://localhost,http://localhost:3000,https://desktop.example.net,android:apk-key-hash:keSY4bimyLqZQV7bKXgpa2xYuqXi0qZJzsYtp6gpx7w',
		});

		const config = await loadConfig();

		expect(config.auth.passkeys.additional_allowed_origins).toEqual([
			'http://localhost:8088',
			'http://localhost:3000',
			'https://desktop.example.net',
			'android:apk-key-hash:keSY4bimyLqZQV7bKXgpa2xYuqXi0qZJzsYtp6gpx7w',
		]);
	});

	test('includes the app origin alongside the default passkey origins', async () => {
		stubMinimalEnv();
		const config = await loadConfig();
		expect(config.auth.passkeys.additional_allowed_origins).toEqual([
			'https://onsidra.com',
			'https://web.onsidra.com',
			'https://web.canary.onsidra.com',
			'https://canary.onsidra.com',
			'android:apk-key-hash:keSY4bimyLqZQV7bKXgpa2xYuqXi0qZJzsYtp6gpx7w',
			'http://localhost:8088',
		]);
	});

	test('defaults to no app origin aliases', async () => {
		stubMinimalEnv();
		const config = await loadConfig();
		expect(config.services.api.app_origin_aliases).toEqual([]);
	});

	test('normalizes and deduplicates app origin aliases', async () => {
		stubMinimalEnv({
			SIDRA_APP_ORIGIN_ALIASES:
				'https://Web.OnSidra.com/, https://onsidra.com,https://onsidra.com:443,http://localhost:3000',
		});
		const config = await loadConfig();
		expect(config.services.api.app_origin_aliases).toEqual([
			'https://web.onsidra.com',
			'https://onsidra.com',
			'http://localhost:3000',
		]);
	});

	test.each(['onsidra.com', 'https://onsidra.com/app', 'ftp://onsidra.com', 'https://user@onsidra.com'])(
		'rejects the app origin alias %s',
		async (alias) => {
			stubMinimalEnv({SIDRA_APP_ORIGIN_ALIASES: alias});
			await expect(loadConfig()).rejects.toThrow('SIDRA_APP_ORIGIN_ALIASES entry 1 must be an HTTP(S) origin');
		},
	);

	test('an empty client API endpoint override falls back to the derived endpoint', async () => {
		stubMinimalEnv({SIDRA_API_CLIENT_ENDPOINT: ''});
		expect((await loadConfig()).endpoints.api_client).toBe('http://localhost:8088/api');
	});

	test('defaults the passkey relying party to the deployment domain', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '443',
		});

		const config = await loadConfig();

		expect(config.auth.passkeys.rp_id).toBe('chat.example.com');
	});

	test('a blank origin list keeps the built-in origins', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '443',
			SIDRA_PASSKEY_ADDITIONAL_ALLOWED_ORIGINS: ' ',
		});

		const config = await loadConfig();

		expect(config.auth.passkeys.additional_allowed_origins).toContain('https://web.onsidra.com');
		expect(config.auth.passkeys.additional_allowed_origins).toContain('https://chat.example.com');
	});

	test('blank values fall back to the code defaults', async () => {
		stubMinimalEnv({
			SIDRA_API_PORT: '',
			SIDRA_EMAIL_FROM_NAME: '',
			SIDRA_KV_URL: ' ',
			SIDRA_S3_FORCE_PATH_STYLE: '',
			SIDRA_API_STORAGE_CHANGE_FEED_SKIP_BUCKETS: '',
		});

		const config = await loadConfig();

		expect(config.services.api.port).toBe(8080);
		expect(config.integrations.email.from_name).toBe('');
		expect(config.internal.kv).toBe('redis://localhost:6379/0');
		expect(config.s3?.force_path_style).toBe(false);
		expect(config.services.api.storage_change_feed?.skip_buckets).toBeUndefined();
	});

	test.each(['support', 'Support <support@example.com>', 'a@example.com,b@example.com', ' support@example.com'])(
		'rejects %j as the email reply-to address',
		async (value) => {
			stubMinimalEnv({SIDRA_EMAIL_REPLY_TO_EMAIL: value});
			await expect(loadConfig()).rejects.toThrow('SIDRA_EMAIL_REPLY_TO_EMAIL must be a single email address');
		},
	);

	test('keeps explicit passkey relying party values', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '443',
			SIDRA_PASSKEY_RP_ID: 'example.com',
			SIDRA_PASSKEY_ADDITIONAL_ALLOWED_ORIGINS: 'https://example.com,https://app.example.com',
		});

		const config = await loadConfig();

		expect(config.auth.passkeys.rp_id).toBe('example.com');
		expect(config.auth.passkeys.additional_allowed_origins).toEqual(['https://example.com', 'https://app.example.com']);
	});

	test('parses typed named environment variables', async () => {
		stubMinimalEnv({
			SIDRA_API_PORT: '9090',
			SIDRA_CASSANDRA_HOSTS: 'db1,db2',
			SIDRA_POSTGRES_HOST: 'pg1',
			SIDRA_POSTGRES_PORT: '5544',
			SIDRA_POSTGRES_MAX_CONNECTIONS: '7',
			SIDRA_POSTGRES_SSL_CA: '-----BEGIN CERTIFICATE-----\\n-----END CERTIFICATE-----',
			SIDRA_POSTGRES_PREPARED_STATEMENTS: 'false',
			SIDRA_API_WORKER_MODE: 'single_task',
			SIDRA_API_WORKER_TASK: 'processStripeWebhook',
			SIDRA_LIVEKIT_ENABLED: 'true',
			SIDRA_LIVEKIT_DEFAULT_REGION: '{"id":"local","name":"Local","emoji":"LC","latitude":59.3293,"longitude":18.0686}',
		});

		const config = await loadConfig();

		expect(config.services.api.port).toBe(9090);
		expect(config.database.cassandra.hosts).toEqual(['db1', 'db2']);
		expect(config.database.postgres.host).toBe('pg1');
		expect(config.database.postgres.port).toBe(5544);
		expect(config.database.postgres.max_connections).toBe(7);
		expect(config.database.postgres.ssl_ca).toBe('-----BEGIN CERTIFICATE-----\\n-----END CERTIFICATE-----');
		expect(config.database.postgres.prepared_statements).toBe(false);
		expect(config.services.api.worker?.mode).toBe('single_task');
		expect(config.services.api.worker?.task).toBe('processStripeWebhook');
		expect(config.integrations.voice.default_region?.id).toBe('local');
	});

	test('rejects an unknown worker lane', async () => {
		stubMinimalEnv({SIDRA_API_WORKER_MODE: 'single_lane', SIDRA_API_WORKER_LANE: 'publishing'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_API_WORKER_LANE');
	});

	test('rejects single task worker mode without task env', async () => {
		stubMinimalEnv({SIDRA_API_WORKER_MODE: 'single_task'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_API_WORKER_TASK');
	});

	test('rejects a storage change feed stream name that JetStream cannot use', async () => {
		stubMinimalEnv({
			SIDRA_API_STORAGE_CHANGE_FEED_ENABLED: 'true',
			SIDRA_API_STORAGE_CHANGE_FEED_STREAM: 'storage.changes',
		});
		await expect(loadConfig()).rejects.toThrow('SIDRA_API_STORAGE_CHANGE_FEED_STREAM');
	});

	test('rejects invalid Postgres typed environment values', async () => {
		stubMinimalEnv({SIDRA_POSTGRES_PORT: 'abc'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_POSTGRES_PORT');
	});

	test('rejects a non-boolean Postgres prepared statements value', async () => {
		stubMinimalEnv({SIDRA_POSTGRES_PREPARED_STATEMENTS: 'maybe'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_POSTGRES_PREPARED_STATEMENTS');
	});

	test('reads the profile pseudonym secret and requires it in production', async () => {
		stubMinimalEnv();
		expect((await loadConfig()).auth.profile_pseudonym_secret).toBe('test-profile-pseudonym-secret');
		resetConfig();
		stubMinimalEnv({SIDRA_PROFILE_PSEUDONYM_SECRET: ''});
		expect((await loadConfig()).auth.profile_pseudonym_secret).toBe('sidra-dev-profile-pseudonym-secret');
		resetConfig();
		stubMinimalEnv({
			SIDRA_ENV: 'production',
			SIDRA_POSTGRES_HOST: 'postgres.internal',
			SIDRA_POSTGRES_DATABASE: 'sidra_prod',
			SIDRA_POSTGRES_USERNAME: 'sidra_app',
			SIDRA_POSTGRES_PASSWORD: 'prod-postgres-secret',
			SIDRA_POSTGRES_SSL: 'true',
			SIDRA_PROFILE_PSEUDONYM_SECRET: '',
		});
		await expect(loadConfig()).rejects.toThrow('SIDRA_PROFILE_PSEUDONYM_SECRET is required');
	});

	test('rejects unsafe production Postgres defaults', async () => {
		stubMinimalEnv({SIDRA_ENV: 'production'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_POSTGRES_HOST');
	});

	test('accepts explicitly configured production Postgres with TLS', async () => {
		stubMinimalEnv({
			SIDRA_ENV: 'production',
			SIDRA_POSTGRES_HOST: 'postgres.internal',
			SIDRA_POSTGRES_DATABASE: 'sidra_prod',
			SIDRA_POSTGRES_USERNAME: 'sidra_app',
			SIDRA_POSTGRES_PASSWORD: 'prod-postgres-secret',
			SIDRA_POSTGRES_SSL: 'true',
		});

		const config = await loadConfig();

		expect(config.database.postgres.host).toBe('postgres.internal');
		expect(config.database.postgres.ssl).toBe(true);
	});

	test('allows self-hosted production Postgres without TLS', async () => {
		stubMinimalEnv({
			SIDRA_ENV: 'production',
			SIDRA_SELF_HOSTED: 'true',
			SIDRA_POSTGRES_HOST: 'postgres',
			SIDRA_POSTGRES_DATABASE: 'sidra',
			SIDRA_POSTGRES_USERNAME: 'sidra',
			SIDRA_POSTGRES_PASSWORD: 'self-hosted-postgres-secret',
			SIDRA_POSTGRES_SSL: 'false',
		});

		const config = await loadConfig();

		expect(config.instance.self_hosted).toBe(true);
		expect(config.database.postgres.ssl).toBe(false);
	});

	test('still requires TLS for non-self-hosted production Postgres', async () => {
		stubMinimalEnv({
			SIDRA_ENV: 'production',
			SIDRA_POSTGRES_HOST: 'postgres.internal',
			SIDRA_POSTGRES_DATABASE: 'sidra_prod',
			SIDRA_POSTGRES_USERNAME: 'sidra_app',
			SIDRA_POSTGRES_PASSWORD: 'prod-postgres-secret',
			SIDRA_POSTGRES_SSL: 'false',
		});

		await expect(loadConfig()).rejects.toThrow('SIDRA_POSTGRES_SSL must be true');
	});

	test.each([
		['email', 'email'],
		['username', 'username'],
		[' Username ', 'username'],
	])('parses SIDRA_ACCOUNT_IDENTITY=%j', async (raw, expected) => {
		stubMinimalEnv({SIDRA_ACCOUNT_IDENTITY: raw});
		const config = await loadConfig();
		expect(config.instance.account_identity).toBe(expected);
	});

	test.each([
		['none', 'none'],
		[' Random ', 'random'],
		['', null],
	])('parses SIDRA_TAG_STYLE=%j', async (raw, expected) => {
		stubMinimalEnv({SIDRA_TAG_STYLE: raw});
		const config = await loadConfig();
		expect(config.instance.tag_style).toBe(expected);
	});

	test.each([
		['implicit', 'implicit'],
		[' StartTLS ', 'starttls'],
		['opportunistic', 'opportunistic'],
		['none', 'none'],
		['', undefined],
	])('parses SIDRA_EMAIL_SMTP_TLS_MODE=%j', async (raw, expected) => {
		stubMinimalEnv({SIDRA_EMAIL_SMTP_HOST: 'smtp.example.com', SIDRA_EMAIL_SMTP_TLS_MODE: raw});
		const config = await loadConfig();
		expect(config.integrations.email.smtp?.tls_mode).toBe(expected);
	});

	test.each(['tls', 'true'])('rejects the SMTP TLS mode %j', async (raw) => {
		stubMinimalEnv({SIDRA_EMAIL_SMTP_TLS_MODE: raw});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_EMAIL_SMTP_TLS_MODE must be implicit, starttls, opportunistic or none',
		);
	});

	const emailFallbackEnv = {
		SIDRA_EMAIL_FALLBACK_DOMAINS: ' Gmail.com, googlemail.com ,gmail.com',
		SIDRA_EMAIL_FALLBACK_SMTP_HOST: 'smtp.sendgrid.net',
		SIDRA_EMAIL_FALLBACK_SMTP_USERNAME: 'apikey',
		SIDRA_EMAIL_FALLBACK_SMTP_PASSWORD: 'secret',
	};

	test('leaves the email fallback unset by default', async () => {
		stubMinimalEnv();
		const config = await loadConfig();
		expect(config.integrations.email.fallback).toBeUndefined();
	});

	test('loads the email fallback with normalized domains and port 587', async () => {
		stubMinimalEnv(emailFallbackEnv);
		const config = await loadConfig();
		expect(config.integrations.email.fallback).toEqual({
			domains: ['gmail.com', 'googlemail.com'],
			smtp: {host: 'smtp.sendgrid.net', port: 587, username: 'apikey', password: 'secret'},
		});
	});

	test('loads the email fallback port and TLS mode', async () => {
		stubMinimalEnv({
			...emailFallbackEnv,
			SIDRA_EMAIL_FALLBACK_SMTP_PORT: '465',
			SIDRA_EMAIL_FALLBACK_SMTP_TLS_MODE: 'implicit',
		});
		const config = await loadConfig();
		expect(config.integrations.email.fallback?.smtp).toMatchObject({port: 465, tls_mode: 'implicit'});
	});

	test.each([
		'SIDRA_EMAIL_FALLBACK_DOMAINS',
		'SIDRA_EMAIL_FALLBACK_SMTP_HOST',
		'SIDRA_EMAIL_FALLBACK_SMTP_USERNAME',
		'SIDRA_EMAIL_FALLBACK_SMTP_PASSWORD',
	] as const)('rejects an email fallback without %s', async (missing) => {
		stubMinimalEnv({...emailFallbackEnv, [missing]: ''});
		await expect(loadConfig()).rejects.toThrow(`${missing} is required when an email fallback provider is set`);
	});

	test('rejects email fallback domains without an SMTP provider', async () => {
		stubMinimalEnv({SIDRA_EMAIL_FALLBACK_DOMAINS: 'gmail.com'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_EMAIL_FALLBACK_SMTP_HOST is required');
	});

	test.each(['@gmail.com', 'user@gmail.com', 'gmail', '*.gmail.com', 'gmail.com:25', '-gmail.com', 'gmail..com'])(
		'rejects the email fallback domain %j',
		async (domain) => {
			stubMinimalEnv({...emailFallbackEnv, SIDRA_EMAIL_FALLBACK_DOMAINS: domain});
			await expect(loadConfig()).rejects.toThrow('SIDRA_EMAIL_FALLBACK_DOMAINS entry');
		},
	);

	test('loads * as the email fallback domains', async () => {
		stubMinimalEnv({...emailFallbackEnv, SIDRA_EMAIL_FALLBACK_DOMAINS: ' * '});
		const config = await loadConfig();
		expect(config.integrations.email.fallback?.domains).toEqual(['*']);
	});

	test('rejects * mixed with email fallback domains', async () => {
		stubMinimalEnv({...emailFallbackEnv, SIDRA_EMAIL_FALLBACK_DOMAINS: '*,gmail.com'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_EMAIL_FALLBACK_DOMAINS must be either * or a list of domains');
	});

	test('loads the email fallback headers', async () => {
		stubMinimalEnv({...emailFallbackEnv, SIDRA_EMAIL_FALLBACK_SMTP_HEADERS: '{"X-Tracking":"{\\"enable\\":0}"}'});
		const config = await loadConfig();
		expect(config.integrations.email.fallback?.smtp.headers).toEqual({'X-Tracking': '{"enable":0}'});
	});

	test.each([
		{headers: '["X-Tracking"]', error: 'must be a JSON object'},
		{headers: '{"X-Tracking":{"enable":0}}', error: 'value of X-Tracking must be a string'},
		{headers: '{"X-Tracking":0}', error: 'value of X-Tracking must be a string'},
		{headers: '{"X Tracking":"off"}', error: 'header name "X Tracking" is not a valid header field name'},
		{headers: '{"X-Tracking:":"off"}', error: 'header name "X-Tracking:" is not a valid header field name'},
		{headers: '{"X-Tracking\\r\\nBcc":"off"}', error: 'is not a valid header field name'},
		{headers: '{"X-Tracking":"off\\r\\nBcc: user@example.com"}', error: 'must be printable ASCII without line breaks'},
		{headers: '{"X-Tracking":"off\\n"}', error: 'must be printable ASCII without line breaks'},
		{headers: `{"X-Tracking":"${'a'.repeat(990)}"}`, error: 'must fit on one 998 character line'},
		...['From', 'to', 'Cc', 'BCC', 'Subject', 'Reply-To', 'Message-ID', 'Date', 'content-type', 'MIME-Version'].map(
			(name) => ({headers: JSON.stringify({[name]: 'x'}), error: `must not set the ${name} header`}),
		),
	])('rejects the email fallback headers $headers', async ({headers, error}) => {
		stubMinimalEnv({...emailFallbackEnv, SIDRA_EMAIL_FALLBACK_SMTP_HEADERS: headers});
		await expect(loadConfig()).rejects.toThrow(error);
	});

	test('rejects an out of range email fallback port', async () => {
		stubMinimalEnv({...emailFallbackEnv, SIDRA_EMAIL_FALLBACK_SMTP_PORT: '70000'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_EMAIL_FALLBACK_SMTP_PORT must be an integer between 1 and 65535');
	});

	test.each(['sequential', 'zero_first'])('rejects the tag style %j', async (raw) => {
		stubMinimalEnv({SIDRA_TAG_STYLE: raw});
		await expect(loadConfig()).rejects.toThrow('SIDRA_TAG_STYLE must be none or random');
	});

	test('rejects an unknown account identity', async () => {
		stubMinimalEnv({SIDRA_ACCOUNT_IDENTITY: 'phone'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_ACCOUNT_IDENTITY must be email or username');
	});

	test('loads a valid store catalogue', async () => {
		stubMinimalEnv({
			SIDRA_APP_STORE_ENABLED: 'true',
			SIDRA_APP_STORE_APPS: '[{"bundle_id":"com.onsidra.sidra","app_apple_id":1234567890}]',
			SIDRA_APP_STORE_PRODUCTS:
				'{"com.onsidra.sidra.plutonium.monthly":"monthly","com.onsidra.sidra.gift.1month":"gift_1_month"}',
			SIDRA_GOOGLE_PLAY_ENABLED: 'true',
			SIDRA_GOOGLE_PLAY_PACKAGES: 'com.onsidra.sidra',
			SIDRA_GOOGLE_PLAY_PRODUCTS: '{"plutonium:yearly":"yearly","gift_1_year":"gift_1_year"}',
			SIDRA_STORE_BILLING_SANDBOX_USER_IDS: '1234567890123456',
		});
		const config = await loadConfig();
		expect(config.integrations.app_store.apps).toEqual([{bundle_id: 'com.onsidra.sidra', app_apple_id: 1234567890}]);
		expect(config.integrations.google_play.products).toEqual({
			'plutonium:yearly': 'yearly',
			gift_1_year: 'gift_1_year',
		});
		expect(config.integrations.store_billing.sandbox_user_ids).toEqual(['1234567890123456']);
	});

	test('rejects an App Store app without a numeric app_apple_id', async () => {
		for (const apps of [
			'[{"bundle_id":"com.onsidra.sidra"}]',
			'[{"bundle_id":"com.onsidra.sidra","app_apple_id":"1234567890"}]',
			'[{"bundle_id":"com.onsidra.sidra","app_apple_id":0}]',
		]) {
			resetConfig();
			stubMinimalEnv({SIDRA_APP_STORE_APPS: apps});
			await expect(loadConfig()).rejects.toThrow('SIDRA_APP_STORE_APPS entry 1 must have a numeric app_apple_id');
		}
	});

	test('rejects an App Store app without a bundle id', async () => {
		stubMinimalEnv({SIDRA_APP_STORE_APPS: '[{"app_apple_id":1234567890}]'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_APP_STORE_APPS entry 1 must have a bundle_id');
	});

	test('rejects an App Store product mapped to an unknown slot', async () => {
		stubMinimalEnv({SIDRA_APP_STORE_PRODUCTS: '{"com.onsidra.sidra.visionary":"visionary"}'});
		await expect(loadConfig()).rejects.toThrow(
			'Invalid SIDRA_APP_STORE_PRODUCTS slot for com.onsidra.sidra.visionary: visionary',
		);
	});

	test('rejects a Google Play product mapped to an unknown slot', async () => {
		stubMinimalEnv({SIDRA_GOOGLE_PLAY_PRODUCTS: '{"plutonium:weekly":"weekly"}'});
		await expect(loadConfig()).rejects.toThrow('Invalid SIDRA_GOOGLE_PLAY_PRODUCTS slot for plutonium:weekly: weekly');
	});

	test('rejects a Google Play product key that does not fit its slot kind', async () => {
		stubMinimalEnv({SIDRA_GOOGLE_PLAY_PRODUCTS: '{"plutonium":"monthly"}'});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_GOOGLE_PLAY_PRODUCTS key plutonium does not match its monthly slot',
		);
		resetConfig();
		stubMinimalEnv({SIDRA_GOOGLE_PLAY_PRODUCTS: '{"gift:one":"gift_1_month"}'});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_GOOGLE_PLAY_PRODUCTS key gift:one does not match its gift_1_month slot',
		);
	});

	test('rejects a sandbox user id that is not a snowflake', async () => {
		stubMinimalEnv({SIDRA_STORE_BILLING_SANDBOX_USER_IDS: '123,abc'});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_STORE_BILLING_SANDBOX_USER_IDS must be a comma separated list of user ids',
		);
	});

	test('rejects an unknown cache purge adapter', async () => {
		stubMinimalEnv({SIDRA_CACHE_PURGE_ADAPTER: 'varnish'});
		await expect(loadConfig()).rejects.toThrow('Invalid SIDRA_CACHE_PURGE_ADAPTER: varnish');
	});

	test('rejects the http cache purge adapter without an endpoint', async () => {
		stubMinimalEnv({SIDRA_CACHE_PURGE_ADAPTER: 'http'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_CACHE_PURGE_HTTP_ENDPOINT is required');
	});

	test('rejects the http cache purge adapter without a token', async () => {
		stubMinimalEnv({
			SIDRA_CACHE_PURGE_ADAPTER: 'http',
			SIDRA_CACHE_PURGE_HTTP_ENDPOINT: 'https://purge.internal/purge',
		});
		await expect(loadConfig()).rejects.toThrow('SIDRA_CACHE_PURGE_HTTP_TOKEN is required');
	});

	test('rejects a cache purge endpoint that is not an absolute http URL', async () => {
		for (const endpoint of ['/purge', 'purge.internal/purge', 'ftp://purge.internal/purge']) {
			stubMinimalEnv({SIDRA_CACHE_PURGE_ADAPTER: 'http', SIDRA_CACHE_PURGE_HTTP_ENDPOINT: endpoint});
			await expect(loadConfig()).rejects.toThrow(
				'SIDRA_CACHE_PURGE_HTTP_ENDPOINT must be an absolute http or https URL without credentials',
			);
		}
	});

	test('rejects a cache purge endpoint that contains credentials', async () => {
		stubMinimalEnv({
			SIDRA_CACHE_PURGE_ADAPTER: 'http',
			SIDRA_CACHE_PURGE_HTTP_ENDPOINT: 'https://purger:secret@purge.internal/purge',
		});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_CACHE_PURGE_HTTP_ENDPOINT must be an absolute http or https URL without credentials',
		);
	});

	test('rejects a cache purge timeout outside 1000 to 10000', async () => {
		for (const timeout of ['999', '10001']) {
			stubMinimalEnv({
				SIDRA_CACHE_PURGE_ADAPTER: 'http',
				SIDRA_CACHE_PURGE_HTTP_ENDPOINT: 'https://purge.internal/purge',
				SIDRA_CACHE_PURGE_HTTP_TOKEN: 'purge-token',
				SIDRA_CACHE_PURGE_HTTP_TIMEOUT_MS: timeout,
			});
			await expect(loadConfig()).rejects.toThrow(
				'SIDRA_CACHE_PURGE_HTTP_TIMEOUT_MS must be an integer between 1000 and 10000',
			);
		}
	});

	test('rejects a cache purge token with spaces or control characters without echoing it', async () => {
		for (const token of ['secret\nvalue', 'secret\rvalue', 'secret value', 'secret-value\n']) {
			stubMinimalEnv({
				SIDRA_CACHE_PURGE_ADAPTER: 'http',
				SIDRA_CACHE_PURGE_HTTP_ENDPOINT: 'https://purge.internal/purge',
				SIDRA_CACHE_PURGE_HTTP_TOKEN: token,
			});
			await expect(loadConfig()).rejects.toThrow(
				/^SIDRA_CACHE_PURGE_HTTP_TOKEN must contain only visible ASCII characters$/,
			);
		}
	});

	test('rejects the controller cache purge adapter without an endpoint', async () => {
		stubMinimalEnv({SIDRA_CACHE_PURGE_ADAPTER: 'controller'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_CACHE_PURGE_CONTROLLER_ENDPOINT is required');
	});

	test('rejects a controller cache purge endpoint that is not https', async () => {
		stubMinimalEnv({
			SIDRA_CACHE_PURGE_ADAPTER: 'controller',
			SIDRA_CACHE_PURGE_CONTROLLER_ENDPOINT: 'http://controller.test/v1/orgs/a/sites/b/purge',
			SIDRA_CACHE_PURGE_CONTROLLER_TOKEN: 'pak_test',
		});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_CACHE_PURGE_CONTROLLER_ENDPOINT must be an absolute https URL without credentials',
		);
	});

	test('rejects the controller cache purge adapter without a token', async () => {
		stubMinimalEnv({
			SIDRA_CACHE_PURGE_ADAPTER: 'controller',
			SIDRA_CACHE_PURGE_CONTROLLER_ENDPOINT: 'https://controller.test/v1/orgs/a/sites/b/purge',
		});
		await expect(loadConfig()).rejects.toThrow('SIDRA_CACHE_PURGE_CONTROLLER_TOKEN is required');
	});

	test('accepts a complete controller cache purge configuration', async () => {
		stubMinimalEnv({
			SIDRA_CACHE_PURGE_ADAPTER: 'controller',
			SIDRA_CACHE_PURGE_CONTROLLER_ENDPOINT: 'https://controller.test/v1/orgs/a/sites/b/purge',
			SIDRA_CACHE_PURGE_CONTROLLER_TOKEN: 'pak_test',
			SIDRA_CACHE_PURGE_CONTROLLER_TIMEOUT_MS: '5000',
		});
		const cachePurge = (await loadConfig()).integrations.cache_purge;
		expect(cachePurge.adapter).toBe('controller');
		expect(cachePurge.controller).toEqual({
			endpoint: 'https://controller.test/v1/orgs/a/sites/b/purge',
			token: 'pak_test',
			timeout_ms: 5000,
		});
	});

	test('leaves the cache purge settings unvalidated when the adapter is none', async () => {
		stubMinimalEnv({
			SIDRA_CACHE_PURGE_HTTP_ENDPOINT: 'ftp://purge.internal/purge',
			SIDRA_CACHE_PURGE_HTTP_TIMEOUT_MS: '1',
		});
		expect((await loadConfig()).integrations.cache_purge.adapter).toBe('none');
	});

	test('rejects a missing upload relay secret', async () => {
		stubMinimalEnv();
		vi.stubEnv('SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64', '');

		await expect(loadConfig()).rejects.toThrow('SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64 is required');
	});

	test('rejects a non-base64 upload relay secret', async () => {
		stubMinimalEnv({SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64: 'not base64!'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64 must be base64');
	});

	test('rejects an upload relay secret shorter than 32 bytes', async () => {
		stubMinimalEnv({SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64: Buffer.alloc(16, 7).toString('base64')});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_MEDIA_PROXY_UPLOAD_RELAY_SECRET_BASE64 must decode to at least 32 bytes',
		);
	});

	test('rejects a VAPID public key that is not a 65-byte uncompressed point', async () => {
		const {privateKey} = generateVapidPair();
		stubMinimalEnv({
			SIDRA_VAPID_PUBLIC_KEY: Buffer.alloc(64, 4).toString('base64url'),
			SIDRA_VAPID_PRIVATE_KEY: privateKey,
		});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_VAPID_PUBLIC_KEY must be the base64url 65-byte uncompressed P-256 point',
		);
	});

	test('rejects a VAPID private key that is not a 32-byte scalar', async () => {
		const {publicKey} = generateVapidPair();
		stubMinimalEnv({
			SIDRA_VAPID_PUBLIC_KEY: publicKey,
			SIDRA_VAPID_PRIVATE_KEY: Buffer.alloc(31, 9).toString('base64url'),
		});
		await expect(loadConfig()).rejects.toThrow('SIDRA_VAPID_PRIVATE_KEY must be the base64url 32-byte P-256 scalar');
	});

	test('rejects a well formed VAPID scalar that does not derive the public point', async () => {
		const {publicKey} = generateVapidPair();
		const other = generateVapidPair();
		stubMinimalEnv({
			SIDRA_VAPID_PUBLIC_KEY: publicKey,
			SIDRA_VAPID_PRIVATE_KEY: other.privateKey,
		});
		await expect(loadConfig()).rejects.toThrow('SIDRA_VAPID_PRIVATE_KEY does not match SIDRA_VAPID_PUBLIC_KEY');
	});

	test('accepts a generated VAPID pair', async () => {
		const pair = generateVapidPair();
		stubMinimalEnv({
			SIDRA_VAPID_PUBLIC_KEY: pair.publicKey,
			SIDRA_VAPID_PRIVATE_KEY: pair.privateKey,
		});

		const config = await loadConfig();

		expect(config.auth.vapid.public_key).toBe(pair.publicKey);
		expect(config.auth.vapid.private_key).toBe(pair.privateKey);
	});

	test('inserts the public port into the LiveKit url', async () => {
		stubMinimalEnv({SIDRA_LIVEKIT_URL: 'http://localhost/livekit'});

		const config = await loadConfig();

		expect(config.integrations.voice.url).toBe('http://localhost:8088/livekit');
	});

	test('inserts the public port into every other public url the config contains', async () => {
		stubMinimalEnv({
			SIDRA_S3_PUBLIC_ENDPOINT: 'http://localhost/s3',
			SIDRA_EMAIL_APP_BASE_URL: 'http://localhost',
			SIDRA_AUTH_BLUESKY_CLIENT_URI: 'http://localhost',
			SIDRA_AUTH_BLUESKY_TOS_URI: 'http://localhost/terms',
			SIDRA_APP_ICON_URL: 'http://localhost/icon.png',
			SIDRA_LIVEKIT_INTERNAL_URL: 'http://livekit:7880',
		});

		const config = await loadConfig();

		expect(config.s3?.presigned_url_base).toBe('http://localhost:8088/s3');
		expect(config.integrations.email.app_base_url).toBe('http://localhost:8088');
		expect(config.auth.bluesky.client_uri).toBe('http://localhost:8088');
		expect(config.auth.bluesky.tos_uri).toBe('http://localhost:8088/terms');
		expect(config.instance.branding.icon_url).toBe('http://localhost:8088/icon.png');
		expect(config.integrations.voice.internal_url).toBe('http://livekit:7880');
	});

	test('rejects a public port outside the valid range', async () => {
		stubMinimalEnv({SIDRA_PUBLIC_PORT: '70000'});
		await expect(loadConfig()).rejects.toThrow('SIDRA_PUBLIC_PORT must be an integer between 1 and 65535');
	});
});

describe('report retention settings', () => {
	beforeEach(() => {
		resetConfig();
		clearSidraEnv();
	});

	afterEach(() => {
		resetConfig();
		vi.unstubAllEnvs();
	});

	test('deletes resolved reports for real after 365 days by default', async () => {
		stubMinimalEnv();
		const config = await loadConfig();
		expect(config.report_retention).toEqual({days: 365, dry_run: false});
	});

	test('reads the day setting and the dry run switch from the environment', async () => {
		stubMinimalEnv({SIDRA_REPORT_RETENTION_DAYS: ' 730 ', SIDRA_REPORT_RETENTION_DRY_RUN: 'TRUE'});
		const config = await loadConfig();
		expect(config.report_retention).toEqual({days: 730, dry_run: true});
	});

	test.each([
		['SIDRA_REPORT_RETENTION_DAYS', '0', 'SIDRA_REPORT_RETENTION_DAYS must be an integer between 1 and 36500'],
		['SIDRA_REPORT_RETENTION_DAYS', '36501', 'SIDRA_REPORT_RETENTION_DAYS must be an integer between 1 and 36500'],
		['SIDRA_REPORT_RETENTION_DAYS', '1.5', 'SIDRA_REPORT_RETENTION_DAYS must be an integer, got "1.5"'],
		['SIDRA_REPORT_RETENTION_DRY_RUN', '1', 'SIDRA_REPORT_RETENTION_DRY_RUN must be true or false'],
	])('refuses %s=%j', async (name, value, message) => {
		stubMinimalEnv({[name]: value});
		await expect(loadConfig()).rejects.toThrow(message);
	});
});

describe('SIDRA_PUBLIC_ORIGIN', () => {
	beforeEach(() => {
		resetConfig();
		clearSidraEnv();
	});

	afterEach(() => {
		resetConfig();
		vi.unstubAllEnvs();
	});

	test('a ported origin ports every derived endpoint and every compose override', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '',
			SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com:29080',
			SIDRA_MARKETING_ENDPOINT: 'https://chat.example.com:29080',
			SIDRA_MEDIA_ENDPOINT: 'https://chat.example.com:29080/media',
			SIDRA_MEDIA_PROXY_UPLOAD_RELAY_ENDPOINT: 'https://chat.example.com:29080/media',
			SIDRA_LIVEKIT_URL: 'https://chat.example.com:29080/livekit',
			SIDRA_PASSKEY_ADDITIONAL_ALLOWED_ORIGINS: 'https://chat.example.com:29080',
		});

		const config = await loadConfig();

		expect(config.domain.public_port).toBe(29080);
		expect(config.domain.public_origin).toBe('https://chat.example.com:29080');
		expect(config.endpoints.api_client).toBe('https://chat.example.com:29080/api');
		expect(config.endpoints.app).toBe('https://chat.example.com:29080');
		expect(config.endpoints.gateway).toBe('wss://chat.example.com:29080/gateway');
		expect(config.endpoints.admin).toBe('https://admin.chat.example.com:29080');
		expect(config.endpoints.marketing).toBe('https://chat.example.com:29080');
		expect(config.endpoints.media).toBe('https://chat.example.com:29080/media');
		expect(config.services.media_proxy.upload_relay.endpoint).toBe('https://chat.example.com:29080/media');
		expect(config.integrations.voice.url).toBe('https://chat.example.com:29080/livekit');
		expect(config.auth.passkeys.additional_allowed_origins).toEqual(['https://chat.example.com:29080']);
	});

	test('the origin port wins over a SIDRA_PUBLIC_PORT that disagrees', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '443',
			SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com:29080',
		});

		const config = await loadConfig();

		expect(config.domain.public_port).toBe(29080);
		expect(config.endpoints.app).toBe('https://chat.example.com:29080');
		expect(config.endpoints.api_client).toBe('https://chat.example.com:29080/api');
		expect(config.endpoints.gateway).toBe('wss://chat.example.com:29080/gateway');
		expect(config.endpoints.admin).toBe('https://admin.chat.example.com:29080');
	});

	test('accepts an origin whose port matches SIDRA_PUBLIC_PORT', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '29080',
			SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com:29080',
		});

		expect((await loadConfig()).endpoints.gateway).toBe('wss://chat.example.com:29080/gateway');
	});

	test('normalizes an origin written with an explicit default port', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '443',
			SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com:443',
			SIDRA_ADMIN_ENDPOINT: 'https://admin.chat.example.com',
		});

		const config = await loadConfig();

		expect(config.domain.public_port).toBe(443);
		expect(config.domain.public_origin).toBe('https://chat.example.com');
		expect(config.endpoints.admin).toBe('https://admin.chat.example.com');
		expect(config.endpoints.app).toBe('https://chat.example.com');
		expect(config.endpoints.gateway).toBe('wss://chat.example.com/gateway');
	});

	test('uses the standalone admin listener in development', async () => {
		stubMinimalEnv({
			SIDRA_ADMIN_ENDPOINT: 'http://localhost:3020',
			SIDRA_PUBLIC_ORIGIN: 'http://localhost:8088',
		});

		expect((await loadConfig()).endpoints.admin).toBe('http://localhost:3020');
	});

	test('takes the scheme and the domain from the origin when neither is set', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: '',
			SIDRA_PUBLIC_SCHEME: '',
			SIDRA_PUBLIC_PORT: '',
			SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com:29080',
		});

		const config = await loadConfig();

		expect(config.domain.base_domain).toBe('chat.example.com');
		expect(config.domain.public_scheme).toBe('https');
		expect(config.domain.public_port).toBe(29080);
	});

	test('the origin scheme wins over a SIDRA_PUBLIC_SCHEME that disagrees', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'http',
			SIDRA_PUBLIC_PORT: '',
			SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com',
		});

		const config = await loadConfig();

		expect(config.domain.public_scheme).toBe('https');
		expect(config.endpoints.app).toBe('https://chat.example.com');
		expect(config.endpoints.gateway).toBe('wss://chat.example.com/gateway');
	});

	test('the origin host wins over a SIDRA_BASE_DOMAIN that disagrees', async () => {
		stubMinimalEnv({
			SIDRA_BASE_DOMAIN: 'chat.example.com',
			SIDRA_PUBLIC_SCHEME: 'https',
			SIDRA_PUBLIC_PORT: '',
			SIDRA_PUBLIC_ORIGIN: 'https://other.example.com',
		});

		const config = await loadConfig();

		expect(config.domain.base_domain).toBe('other.example.com');
		expect(config.endpoints.app).toBe('https://other.example.com');
	});

	test('refuses to boot on an origin that is not a bare origin', async () => {
		stubMinimalEnv({SIDRA_PUBLIC_ORIGIN: 'https://chat.example.com/app'});
		await expect(loadConfig()).rejects.toThrow(
			'SIDRA_PUBLIC_ORIGIN must be a scheme, host and optional port such as https://chat.example.com:8443',
		);
	});

	test('leaves the derived origin canonical when nothing is set', async () => {
		stubMinimalEnv();
		expect((await loadConfig()).domain.public_origin).toBe('http://localhost:8088');
	});
});
