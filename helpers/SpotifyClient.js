import { config } from '#config/config';
import { logger } from '#helpers/ConsoleLogger';
import { Cache }  from '#helpers/InMemoryCache';
import { fetchJson } from '#helpers/FetchWithTimeout';
import { metrics }   from '#helpers/Metrics';

/** Short-term cache for Lavalink search results keyed on the query string. */
const searchCache = new Cache(60_000); // 60-second TTL


export class SpotifyClient {
	constructor() {
		this.baseUrl = 'https://api.spotify.com/v1';
		this.clientId = config.spotify.clientId;
		this.clientSecret = config.spotify.clientSecret;
		this.accessToken = null;
		this.tokenExpiry = 0;
	}

	async getAccessToken() {
		try {
			if (this.accessToken && Date.now() < this.tokenExpiry) {
				return this.accessToken;
			}

			if (this._tokenRefreshPromise) {
				return this._tokenRefreshPromise;
			}

			this._tokenRefreshPromise = (async () => {
				try {
					if (!this.clientId || !this.clientSecret) {
						logger.error(
							'SpotifyClient',
							'Spotify credentials not configured',
						);
						return null;
					}

					const tokenEndpoint = 'https://accounts.spotify.com/api/token';
					const authString = Buffer.from(
						`${this.clientId}:${this.clientSecret}`,
					).toString('base64');

					const data = await fetchJson(tokenEndpoint, {
						method: 'POST',
						headers: {
							Authorization: `Basic ${authString}`,
							'Content-Type': 'application/x-www-form-urlencoded',
						},
						body: 'grant_type=client_credentials',
						timeoutMs: 8_000,
						retries: 1,
						logger,
					});

					if (data.access_token) {
						this.accessToken = data.access_token;
						this.tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
						return this.accessToken;
					}

					logger.error('SpotifyClient', `Failed to get access token: ${data.error_description || data.error || 'Unknown error'}`, data);
					return null;
				} catch (error) {
					logger.error('SpotifyClient', 'Error getting access token', error);
					return null;
				} finally {
					this._tokenRefreshPromise = null;
				}
			})();

			return this._tokenRefreshPromise;
		} catch (error) {
			logger.error('SpotifyClient', 'Error in getAccessToken wrapper', error);
			return null;
		}
	}

	async apiRequest(endpoint, method = 'GET') {
		const start = Date.now();
		// Strip query params and long alphanumeric IDs to prevent high metric label cardinality
		const cleanEndpoint = endpoint.split('?')[0].replace(/\/[a-zA-Z0-9]{15,}/g, '/:id');
		try {
			const token = await this.getAccessToken();
			if (!token) {
				metrics.increment('spotify_api_error_total', { endpoint: cleanEndpoint, reason: 'no_token' });
				return null;
			}

			const res = await fetchJson(`${this.baseUrl}${endpoint}`, {
				method,
				headers: {
					Authorization: `Bearer ${token}`,
				},
				timeoutMs: 8_000,
				retries: 1,
				logger,
			});
			const duration = Date.now() - start;
			metrics.increment('spotify_api_request_total', { endpoint: cleanEndpoint });
			metrics.recordLatency('spotify_api_request_duration_ms', duration, { endpoint: cleanEndpoint });
			return res;
		} catch (error) {
			const duration = Date.now() - start;
			metrics.increment('spotify_api_error_total', { endpoint: cleanEndpoint, reason: 'request_failed' });
			metrics.recordLatency('spotify_api_request_duration_ms', duration, { endpoint: cleanEndpoint });
			logger.error(
				'SpotifyClient',
				`API request error: ${endpoint}`,
				error,
			);
			return null;
		}
	}

	parseSpotifyUrl(url) {
		try {
			const patterns = {
				playlist: /spotify\.com\/playlist\/([\dA-Za-z]+)/,
				user: /spotify\.com\/user\/([\dA-Za-z]+)/,
				track: /spotify\.com\/track\/([\dA-Za-z]+)/,
				album: /spotify\.com\/album\/([\dA-Za-z]+)/,
			};

			for (const [type, pattern] of Object.entries(patterns)) {
				const match = url.match(pattern);
				if (match) {
					return { id: match[1], type };
				}
			}

			return null;
		} catch (error) {
			logger.error('SpotifyClient', 'Error parsing Spotify URL', error);
			return null;
		}
	}

	async fetchUserData(profileUrl) {
		try {
			const parsed = this.parseSpotifyUrl(profileUrl);
			if (!parsed || parsed.type !== 'user') return null;

			const data = await this.apiRequest(`/users/${parsed.id}`);
			if (!data) return null;

			return {
				id: data.id,
				displayName: data.display_name || data.id,
				url: data.external_urls?.spotify || profileUrl,
				images: data.images || [],
			};
		} catch (error) {
			logger.error('SpotifyClient', 'Error fetching user data', error);
			return null;
		}
	}

