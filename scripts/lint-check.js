/**
 * @file lint-check.js
 * @description Lightweight syntax linter — runs `node --check` over every
 *              .js file in the project (excluding node_modules and test/).
 *              No external linter dependency required.
 *
 * Usage:  node scripts/lint-check.js
 *
 * For richer linting (style, unused vars, etc.) install and configure ESLint
 * or Biome — see CONTRIBUTING.md.
 */

import { execFileSync } from 'node:child_process';
import fs   from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, '..');

const EXCLUDED_DIRS = new Set(['node_modules', '.git', 'logs', 'test', 'scripts']);

// ─── Collect files ────────────────────────────────────────────────────────────

function collectFiles(dir, files = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (EXCLUDED_DIRS.has(entry.name)) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) collectFiles(full, files);
		else if (entry.isFile() && entry.name.endsWith('.js')) files.push(full);
	}
	return files;
}

const files = collectFiles(rootDir);
console.log(`\n[lint] Syntax-checking ${files.length} files…\n`);

// ─── Check each file ─────────────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const failures = [];

for (const filePath of files) {
	const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
	try {
		execFileSync(process.execPath, ['--check', filePath], { stdio: 'pipe' });
		passed++;
	} catch (err) {
		const msg = (err.stderr?.toString() || err.stdout?.toString() || err.message).trim();
		console.error(`  ✗  ${rel}\n     ${msg}\n`);
		failures.push({ rel, msg });
		failed++;
	}
}

// ─── Summary ─────────────────────────────────────────────────────────────────

console.log(`\n[lint] Results: ${passed} passed, ${failed} failed\n`);

if (failed > 0) {
	console.error('[lint] ❌ Syntax errors found — fix them before committing.\n');
	process.exit(1);
} else {
	console.log(`[lint] ✅ All ${passed} files are syntactically valid.\n`);
}
