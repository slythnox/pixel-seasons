/**
 * @file QueueController.js
 * @description Owns all queue mutations for a single Lavalink player.
 *
 * New in this version
 * -------------------
 * - `canAdd(count, userId, guildId)` — centralised queue-limit enforcement.
 *   Commands (Play.js) should call this before `addTracks` so the limit check
 *   lives in one place instead of being copy-pasted into every play variant.
 * - `size` and `isEmpty` getters for convenience.
 * - `bumpToTop(startPos, endPos)` — moved here from PlaybackController.
 * - Full JSDoc.
 */

import { config } from '#config/config';
import { db }     from '#store/StoreManager';
import { logger } from '#helpers/ConsoleLogger';

export class QueueController {
	/** @type {import('lavalink-client').Player} */
	player;

	/**
	 * @param {import('lavalink-client').Player} player - The Lavalink player instance.
	 */
	constructor(player) {
		this.player = player;
	}

	// ─── Read-only accessors ───────────────────────────────────────────────────

	/** @returns {import('lavalink-client').Track[]} Upcoming tracks. */
	get tracks() {
		return this.player.queue.tracks;
	}

	/** @returns {import('lavalink-client').Track[]} Previously played tracks. */
	get previous() {
		return this.player.queue.previous;
	}

	/** @returns {import('lavalink-client').Track|null} Currently playing track. */
	get current() {
		return this.player.queue.current;
	}

	/** @returns {number} Total duration of all queued tracks in milliseconds. */
	get totalDuration() {
		return this.player.queue.utils.totalDuration();
	}

	/** @returns {number} Number of upcoming tracks (corruption-safe). */
	get size() {
		return this._safeTrackArray().length;
	}

	/** @returns {boolean} `true` when there are no upcoming tracks. */
	get isEmpty() {
		return this._safeTrackArray().length === 0;
	}

	/**
	 * Returns `player.queue.tracks` as a valid Array.
	 * Resets to `[]` and warns if corrupted (e.g. after a Lavalink node crash).
	 * @returns {import('lavalink-client').Track[]}
	 */
	_safeTrackArray() {
		if (!Array.isArray(this.player.queue.tracks)) {
			logger.warn(
				'QueueController',
				`Corrupted tracks for guild ${this.player.guildId} — resetting to []`,
			);
			this.player.queue.tracks = [];
		}
		return this.player.queue.tracks;
	}


	// ─── Queue-limit enforcement ───────────────────────────────────────────────

	/**
	 * Checks whether `tracksToAdd` additional tracks can fit in the queue,
	 * respecting the free / premium per-guild limits.
	 *
	 * This is the single source of truth for queue limits — commands must NOT
	 * re-implement this check inline.
	 *
	 * @param {number} tracksToAdd - How many tracks the caller wants to add.
	 * @param {string} userId
	 * @param {string} guildId
	 * @returns {{
	 *   allowed:     boolean,   // false = queue is already full
	 *   canAddAll:   boolean,   // false = only a subset fits
	 *   limitedCount: number,   // actual number that can be added (≤ tracksToAdd)
	 *   availableSlots: number,
	 *   maxSongs:    number,
	 *   hasPremium:  boolean,
	 *   message?:    string,    // human-readable reason if !allowed
	 * }}
	 */
	canAdd(tracksToAdd, userId, guildId) {
		const premiumStatus = db.hasAnyPremium(userId, guildId);
		const maxSongs      = premiumStatus
			? (config.queue?.maxSongs?.premium ?? 200)
			: (config.queue?.maxSongs?.free    ?? 50);

		// Corruption guard: ensure tracks is always an array.
		const currentSize     = this._safeTrackArray().length;
		const availableSlots  = Math.max(0, maxSongs - currentSize);

		if (availableSlots <= 0) {
			return {
				allowed:       false,
				canAddAll:     false,
				limitedCount:  0,
				availableSlots: 0,
				maxSongs,
				hasPremium:    Boolean(premiumStatus),
				message:       premiumStatus
					? `Premium queue is full (${maxSongs} tracks maximum).`
					: `Free-tier queue is full (${maxSongs} tracks). Upgrade to premium for up to ${config.queue?.maxSongs?.premium ?? 200} tracks.`,
			};
		}

		const canAddAll    = tracksToAdd <= availableSlots;
		const limitedCount = canAddAll ? tracksToAdd : availableSlots;

		return {
			allowed:       true,
			canAddAll,
			limitedCount,
			availableSlots,
			maxSongs,
			hasPremium:    Boolean(premiumStatus),
		};
	}

