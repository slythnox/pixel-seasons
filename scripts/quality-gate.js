/**
 * @file quality-gate.js
 * @description Master quality gate — runs check:imports, check:syntax, and
 *              check:commands in sequence.  Exits 1 if any gate fails.
 *
 * Usage:  node scripts/quality-gate.js
 *         npm run quality-gate
 */

import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir   = path.resolve(__dirname, '..');

// ─── Gate definitions ─────────────────────────────────────────────────────────

const gates = [
	{
		name:    'Syntax Check',
		command: 'node --check main.js cluster.js',
		cwd:     rootDir,
	},
	{
		name:    'Import Integrity',
		command: 'node scripts/check-imports.js',
		cwd:     rootDir,
	},
	{
		name:    'Command Validation',
		command: 'node scripts/check-commands.js',
		cwd:     rootDir,
	},
];

// ─── Run gates ────────────────────────────────────────────────────────────────

let allPassed = true;
const results = [];

console.log('\n╔══════════════════════════════════════════╗');
console.log('║     Napster Music — Quality Gate Run     ║');
console.log('╚══════════════════════════════════════════╝\n');

for (const gate of gates) {
	console.log(`▶  Running: ${gate.name}`);
	console.log(`   Command: ${gate.command}\n`);

	try {
		execSync(gate.command, { cwd: gate.cwd, stdio: 'inherit' });
		results.push({ name: gate.name, status: '✅ PASS' });
		console.log(`\n✅ ${gate.name} passed.\n`);
	} catch {
		results.push({ name: gate.name, status: '❌ FAIL' });
		console.error(`\n❌ ${gate.name} FAILED.\n`);
		allPassed = false;
		// Continue running remaining gates to surface all issues at once.
	}
}

// ─── Final report ─────────────────────────────────────────────────────────────

console.log('\n══════════════════════════════════════════════');
console.log('  Quality Gate Summary');
console.log('══════════════════════════════════════════════');
for (const { name, status } of results) {
	console.log(`  ${status}  ${name}`);
}
console.log('══════════════════════════════════════════════\n');

if (!allPassed) {
	console.error('❌ Quality gate FAILED — fix the issues above before merging.\n');
	process.exit(1);
} else {
	console.log('✅ All quality gates passed.\n');
}
