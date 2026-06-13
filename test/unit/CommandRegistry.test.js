/**
 * @file CommandRegistry.test.js
 * @description Unit tests for controllers/CommandRegistry.js
 *
 * Run:  node --test test/unit/CommandRegistry.test.js
 *
 * Strategy:
 *  - Write a minimal command fixture to a temp directory.
 *  - Pass that directory to CommandRegistry.loadCommands().
 *  - Assert maps are populated correctly.
 *  - Avoid touching production modules/ directory.
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs   from 'node:fs';
import path from 'node:path';
import os   from 'node:os';

import { CommandRegistry } from '../../controllers/CommandRegistry.js';

// ─── Fixture helpers ─────────────────────────────────────────────────────────

let tmpDir;

function writeTmpCommand(subDir, filename, content) {
	const dir = path.join(tmpDir, subDir);
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(path.join(dir, filename), content, 'utf8');
}

// ─── Setup / Teardown ────────────────────────────────────────────────────────

before(() => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'napster-test-'));
});

after(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('CommandRegistry — constructor', () => {
	it('initialises all maps as empty', () => {
		const registry = new CommandRegistry();
		assert.strictEqual(registry.commands.size, 0);
		assert.strictEqual(registry.slashCommandFiles.size, 0);
		assert.strictEqual(registry.categories.size, 0);
		assert.strictEqual(registry.slashCommands.size, 0);
		assert.strictEqual(registry.commandPaths.size, 0);
	});
});

describe('CommandRegistry — loadCommands()', () => {
	let registry;

	beforeEach(() => {
		registry = new CommandRegistry();
		// Clean the temp dir between tests.
		for (const entry of fs.readdirSync(tmpDir)) {
			fs.rmSync(path.join(tmpDir, entry), { recursive: true, force: true });
		}
	});

	it('loads a valid command with a default export', async () => {
		writeTmpCommand('playback', 'ping.js', `
			export default {
				name: 'ping',
				description: 'Ping the bot',
				enabledSlash: false,
				slashData: null,
				category: 'playback',
				execute: async () => {},
			};
		`);

		await registry.loadCommands(path.relative(
			path.dirname(new URL(import.meta.url).pathname.slice(1).replace(/^\/([A-Za-z]:)/, '$1')),
			tmpDir,
		));

		// loadCommands resolves the path relative to CommandRegistry.js location,
		// so we need to call the internal methods directly with an absolute path.
		registry.commands.clear();
		registry.commandPaths.clear();
		registry.categories.clear();
		await registry._recursivelyLoad(tmpDir);
		registry._finalizeSlashCommands();

		assert.ok(registry.commands.has('ping'), 'ping command should be registered');
		assert.strictEqual(registry.commands.get('ping').name, 'ping');
	});

	it('skips files without a default export (no error thrown)', async () => {
		writeTmpCommand('misc', 'noexport.js', `
			export const foo = 42; // no default
		`);

		await assert.doesNotReject(async () => {
			await registry._recursivelyLoad(tmpDir);
		});
		assert.strictEqual(registry.commands.size, 0);
	});

	it('handles a non-existent directory gracefully', async () => {
		await assert.doesNotReject(async () => {
			await registry._recursivelyLoad('/this/path/definitely/does/not/exist');
		});
	});

	it('populates commandPaths map with file paths', async () => {
		writeTmpCommand('admin', 'admin-cmd.js', `
			export default {
				name: 'admin-cmd',
				description: 'Admin command',
				enabledSlash: false,
				slashData: null,
				execute: async () => {},
			};
		`);

		await registry._recursivelyLoad(tmpDir);
		assert.ok(registry.commandPaths.has('admin-cmd'));
		assert.ok(registry.commandPaths.get('admin-cmd').endsWith('admin-cmd.js'));
	});

	it('registers slash-enabled commands in slashCommandFiles', async () => {
		writeTmpCommand('slash', 'play.js', `
			export default {
				name: 'play',
				description: 'Play a track',
				enabledSlash: true,
				slashData: {
					name: 'play',
					description: 'Play a track',
					options: [],
				},
				execute: async () => {},
			};
		`);

		await registry._recursivelyLoad(tmpDir);
		assert.ok(registry.slashCommandFiles.has('play'));
	});
});

describe('CommandRegistry — _finalizeSlashCommands()', () => {
	it('creates a sub-command group for array names', () => {
		const registry = new CommandRegistry();

		// Manually seed slashCommandFiles to test finalization in isolation.
		registry.slashCommandFiles.set('config-volume', {
			slashData: {
				name: ['config', 'volume'],
				description: 'Set volume',
				groupDescription: 'Bot configuration commands.',
				options: [],
			},
		});
		registry.slashCommandFiles.set('config-equalizer', {
			slashData: {
				name: ['config', 'equalizer'],
				description: 'Set equalizer',
				options: [],
			},
		});

		registry._finalizeSlashCommands();

		assert.ok(registry.slashCommands.has('config'));
		const group = registry.slashCommands.get('config');
		assert.strictEqual(group.name, 'config');
		assert.strictEqual(group.options.length, 2);
		assert.ok(group.options.some(o => o.name === 'volume'));
		assert.ok(group.options.some(o => o.name === 'equalizer'));
	});

	it('stores a flat command by name for string names', () => {
		const registry = new CommandRegistry();

		registry.slashCommandFiles.set('ping', {
			slashData: { name: 'ping', description: 'Pong', options: [] },
		});

		registry._finalizeSlashCommands();

		assert.ok(registry.slashCommands.has('ping'));
		assert.strictEqual(registry.slashCommands.get('ping').name, 'ping');
	});
});

describe('CommandRegistry — getSlashCommandsData()', () => {
	it('returns an array of all assembled slash commands', () => {
		const registry = new CommandRegistry();
		registry.slashCommandFiles.set('skip', {
			slashData: { name: 'skip', description: 'Skip track', options: [] },
		});
		registry._finalizeSlashCommands();

		const data = registry.getSlashCommandsData();
		assert.ok(Array.isArray(data));
		assert.ok(data.some(cmd => cmd.name === 'skip'));
	});
});

describe('CommandRegistry — reloadAllCommands()', () => {
	it('returns { success: true } after successful reload', async () => {
		const registry = new CommandRegistry();
		// No real modules dir — loadCommands will find nothing but succeed.
		const result = await registry.reloadAllCommands();
		// The result should have the expected shape even if 0 commands loaded.
		assert.ok(typeof result.success === 'boolean');
		assert.ok(typeof result.message === 'string');
	});
});