	// ─── Mutation methods ──────────────────────────────────────────────────────

	/**
	 * Appends one or more tracks to the queue, optionally at a specific index.
	 *
	 * @param {import('lavalink-client').Track|import('lavalink-client').Track[]} trackOrTracks
	 * @param {number} [index] - Insertion index; omit to append.
	 */
	async add(trackOrTracks, index) {
		return this.player.queue.add(trackOrTracks, index);
	}

	/**
	 * Prepends one or more tracks so they play next.
	 *
	 * @param {import('lavalink-client').Track|import('lavalink-client').Track[]} trackOrTracks
	 */
	async addToTop(trackOrTracks) {
		const tracks = Array.isArray(trackOrTracks) ? trackOrTracks : [trackOrTracks];
		return this.player.queue.splice(0, 0, ...tracks);
	}

	/**
	 * Removes a range of tracks from the queue (inclusive, 0-indexed).
	 *
	 * @param {number} start
	 * @param {number} [end=start]
	 */
	async remove(start, end = start) {
		if (end < start) [start, end] = [end, start];
		return this.player.queue.splice(start, end - start + 1);
	}

	/**
	 * Moves a track from one queue position to another (0-indexed).
	 *
	 * @param {number} from
	 * @param {number} to
	 */
	async move(from, to) {
		const [track] = this.tracks.splice(from, 1);
		if (track) {
			this.tracks.splice(to, 0, track);
			await this.player.queue.utils.save();
		}
	}

	/** Shuffles the upcoming queue randomly. */
	async shuffle() {
		return this.player.queue.shuffle();
	}

	/**
	 * Removes all upcoming tracks from the queue.
	 *
	 * @returns {Promise<number>} The number of tracks removed.
	 */
	async clear() {
		const count = this.tracks.length;
		if (count > 0) await this.player.queue.splice(0, count);
		return count;
	}

	/**
	 * General-purpose splice on the underlying Lavalink queue.
	 *
	 * @param {number}   index
	 * @param {number}   amount
	 * @param {import('lavalink-client').Track[]} [tracks]
	 */
	async splice(index, amount, tracks) {
		return this.player.queue.splice(index, amount, tracks);
	}

	/** @returns {object} JSON representation of the current queue state. */
	toJSON() {
		return this.player.queue.utils.toJSON();
	}

	// ─── Higher-level operations ───────────────────────────────────────────────

	/**
	 * Moves a track or range of tracks to the front of the queue so they play
	 * next.  Positions are **1-indexed** (1 = next track).
	 *
	 * @param {number} startPos - Start position (1-indexed).
	 * @param {number} [endPos=startPos] - End position (1-indexed, inclusive).
	 * @returns {Promise<{
	 *   success:     boolean,
	 *   message?:    string,
	 *   isSingle?:   boolean,
	 *   trackCount?: number,
	 *   startPos?:   number,
	 *   endPos?:     number,
	 *   trackInfo?:  import('lavalink-client').Track|null,
	 *   queueLength?: number,
	 * }>}
	 */
	async bumpToTop(startPos, endPos = startPos) {
		const { tracks } = this.player.queue;

		if (tracks.length === 0) return { success: false, message: 'The queue is empty.' };

		const startIndex = startPos - 1;
		const endIndex   = endPos   - 1;

		if (startIndex < 0 || endIndex < 0) {
			return { success: false, message: 'Position must be greater than 0.' };
		}
		if (startIndex >= tracks.length || endIndex >= tracks.length) {
			return {
				success: false,
				message: `Position out of range. Queue has ${tracks.length} track${tracks.length !== 1 ? 's' : ''}.`,
			};
		}

		const isSingle = startPos === endPos;

		if (startIndex === 0 && endIndex === 0) {
			return {
				success: false,
				message: isSingle
					? `Track at position ${startPos} is already at the top.`
					: `Tracks ${startPos}–${endPos} are already at the top.`,
			};
		}

		const tracksToMove = tracks.slice(startIndex, endIndex + 1);
		// Remove in reverse order to avoid index shift.
		for (let i = endIndex; i >= startIndex; i--) tracks.splice(i, 1);
		tracks.unshift(...tracksToMove);

		await this.player.queue.utils.save();

		return {
			success:    true,
			isSingle,
			trackCount: tracksToMove.length,
			startPos,
			endPos,
			trackInfo:  isSingle ? tracksToMove[0] : null,
			queueLength: tracks.length,
		};
	}
}
