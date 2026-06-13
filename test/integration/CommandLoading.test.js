/**
 * @file CommandLoading.test.js
 * @description Integration tests — verifies every command file in modules/
 *              exports a valid default export with the required fields.
 *
 * Run:  node --test test/integration/CommandLoading.test.js
 *
 * What is checked per command file:
 *   ✓ Has a default export
 *   ✓ default.name  is a non-empty string
 *   ✓ default.description is a non-empty string
 *   ✓ default.execute is a function
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs   from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname  = path.dirname(fileURLToPath(import.meta.url));
const modulesDir = path.resolve(__dirname, '../../modules');

// ─── Collect all command files ────────────────────────────────────────────────

function collectFiles(dir, files = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			collectFiles(full, files);
		} else if (entry.isFile() && entry.name.endsWith('.js')) {
			files.push(full);
		}
	}
	return files;
}

const commandFiles = collectFiles(modulesDir);

// ─── Sanity guard ─────────────────────────────────────────────────────────────

describe('Command loading — sanity', () => {
	it('discovers at least one command file', () => {
		assert.ok(commandFiles.length > 0, `No .js files found under ${modulesDir}`);
	});
});

// ─── Per-file tests ──────────────────────────────────────────────────────────

describe('Command loading — all module files', () => {
	for (const filePath of commandFiles) {
		const label = path.relative(modulesDir, filePath).replace(/\\/g, '/');

		it(`${label} — has a valid default export`, async () => {
			let mod;
			try {
				mod = await import(`file://${filePath}`);
			} catch (err) {
				assert.fail(`Failed to import ${label}: ${err.message}`);
			}

			assert.ok(mod.default !== undefined && mod.default !== null,
				`${label} must have a default export`);

			const cmd = mod.default;

			assert.ok(typeof cmd.name === 'string' && cmd.name.trim().length > 0,
				`${label}: default.name must be a non-empty string (got ${JSON.stringify(cmd.name)})`);

			assert.ok(typeof cmd.description === 'string' && cmd.description.trim().length > 0,
				`${label}: default.description must be a non-empty string`);

			// Commands extend BaseCommand so execute() is always present (throws if not overridden).
			assert.ok(typeof cmd.execute === 'function',
				`${label}: default.execute must be a function`);
		});
	}
});
