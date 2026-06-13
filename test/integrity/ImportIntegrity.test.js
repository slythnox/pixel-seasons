/**
 * @file ImportIntegrity.test.js
 * @description Integrity tests — imports every source file and asserts no
 *              SyntaxError or ERR_MODULE_NOT_FOUND is thrown.
 *
 * Run:  node --test test/integrity/ImportIntegrity.test.js
 *
 * This catches broken import aliases, deleted files that are still referenced,
 * and accidental syntax regressions before they reach production.
 *
 * NOTE: Files that trigger side-effects at import time (e.g. StoreManager,
 *       ConsoleLogger) are intentionally excluded from this sweep — they are
 *       covered by their own unit tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs    from 'node:fs';
import path  from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const rootDir    = path.resolve(__dirname, '../..');

// ─── Files that open DBs / streams at import time — handled by unit tests ────

const EXCLUDED_FILES = new Set([
	// Opens SQLite files and write-streams at module level:
	'store/StoreManager.js',
	'store/SqliteStore.js',
	'store/StoreWorker.js',
	'store/schema/GuildSchema.js',
	'store/schema/UserSchema.js',
	'store/schema/PremiumSchema.js',
	'store/schema/ScoresSchema.js',
	'helpers/ConsoleLogger.js',      // opens log write-streams
	'helpers/GuardCaches.js',        // depends on ConsoleLogger
	// Entry points — not library code:
	'main.js',
	'cluster.js',
]);

// ─── Collect source files ─────────────────────────────────────────────────────

const SCAN_DIRS = ['helpers', 'controllers', 'engine', 'config'];

function collectFiles(dir, files = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) collectFiles(full, files);
		else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
	}
	return files;
}

const sourceFiles = SCAN_DIRS.flatMap(d => collectFiles(path.join(rootDir, d)));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('Import integrity — sanity', () => {
	it('finds at least 5 source files to check', () => {
		assert.ok(sourceFiles.length >= 5,
			`Only ${sourceFiles.length} files found — check SCAN_DIRS`);
	});
});

describe('Import integrity — individual files', () => {
	for (const filePath of sourceFiles) {
		const relPath = path.relative(rootDir, filePath).replace(/\\/g, '/');

		if (EXCLUDED_FILES.has(relPath)) continue;

		it(`${relPath} — imports without error`, async () => {
			try {
				await import(`file://${filePath}`);
			} catch (err) {
				// Only flag broken imports / syntax — not missing runtime dependencies
				// (e.g. Discord token) that are expected in a CI environment.
				if (err.code === 'ERR_MODULE_NOT_FOUND' || err instanceof SyntaxError) {
					assert.fail(`${relPath} failed to import: [${err.code || 'SyntaxError'}] ${err.message}`);
				}
				// All other runtime errors (missing env, network) are tolerated here;
				// the file at least compiled and resolved its imports correctly.
			}
		});
	}
});
