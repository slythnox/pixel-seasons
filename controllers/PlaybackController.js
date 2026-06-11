/**
 * @file PlaybackController.js
 * @description Per-command orchestration layer over a Lavalink player.
 *
 * Architecture
 * ------------
 *  PlaybackController (this file)
 *    │  owns player control: play, pause, skip, seek, volume, repeat …
 *    │  owns premium-status queries
 *    │
 *    ├─ QueueController          → queue mutations (add, remove, move, bumpToTop …)
 *    └─ utils/formatters.js   → pure formatting (duration, progress bar, mentions …)
 *
 * Commands receive a `PlaybackController` in their execution context when
 * `command.playerRequired` or `command.playingRequired` is true.  They should
 * call `pm.skip()`, `pm.pause()`, `pm.queue.bumpToTop()` etc. — never
 * reaching into the raw Lavalink player directly.
 *
 * Formatting methods (formatDuration, createProgressBar …) remain as thin
 * *instance* delegates so that existing commands that call `pm.formatDuration()`
 * continue to work without modification.  All logic lives in `utils/formatters.js`.
 */

import { config } from '#config/config';
import { db }     from '#store/StoreManager';
import { logger } from '#helpers/ConsoleLogger';
import {
	createSolidProgressBar,
	formatTrackDuration,
	getBestImage,
	getRequesterMention,
	isYouTubeTrack,
	parseTimeToMs,
} from '#helpers/StringFormatters';

import { QueueController } from './QueueController.js';

// ─── PlaybackController ────────────────────────────────────────────────────────────

export class PlaybackController {
	/** @type {import('lavalink-client').Player} */
	player;

	/** @type {QueueController} */
	queue;

	/** @type {string} */
	guildId;

	/**
	 * @param {import('lavalink-client').Player} player
	 * @throws {Error} When called without a valid player instance.
	 */
	constructor(player) {
		if (!player) throw new Error('PlaybackController requires a valid player instance.');

		this.player  = player;
		this.guildId = player.guildId;
		this.queue   = new QueueController(player);
	}

	// ─── Connection ────────────────────────────────────────────────────────────

	async connect()                        { await this.player.connect();                return this; }

	async disconnect(force = false)        { await this.player.disconnect(force);        return this; }

	async destroy(reason, disconnect = true) {
		await this.player.destroy(reason, disconnect);
		return this;
	}

	async changeNode(newNode, checkSources = true) {
		return this.player.changeNode(newNode, checkSources);
	}

	// NOTE: changeVoiceState() has been intentionally removed.
	// lavalink-client v2.x does not expose this method on the Player class.
	// Voice channel moves are handled transparently by the raw WebSocket
	// listener (raw.js) which forwards VOICE_STATE_UPDATE and
	// VOICE_SERVER_UPDATE packets to client.lavalink.sendRawData().
	// See: events/discord/music/Voicestate.js and events/discord/music/raw.js

	// ─── Playback control ──────────────────────────────────────────────────────

	/**
	 * Starts or resumes playback.  After calling `player.play()`, arms the
	 * 20-second stuck-track watchdog via `client.music.schedulePlayTimeout()`.
	 * The watchdog is cancelled automatically when `trackStart` fires.
	 *
	 * @param {object} [options] - Lavalink play options.
	 */
	async play(options = {}) {
		await this.player.play(options);
		// Arm stuck-track watchdog: if trackStart doesn't fire within 20 s,
		// the track is skipped automatically.  Access client via node manager.
		const client = this.player.client ?? this.player.node?.manager?.client;
		if (client?.music?.schedulePlayTimeout) {
			client.music.schedulePlayTimeout(this.player);
		}
		return this;
	}

	async pause()                          { await this.player.pause();                 return this; }

	async resume()                         { await this.player.resume();                return this; }

	async seek(positionMs)                 { await this.player.seek(positionMs);        return this; }

