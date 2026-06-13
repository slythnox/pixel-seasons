/**
 * @file check-commands.js
 * @description CI quality gate — loads every command in modules/ and verifies
 *              it has the required fields: name, description, execute.
 *              Exits 1 if any command fails to load or is missing required fields.
 *
 * Usage:  node scripts/check-commands.js
 */

import fs   from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const modulesDir = path.resolve(__dirname, '../modules');

// ─── File collection ──────────────────────────────────────────────────────────

function collectFiles(dir, files = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) collectFiles(full, files);
		else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
	}
	return files;
}

const commandFiles = collectFiles(modulesDir);
console.log(`\n[check:commands] Checking ${commandFiles.length} command files…\n`);

// ─── Validate each command ────────────────────────────────────────────────────

let passed  = 0;
let failed  = 0;
const issues = [];

for (const filePath of commandFiles) {
	const rel = path.relative(modulesDir, filePath).replace(/\\/g, '/');

	try {
		const mod = await import(`file://${filePath}`);

		if (!mod.default) {
			issues.push({ rel, reason: 'No default export' });
			console.error(`  ✗  ${rel} — no default export`);
			failed++;
			continue;
		}

		const cmd = mod.default;
		const errs = [];

		if (typeof cmd.name !== 'string' || !cmd.name.trim()) {
			errs.push('name is missing or empty');
		}
		if (typeof cmd.description !== 'string' || !cmd.description.trim()) {
			errs.push('description is missing or empty');
		}
		if (typeof cmd.execute !== 'function') {
			errs.push('execute() is not a function');
		}

		if (errs.length > 0) {
			const reason = errs.join('; ');
			issues.push({ rel, reason });
			console.error(`  ✗  ${rel} — ${reason}`);
			failed++;
		} else {
			console.log(`  ✓  ${rel} (/${cmd.name})`);
			passed++;
		}
	} catch (err) {
		issues.push({ rel, reason: err.message });
		console.error(`  ✗  ${rel} — IMPORT ERROR: ${err.message}`);
		failed++;
	}
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log(`\n[check:commands] Results: ${passed} passed, ${failed} failed\n`);

if (failed > 0) {
	console.error('[check:commands] ❌ FAILED — the following commands have issues:\n');
	for (const { rel, reason } of issues) {
		console.error(`  • ${rel}: ${reason}`);
	}
	process.exit(1);
} else {
	console.log(`[check:commands] ✅ All ${passed} commands are valid.\n`);
}
