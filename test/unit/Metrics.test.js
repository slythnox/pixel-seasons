import { describe, it } from 'node:test';
import assert from 'node:assert';
import { metrics } from '#helpers/Metrics';

describe('MetricsRegistry', () => {
	it('increments counters correctly', () => {
		metrics.reset();
		metrics.increment('test_counter', { label1: 'val1', label2: 'val2' });
		metrics.increment('test_counter', { label1: 'val1', label2: 'val2' });
		metrics.increment('test_counter', { label2: 'val2', label1: 'val1' }); // labels sorted internally
		metrics.increment('another_counter');

		const currentMetrics = metrics.getMetrics();
		assert.strictEqual(currentMetrics['test_counter{label1="val1",label2="val2"}']?.value, 3);
		assert.strictEqual(currentMetrics['another_counter']?.value, 1);
	});

	it('records latencies correctly', () => {
		metrics.reset();
		metrics.recordLatency('test_latency', 10, { op: 'get' });
		metrics.recordLatency('test_latency', 20, { op: 'get' });
		metrics.recordLatency('test_latency', 30, { op: 'get' });

		const currentMetrics = metrics.getMetrics();
		const stats = currentMetrics['test_latency{op="get"}'];
		assert.ok(stats);
		assert.strictEqual(stats.type, 'latency');
		assert.strictEqual(stats.count, 3);
		assert.strictEqual(stats.avg, 20);
		assert.strictEqual(stats.max, 30);
		assert.strictEqual(stats.min, 10);
	});

	it('resets maps cleanly', () => {
		metrics.reset();
		metrics.increment('test_counter');
		metrics.recordLatency('test_latency', 100);
		assert.ok(Object.keys(metrics.getMetrics()).length > 0);

		metrics.reset();
		assert.strictEqual(Object.keys(metrics.getMetrics()).length, 0);
	});
});
