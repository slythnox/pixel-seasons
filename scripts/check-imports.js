/**
 * @file check-imports.js
 * @description CI quality gate — attempts to import every source file and
 *              exits 1 if any ERR_MODULE_NOT_FOUND or SyntaxError is found.
 *
 * Usage:  node scripts/check-imports.js
 */

import fs   from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, '..');

// ─── Files excluded from the sweep ───────────────────────────────────────────
// These open I/O at import time (DB connections, write streams) and are
// covered by dedicated unit tests instead.

const EXCLUDED = new Set([
	'store/StoreManager.js',
	'store/SqliteStore.js',
	'store/StoreWorker.js',
	'store/schema/GuildSchema.js',
	'store/schema/UserSchema.js',
	'store/schema/PremiumSchema.js',
	'store/schema/ScoresSchema.js',
	'helpers/ConsoleLogger.js',
	'helpers/GuardCaches.js',
	'main.js',
	'cluster.js',
]);

const SCAN_DIRS = ['helpers', 'controllers', 'engine', 'config', 'listeners'];

// ─── File collection ──────────────────────────────────────────────────────────

function collectFiles(dir, files = []) {
	if (!fs.existsSync(dir)) return files;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) collectFiles(full, files);
		else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
	}
	return files;
}

const files = SCAN_DIRS.flatMap(d => collectFiles(path.join(rootDir, d)));

// ─── Check each file ─────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const failures = [];

console.log(`\n[check:imports] Scanning ${files.length} files…\n`);

for (const filePath of files) {
	const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
	if (EXCLUDED.has(rel)) {
		console.log(`  ⏭  ${rel} (excluded)`);
		continue;
	}

	try {
		await import(`file://${filePath}`);
		console.log(`  ✓  ${rel}`);
		passed++;
	} catch (err) {
		if (err.code === 'ERR_MODULE_NOT_FOUND' || err instanceof SyntaxError) {
			console.error(`  ✗  ${rel} — ${err.code ?? 'SyntaxError'}: ${err.message}`);
			failures.push({ rel, err });
			failed++;
		} else {
			// Runtime error (missing env vars, network) — import itself succeeded.
			console.log(`  ✓  ${rel} (runtime-only error: ${err.code ?? err.message})`);
			passed++;
		}
	}
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log(`\n[check:imports] Results: ${passed} passed, ${failed} failed\n`);

if (failed > 0) {
	console.error('[check:imports] ❌ FAILED — the following files have broken imports:\n');
	for (const { rel, err } of failures) {
		console.error(`  • ${rel}\n    ${err.message}\n`);
	}
	process.exit(1);
} else {
	console.log('[check:imports] ✅ All imports resolved successfully.\n');
}
