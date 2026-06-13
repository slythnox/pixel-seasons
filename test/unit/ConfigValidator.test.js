/**
 * @file ConfigValidator.test.js
 * @description Unit tests for helpers/ConfigValidator.js
 *
 * Run:  node --test test/unit/ConfigValidator.test.js
 *
 * Strategy: Stub process.exit() so validateEnv() can be exercised without
 * killing the test runner.  Restore all env vars and stubs after each test.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateEnv } from '../../helpers/ConfigValidator.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

const REQUIRED = ['DISCORD_TOKEN', 'CLIENT_ID'];
const OPTIONAL = [
	'OWNER_IDS', 'LAVALINK_HOST', 'LAVALINK_PASSWORD',
	'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET',
];
const ALL_ENV_KEYS = [...REQUIRED, ...OPTIONAL];

/** Save, clear, and restore env vars around a test. */
function withEnv(vars, fn) {
	const saved = {};
	for (const key of ALL_ENV_KEYS) {
		saved[key] = process.env[key];
		delete process.env[key];
	}
	for (const [key, val] of Object.entries(vars)) {
		process.env[key] = val;
	}
	try { return fn(); }
	finally {
		for (const key of ALL_ENV_KEYS) {
			if (saved[key] !== undefined) process.env[key] = saved[key];
			else delete process.env[key];
		}
	}
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('ConfigValidator — validateEnv()', () => {
	let exitCode;
	let originalExit;
	let warnMessages;
	let errorMessages;
	let originalWarn;
	let originalError;

	beforeEach(() => {
		exitCode = null;
		warnMessages = [];
		errorMessages = [];

		// Stub process.exit to capture the code instead of killing the process.
		originalExit = process.exit;
		process.exit = (code) => { exitCode = code; };

		// Capture console output to keep test output clean.
		originalWarn  = console.warn;
		originalError = console.error;
		console.warn  = (msg) => warnMessages.push(msg);
		console.error = (msg) => errorMessages.push(msg);
	});

	afterEach(() => {
		process.exit   = originalExit;
		console.warn   = originalWarn;
		console.error  = originalError;
	});

	it('does NOT call process.exit when all required vars are set', () => {
		withEnv({ DISCORD_TOKEN: 'tok', CLIENT_ID: 'cid' }, () => {
			validateEnv();
		});
		assert.strictEqual(exitCode, null, 'process.exit should not have been called');
	});

	it('calls process.exit(1) when DISCORD_TOKEN is missing', () => {
		withEnv({ CLIENT_ID: 'cid' }, () => {
			validateEnv();
		});
		assert.strictEqual(exitCode, 1);
	});

	it('calls process.exit(1) when CLIENT_ID is missing', () => {
		withEnv({ DISCORD_TOKEN: 'tok' }, () => {
			validateEnv();
		});
		assert.strictEqual(exitCode, 1);
	});

	it('calls process.exit(1) when DISCORD_TOKEN is whitespace-only', () => {
		withEnv({ DISCORD_TOKEN: '   ', CLIENT_ID: 'cid' }, () => {
			validateEnv();
		});
		assert.strictEqual(exitCode, 1);
	});

	it('calls process.exit(1) when both required vars are missing', () => {
		withEnv({}, () => {
			validateEnv();
		});
		assert.strictEqual(exitCode, 1);
	});

	it('emits console.warn for optional missing vars (no exit)', () => {
		withEnv({ DISCORD_TOKEN: 'tok', CLIENT_ID: 'cid' }, () => {
			validateEnv();
		});
		// OWNER_IDS, LAVALINK_HOST, etc. are missing → should produce warnings.
		assert.ok(exitCode === null, 'should not exit');
		const allWarns = warnMessages.join('\n');
		assert.ok(allWarns.includes('LAVALINK_HOST') || allWarns.includes('OWNER_IDS'),
			'Expected warning about missing optional vars');
	});

	it('emits console.error listing missing required vars', () => {
		withEnv({}, () => {
			validateEnv();
		});
		const allErrors = errorMessages.join('\n');
		assert.ok(allErrors.includes('DISCORD_TOKEN'), 'Expected DISCORD_TOKEN in error output');
		assert.ok(allErrors.includes('CLIENT_ID'),     'Expected CLIENT_ID in error output');
	});

	it('does NOT warn about optional vars that are set', () => {
		withEnv({
			DISCORD_TOKEN:       'tok',
			CLIENT_ID:           'cid',
			LAVALINK_HOST:       'localhost',
			LAVALINK_PASSWORD:   'pass',
			OWNER_IDS:           '123456',
			SPOTIFY_CLIENT_ID:   'sp-id',
			SPOTIFY_CLIENT_SECRET: 'sp-secret',
		}, () => {
			validateEnv();
		});
		assert.strictEqual(exitCode, null);
		// No warnings expected since all optional vars are present.
		const allWarns = warnMessages.join('\n');
		assert.ok(
			!allWarns.includes('LAVALINK_HOST'),
			'Should not warn about LAVALINK_HOST when it is set',
		);
	});
});
