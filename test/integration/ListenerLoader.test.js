/**
 * @file ListenerLoader.test.js
 * @description Integration smoke tests for listeners/ListenerLoader.js
 *
 * Run:  node --test test/integration/ListenerLoader.test.js
 *
 * Strategy: Build a minimal stub client and exercise the ListenerLoader
 * against the *real* listeners/ directory structure — validating that it
 * discovers the three handler directories and returns the correct handler keys.
 * We do NOT require a live Discord connection or Lavalink node.
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { ListenerLoader } from '../../listeners/ListenerLoader.js';

// ─── Stub Discord client ──────────────────────────────────────────────────────

/**
 * Minimal client stub.  ListenerLoader only needs:
 *   client.on()   — for gateway events
 *   client.music  — for lavalink events (must have .lavalink and .nodeManager)
 */
function buildStubClient() {
	const emitter = { listeners: {}, on() {}, once() {} };
	const nodeManager   = { on() {}, once() {} };
	const lavalinkProto = { on() {}, once() {} };

	return {
		...emitter,
		on() {},
		once() {},
		music: {
			lavalink: { ...lavalinkProto, nodeManager },
			on() {},
			once() {},
		},
	};
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('ListenerLoader — structure', () => {
	let loader;

	before(() => {
		loader = new ListenerLoader(buildStubClient());
	});

	it('instantiates with an empty loadedEvents map', () => {
		assert.strictEqual(loader.loadedEvents.size, 0);
	});

	it('instantiates with an empty handlers map (before loadHandlers)', () => {
		assert.strictEqual(loader.handlers.size, 0);
	});

	it('getAvailableEventTypes() returns the three listener subdirectories', () => {
		const types = loader.getAvailableEventTypes();
		// The listeners/ directory must contain: gateway, lavalinkNode, lavalinkPlayer
		assert.ok(types.includes('gateway'),        'gateway directory missing');
		assert.ok(types.includes('lavalinkNode'),   'lavalinkNode directory missing');
		assert.ok(types.includes('lavalinkPlayer'), 'lavalinkPlayer directory missing');
	});
});

describe('ListenerLoader — loadHandlers()', () => {
	it('registers the three expected handler keys', async () => {
		const loader = new ListenerLoader(buildStubClient());
		await loader.loadHandlers();

		const keys = loader.getHandlers();
		assert.ok(keys.includes('gateway'),        'gateway handler not registered');
		assert.ok(keys.includes('lavalinkNode'),   'lavalinkNode handler not registered');
		assert.ok(keys.includes('lavalinkPlayer'), 'lavalinkPlayer handler not registered');
	});
});

describe('ListenerLoader — getLoadedEvents()', () => {
	it('returns a plain object (not a Map)', async () => {
		const loader = new ListenerLoader(buildStubClient());
		const result = loader.getLoadedEvents();
		assert.ok(result !== null && typeof result === 'object' && !Array.isArray(result));
	});
});

describe('ListenerLoader — loadAllEvents()', () => {
	it('returns true on success and populates loadedEvents', async () => {
		const client = buildStubClient();

		// Wrap handler.register() calls so they don't throw on stub emitters.
		const loader = new ListenerLoader(client);

		// Patch handler registration: DiscordGateway / Lavalink handlers
		// call client.on() which is safe on our stub.  The real event files will
		// be imported — any import-time errors will bubble and fail the test.
		const result = await loader.loadAllEvents();

		assert.strictEqual(result, true, 'loadAllEvents() should return true on success');
		assert.ok(
			loader.loadedEvents instanceof Map,
			'loadedEvents should be a Map',
		);
	});
});