	async fetchUserPlaylists(profileUrl) {
		try {
			const parsed = this.parseSpotifyUrl(profileUrl);
			if (!parsed || parsed.type !== 'user') return null;

			const userData = await this.fetchUserData(profileUrl);
			if (!userData) return null;

			const data = await this.apiRequest(
				`/users/${parsed.id}/playlists?limit=50`,
			);
			if (!data?.items) return null;

			return data.items
				.filter(
					playlist => playlist.public && playlist.tracks?.total > 0,
				)
				.map(playlist => ({
					id: playlist.id,
					name: playlist.name,
					url: playlist.external_urls?.spotify,
					coverUrl: playlist.images?.[0]?.url,
					trackCount: playlist.tracks?.total || 0,
					owner: playlist.owner?.display_name || playlist.owner?.id,
				}));
		} catch (error) {
			logger.error(
				'SpotifyClient',
				'Error fetching user playlists',
				error,
			);
			return null;
		}
	}

	async fetchPlaylistTracks(playlistId, limit = 100) {
		try {
			const tracks = [];
			let offset = 0;
			const maxPerRequest = 50;

			while (tracks.length < limit) {
				const data = await this.apiRequest(
					`/playlists/${playlistId}/tracks?limit=${maxPerRequest}&offset=${offset}`,
				);

				if (!data?.items?.length) break;

				const processedTracks = data.items
					.filter(item => item.track && !item.track.is_local)
					.map(item => ({
						name: item.track.name,
						artist: item.track.artists
							.map(artist => artist.name)
							.join(', '),
						album: item.track.album?.name,
						duration: item.track.duration_ms,
						url: item.track.external_urls?.spotify,
						albumCoverUrl: item.track.album?.images?.[0]?.url,
						uri: item.track.uri,
					}));

				tracks.push(...processedTracks);
				offset += maxPerRequest;

				if (data.items.length < maxPerRequest) break;
			}

			return tracks.slice(0, limit);
		} catch (error) {
			logger.error(
				'SpotifyClient',
				'Error fetching playlist tracks',
				error,
			);
			return null;
		}
	}

	async searchArtists(query, limit = 6) {
		try {
			const data = await this.apiRequest(
				`/search?q=${encodeURIComponent(
					query,
				)}&type=artist&limit=${limit}`,
			);

			if (!data?.artists?.items) return [];

			return data.artists.items.map(artist => ({
				name: artist.name,
				url: artist.external_urls?.spotify || '',
				image: artist.images?.[0]?.url || '',
				followers: artist.followers?.total || 0,
				genres: artist.genres || [],
				popularity: artist.popularity || 0,
			}));
		} catch (error) {
			logger.error('SpotifyClient', 'Error searching artists', error);
			return [];
		}
	}

	async searchAlbums(query, limit = 6) {
		try {
			const data = await this.apiRequest(
				`/search?q=${encodeURIComponent(
					query,
				)}&type=album&limit=${limit}`,
			);

			if (!data?.albums?.items) return [];

			return data.albums.items.map(album => ({
				name: album.name,
				url: album.external_urls?.spotify || '',
				image: album.images?.[0]?.url || '',
				artists: album.artists || [],
				release_date: album.release_date || '',
				total_tracks: album.total_tracks || 0,
				album_type: album.album_type || '',
			}));
		} catch (error) {
			logger.error('SpotifyClient', 'Error searching albums', error);
			return [];
		}
	}

	async searchPlaylists(query, limit = 6) {
		try {
			const data = await this.apiRequest(
				`/search?q=${encodeURIComponent(
					query,
				)}&type=playlist&limit=${limit}`,
			);

			if (!data?.playlists?.items) return [];

			return data.playlists.items.map(playlist => ({
				name: playlist.name,
				url: playlist.external_urls?.spotify || '',
				image: playlist.images?.[0]?.url || '',
				owner: playlist.owner || {},
				description: playlist.description || '',
				total_tracks: playlist.tracks?.total || 0,
				public: playlist.public || false,
			}));
		} catch (error) {
			logger.error('SpotifyClient', 'Error searching playlists', error);
			return [];
		}
	}

	async searchTrack(client, query, requester) {
		try {
			if (!client?.music?.lavalink) {
				logger.error('SpotifyClient', 'Music client not available');
				return null;
			}

			// Check cache first — Spotify search results are stable enough
			// for a 60-second window and this avoids hammering the API on
			// repeated identical queries (e.g. autocomplete, autoplay).
			const cacheKey = `sp:${query}`;
			const cached   = searchCache.get(cacheKey);
			if (cached !== undefined) return cached;

			const result = await client.music.search(query, {
				source:    'spsearch',
				requester,
			});

			const track = result?.tracks?.[0] ?? null;
			// Cache even null to avoid refetching a known-empty query.
			searchCache.set(cacheKey, track);
			return track;
		} catch (error) {
			logger.error('SpotifyClient', 'Error searching for track', error);
			return null;
		}
	}
}

export const spotifyManager = new SpotifyClient();