	/**
	 * Plays the most recent track from the history queue.
	 * @returns {Promise<boolean>} `true` on success, `false` when no previous track exists.
	 */
	async playPrevious() {
		const previousTrack = await this.player.queue.shiftPrevious();
		if (!previousTrack) {
			logger.warn('PlaybackController', `No previous track to play for guild ${this.guildId}.`);
			return false;
		}
		await this.player.play({ clientTrack: previousTrack });
		await this.player.queue.utils.save();
		return true;
	}

	/**
	 * Stops playback.  In 24/7 mode the player is kept alive but the queue
	 * is cleared so the user-facing 'queue cleared' confirmation is accurate.
	 * Also disables autoplay when it was active.
	 */
	async stop() {
		const is247 = this.is247ModeEnabled();

		if (!is247) {
			await this.player.destroy('Stop command', true);
			return;
		}

		// In 24/7 mode: keep connection alive but clear the queue.
		if (this.player.get('autoplayEnabled')) {
			this.player.set('autoplayEnabled', false);
		}

		// Clear queued tracks so the UI response is truthful.
		try {
			await this.player.queue.splice(0, this.player.queue.tracks.length);
		} catch {
			// queue.splice may not exist on older lavalink-client builds — safe to ignore.
		}

		await this.player.stopPlaying();
		return this;
	}

	/**
	 * Skips the current track, respecting repeat modes.
	 *
	 * @param {number} [amount=1] - Number of tracks to skip.
	 */
	async skip(amount) {
		const { player } = this;
		const currentDuration = player.queue.current?.info?.duration ?? 0;

		if (player.repeatMode === 'track' && currentDuration > 0) {
			// In track-repeat mode, seeking to the end triggers a natural skip.
			await player.seek(currentDuration);
		} else if (
			player.repeatMode === 'queue' &&
			player.queue.tracks.length === 0 &&
			currentDuration > 0
		) {
			await player.seek(currentDuration);
		} else if (this.queueSize > 0) {
			await player.skip(amount);
		} else {
			await this.stop();
		}

		return this;
	}

	// ─── Volume & repeat ───────────────────────────────────────────────────────

	async setVolume(volume)      { await this.player.setVolume(volume);     return this; }

	async setRepeatMode(mode)    { await this.player.setRepeatMode(mode);   return this; }

	// ─── Seek helpers ──────────────────────────────────────────────────────────

	/**
	 * Seeks forward by `amount` milliseconds (default 10 s).
	 * No-ops on live streams or when there is no current track.
	 *
	 * @param {number} [amount=10000]
	 * @returns {Promise<number|false>} New position in ms, or `false` on failure.
	 */
	async forward(amount = 10_000) {
		const track = this.currentTrack;
		if (!track || track.info.isStream) return false;

		const newPosition = Math.min(this.position + amount, track.info.duration);
		await this.seek(newPosition);
		return newPosition;
	}

	/**
	 * Seeks backward by `amount` milliseconds (default 10 s).
	 *
	 * @param {number} [amount=10000]
	 * @returns {Promise<number>} New position in ms.
	 */
	async rewind(amount = 10_000) {
		const newPosition = Math.max(this.position - amount, 0);
		await this.seek(newPosition);
		return newPosition;
	}

	/** Seeks back to the beginning of the current track. */
	async replay() {
		await this.seek(0);
		return true;
	}

	// ─── Queue delegation ──────────────────────────────────────────────────────
	// These methods keep their original names for backward compatibility.
	// They simply delegate to QueueController, which owns the actual logic.

	/** @param {import('lavalink-client').Track|import('lavalink-client').Track[]} tracks */
	async addTracks(tracks, position) {
		return position !== undefined && position !== null
			? this.queue.add(tracks, position)
			: this.queue.add(tracks);
	}

	async removeTrack(position)            { return this.queue.remove(position); }

	async moveTrack(from, to)              { return this.queue.move(from, to); }

	async shuffleQueue()                   { return this.queue.shuffle(); }

	/** Clears all upcoming tracks. @returns {Promise<number>} Tracks removed. */
	async clearQueue()                     { return this.queue.clear(); }

	/**
	 * Moves a track or range of tracks to the front of the queue.
	 * Positions are 1-indexed.
	 *
	 * @param {number} startPos
	 * @param {number} [endPos=startPos]
	 */
	async bumpToTop(startPos, endPos = startPos) {
		return this.queue.bumpToTop(startPos, endPos);
	}

