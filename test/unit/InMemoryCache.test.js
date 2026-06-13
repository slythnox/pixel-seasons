/**
 * @file InMemoryCache.test.js
 * @description Unit tests for helpers/InMemoryCache.js
 *
 * Run:  node --test test/unit/InMemoryCache.test.js
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Direct file import — avoids the need to resolve #helpers/* alias in test context.
import { InMemoryCache, Cache } from '../../helpers/InMemoryCache.js';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Advance the clock by overriding Date.now for a single block. */
function fakeTime(offsetMs, fn) {
	const real = Date.now;
	Date.now = () => real() + offsetMs;
	try { return fn(); } finally { Date.now = real; }
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('InMemoryCache — basic CRUD', () => {
	let cache;

	beforeEach(() => {
		// sweepInterval=0 disables the background timer so tests don't leak handles.
		cache = new InMemoryCache(200, 0);
	});

	after(() => cache?.destroy());

	it('exports Cache as an alias for InMemoryCache', () => {
		assert.strictEqual(Cache, InMemoryCache);
	});

	it('set() stores a value and get() retrieves it', () => {
		cache.set('key', 'value');
		assert.strictEqual(cache.get('key'), 'value');
	});

	it('get() returns undefined for a missing key', () => {
		assert.strictEqual(cache.get('missing'), undefined);
	});

	it('has() returns true for a live entry', () => {
		cache.set('k', 1);
		assert.ok(cache.has('k'));
	});

	it('has() returns false for a missing key', () => {
		assert.ok(!cache.has('nope'));
	});

	it('size reflects the number of stored entries', () => {
		cache.set('a', 1);
		cache.set('b', 2);
		assert.strictEqual(cache.size, 2);
	});

	it('delete() removes a specific key', () => {
		cache.set('x', 42);
		const removed = cache.delete('x');
		assert.ok(removed);
		assert.strictEqual(cache.get('x'), undefined);
	});

	it('delete() returns false for a non-existent key', () => {
		assert.ok(!cache.delete('ghost'));
	});

	it('clear() removes all entries', () => {
		cache.set('a', 1).set('b', 2);
		cache.clear();
		assert.strictEqual(cache.size, 0);
	});

	it('set() returns this for chaining', () => {
		const result = cache.set('chain', true);
		assert.strictEqual(result, cache);
	});

	it('clear() returns this for chaining', () => {
		const result = cache.clear();
		assert.strictEqual(result, cache);
	});
});

describe('InMemoryCache — TTL expiry', () => {
	it('get() returns undefined after TTL expires', () => {
		const cache = new InMemoryCache(100, 0);
		cache.set('ttl', 'hello', 50);

		// Simulate time passing beyond the TTL.
		const expired = fakeTime(100, () => cache.get('ttl'));
		assert.strictEqual(expired, undefined);
		cache.destroy();
	});

	it('get() returns value before TTL expires', () => {
		const cache = new InMemoryCache(5000, 0);
		cache.set('live', 'yes', 5000);
		assert.strictEqual(cache.get('live'), 'yes');
		cache.destroy();
	});

	it('per-entry TTL override takes precedence over default TTL', () => {
		const cache = new InMemoryCache(10_000, 0); // default: 10s
		cache.set('short', 'x', 50);               // override: 50ms

		const expired = fakeTime(200, () => cache.get('short'));
		assert.strictEqual(expired, undefined);
		cache.destroy();
	});
});

describe('InMemoryCache — sweep()', () => {
	it('sweep() removes expired entries and returns count', () => {
		const cache = new InMemoryCache(50, 0);
		cache.set('a', 1, 50);
		cache.set('b', 2, 50);
		cache.set('c', 3, 9999);

		// Simulate both 'a' and 'b' expiring.
		const removed = fakeTime(200, () => cache.sweep());
		assert.strictEqual(removed, 2);
		assert.strictEqual(cache.size, 1);
		cache.destroy();
	});

	it('sweep() returns 0 when nothing has expired', () => {
		const cache = new InMemoryCache(5000, 0);
		cache.set('x', 1, 5000);
		assert.strictEqual(cache.sweep(), 0);
		cache.destroy();
	});
});

describe('InMemoryCache — deleteByPrefix / deleteBySuffix / deleteByPredicate', () => {
	let cache;

	beforeEach(() => { cache = new InMemoryCache(60_000, 0); });
	after(() => cache?.destroy());

	it('deleteByPrefix() removes all matching keys', () => {
		cache.set('user:123', 'a');
		cache.set('user:456', 'b');
		cache.set('guild:789', 'c');
		const removed = cache.deleteByPrefix('user:');
		assert.strictEqual(removed, 2);
		assert.ok(!cache.has('user:123'));
		assert.ok(!cache.has('user:456'));
		assert.ok(cache.has('guild:789'));
	});

	it('deleteBySuffix() removes all matching keys', () => {
		cache.set('prem:uid1:gid1', true);
		cache.set('prem:uid2:gid1', true);
		cache.set('prem:uid3:gid2', false);
		const removed = cache.deleteBySuffix(':gid1');
		assert.strictEqual(removed, 2);
		assert.ok(cache.has('prem:uid3:gid2'));
	});

	it('deleteByPredicate() removes entries matching the predicate', () => {
		cache.set('k1', 10);
		cache.set('k2', 20);
		cache.set('k3', 30);
		const removed = cache.deleteByPredicate((_key, value) => value > 15);
		assert.strictEqual(removed, 2);
		assert.ok(cache.has('k1'));
	});
});

describe('InMemoryCache — getOrSet()', () => {
	let cache;

	beforeEach(() => { cache = new InMemoryCache(60_000, 0); });
	after(() => cache?.destroy());

	it('calls fn on cache miss and stores the result', async () => {
		let calls = 0;
		const result = await cache.getOrSet('key', () => { calls++; return 42; });
		assert.strictEqual(result, 42);
		assert.strictEqual(calls, 1);
	});

	it('returns cached value on subsequent calls (fn NOT called again)', async () => {
		let calls = 0;
		await cache.getOrSet('key', () => { calls++; return 'cached'; });
		await cache.getOrSet('key', () => { calls++; return 'should-not-run'; });
		assert.strictEqual(calls, 1);
		assert.strictEqual(cache.get('key'), 'cached');
	});

	it('does NOT cache null (failed lookups)', async () => {
		let calls = 0;
		await cache.getOrSet('miss', () => { calls++; return null; });
		await cache.getOrSet('miss', () => { calls++; return null; });
		assert.strictEqual(calls, 2); // fn called each time because null not stored
	});

	it('does NOT cache undefined', async () => {
		let calls = 0;
		await cache.getOrSet('undef', () => { calls++; return undefined; });
		await cache.getOrSet('undef', () => { calls++; return undefined; });
		assert.strictEqual(calls, 2);
	});

	it('DOES cache false (valid "no premium" result)', async () => {
		let calls = 0;
		await cache.getOrSet('notprem', () => { calls++; return false; });
		const result = await cache.getOrSet('notprem', () => { calls++; return false; });
		assert.strictEqual(calls, 1);
		assert.strictEqual(result, false);
	});

	it('works with async fn', async () => {
		const result = await cache.getOrSet('async', async () => 'async-value');
		assert.strictEqual(result, 'async-value');
	});
});

describe('InMemoryCache — destroy()', () => {
	it('destroy() clears all entries', () => {
		const cache = new InMemoryCache(60_000, 0);
		cache.set('a', 1).set('b', 2);
		cache.destroy();
		assert.strictEqual(cache.size, 0);
	});

	it('destroy() stops the sweep timer (no error on double-destroy)', () => {
		const cache = new InMemoryCache(60_000, 100);
		assert.doesNotThrow(() => {
			cache.destroy();
			cache.destroy(); // double-destroy must be safe
		});
	});
});
