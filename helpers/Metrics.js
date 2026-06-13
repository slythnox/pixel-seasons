import { logger } from '#helpers/ConsoleLogger';

class MetricsRegistry {
	constructor() {
		this.counters = new Map();
		this.latencies = new Map();
	}

	increment(metricName, labels = {}) {
		const key = this._getKey(metricName, labels);
		this.counters.set(key, (this.counters.get(key) || 0) + 1);
	}

	recordLatency(metricName, durationMs, labels = {}) {
		const key = this._getKey(metricName, labels);
		if (!this.latencies.has(key)) {
			this.latencies.set(key, { count: 0, sum: 0, max: 0, min: Infinity });
		}
		const stats = this.latencies.get(key);
		stats.count++;
		stats.sum += durationMs;
		stats.max = Math.max(stats.max, durationMs);
		stats.min = Math.min(stats.min, durationMs);
	}

	getMetrics() {
		const metrics = {};
		for (const [key, val] of this.counters.entries()) {
			metrics[key] = { type: 'counter', value: val };
		}
		for (const [key, val] of this.latencies.entries()) {
			metrics[key] = {
				type: 'latency',
				count: val.count,
				avg: val.count > 0 ? parseFloat((val.sum / val.count).toFixed(2)) : 0,
				max: val.max,
				min: val.min === Infinity ? 0 : val.min,
			};
		}
		return metrics;
	}

	reset() {
		this.counters.clear();
		this.latencies.clear();
	}

	_getKey(name, labels) {
		if (Object.keys(labels).length === 0) return name;
		const labelStr = Object.entries(labels)
			.sort((a, b) => a[0].localeCompare(b[0]))
			.map(([k, v]) => `${k}="${v}"`)
			.join(',');
		return `${name}{${labelStr}}`;
	}
}

export const metrics = new MetricsRegistry();