	/** Returns the current track without side effects. */
	async grab() {
		return this.currentTrack ?? null;
	}

	// ─── Custom player data ────────────────────────────────────────────────────

	setData(key, value) { this.player.set(key, value); return this; }
	getData(key)        { return this.player.get(key); }
	toJSON()            { return this.player.toJSON(); }

	// ─── Read-only getters ─────────────────────────────────────────────────────

	get isConnected()      { return this.player.connected; }
	get isPlaying()        { return this.player.playing; }
	get isPaused()         { return this.player.paused; }
	get repeatMode()       { return this.player.repeatMode; }
	get currentTrack()     { return this.player.queue.current; }
	get position()         { return this.player.position; }
	get ping()             { return this.player.ping; }
	get volume()           { return this.player.volume; }
	get queueSize()        { return this.player.queue.tracks.length; }
	get previousTracks()   { return this.player.queue.previous; }
	get textChannelId()    { return this.player.textChannelId ?? null; }
	get voiceChannelId()   { return this.player.voiceChannelId ?? null; }
	get node()             { return this.player.node ?? null; }
	get hasCurrentTrack()  { return Boolean(this.player?.queue.current); }

	get isEmpty() {
		return this.queueSize === 0 && !this.currentTrack;
	}

	get isSeekable() {
		const track = this.currentTrack;
		return track ? track.info.isSeekable !== false && !track.info.isStream : false;
	}

	// ─── 24/7 mode ─────────────────────────────────────────────────────────────

	/**
	 * Returns `true` when 24/7 mode is enabled for this player's guild.
	 * Synchronous — the setting comes from SQLite, not an async source.
	 */
	is247ModeEnabled() {
		const settings = db.guild.get247Settings(this.guildId);
		return settings.enabled === true;
	}

	// ─── Premium ───────────────────────────────────────────────────────────────

	/**
	 * Returns the premium tier information for a guild/user pair.
	 *
	 * @param {string} guildId
	 * @param {string} userId
	 * @returns {{ hasPremium: boolean, type: 'premium'|'free', maxSongs: number }}
	 */
	getPremiumStatus(guildId, userId) {
		try {
			const premiumStatus = db.hasAnyPremium(userId, guildId);
			return {
				hasPremium: Boolean(premiumStatus),
				type:       premiumStatus ? premiumStatus.type : 'free',
				maxSongs:   premiumStatus
					? (config.queue?.maxSongs?.premium ?? 100)
					: (config.queue?.maxSongs?.free    ?? 25),
			};
		} catch (error) {
			logger.warn('PlaybackController', `Failed to get premium status: ${error.message}`);
			return { hasPremium: false, type: 'free', maxSongs: 25 };
		}
	}

	// ─── Formatting delegates (thin wrappers for backward-compat) ─────────────
	// All logic lives in utils/formatters.js.  Commands that call
	// `pm.formatDuration(ms)` still work without modification.
	// New code should import directly from '#helpers/StringFormatters'.

	/** @param {number} ms @returns {string} */
	formatDuration(ms) { return formatTrackDuration(ms); }

	/** @param {{ id: string }|unknown} requester @returns {string} */
	getRequesterMention(requester) { return getRequesterMention(requester); }

	/** @param {{ info: object }} track @returns {boolean} */
	isYouTubeSource(track) { return isYouTubeTrack(track); }

	/**
	 * @param {number} current
	 * @param {number} total
	 * @param {number} [length=15]
	 * @returns {string}
	 */
	createProgressBar(current, total, length = 15) {
		return createSolidProgressBar(current, total, length);
	}

	/**
	 * @param {Array<{ size: string, '#text': string }>|null} images
	 * @returns {string}
	 */
	getBestImage(images) {
		return getBestImage(images, config.assets?.defaultTrackArtwork ?? '');
	}

	/**
	 * @param {string} timeString
	 * @returns {number|null}
	 */
	parseTimeToMs(timeString) { return parseTimeToMs(timeString); }
}
