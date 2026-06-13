import { describe, it } from 'node:test';
import assert from 'node:assert';
import { SpotifyClient } from '#helpers/SpotifyClient';

describe('SpotifyClient Race Mitigation', () => {
	it('concurrently called getAccessToken should share the same promise and result in a single fetch', async () => {
		const client = new SpotifyClient();
		client.clientId = 'mock_id';
		client.clientSecret = 'mock_secret';

		let fetchCount = 0;
		const originalFetch = globalThis.fetch;

		globalThis.fetch = async (url, options) => {
			fetchCount++;
			// Simulate network delay
			await new Promise(resolve => setTimeout(resolve, 50));
			return {
				ok: true,
				status: 200,
				json: async () => ({
					access_token: 'mock_token',
					expires_in: 3600
				}),
				text: async () => '{"access_token":"mock_token","expires_in":3600}'
			};
		};

		try {
			// Trigger concurrent token requests
			const p1 = client.getAccessToken();
			const p2 = client.getAccessToken();
			const p3 = client.getAccessToken();

			const [t1, t2, t3] = await Promise.all([p1, p2, p3]);

			assert.strictEqual(t1, 'mock_token');
			assert.strictEqual(t2, 'mock_token');
			assert.strictEqual(t3, 'mock_token');
			assert.strictEqual(fetchCount, 1, 'Should have only called fetch once');
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});
