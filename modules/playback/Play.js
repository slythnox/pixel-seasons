import { Command } from '#engine/BaseCommand';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
} from 'discord.js';

import { PlaybackController } from '#controllers/PlaybackController';
import { QueueController } from '#controllers/QueueController';

import { logger } from '#helpers/ConsoleLogger';

import {
	buildTrackCard,
	buildErrorCard,
	buildLoadingCard,
	buildSuccessCard,
	buildPremiumCard,
} from '#helpers/ConsoleUI';

import { formatTrackDuration } from '#helpers/StringFormatters';

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function truncate(str, max) {
	if (!str) return 'Unknown';
	return str.length > max
		? str.slice(0, max - 3) + '...'
		: str;
}

function isUrl(string) {
	try {
		new URL(string);
		return true;
	} catch {
		return false;
	}
}

function normalizeSource(source) {
	const map = {
		yt: 'ytsearch',
		youtube: 'ytsearch',

		sp: 'spsearch',
		spotify: 'spsearch',

		am: 'amsearch',
		apple: 'amsearch',

		sc: 'scsearch',
		soundcloud: 'scsearch',

		dz: 'dzsearch',
		deezer: 'dzsearch',

		js: 'jssearch',
		jiosaavn: 'jssearch',
		saavn: 'jssearch',
	};

	return map[source?.toLowerCase()] || 'ytsearch';
}

// ─────────────────────────────────────────────────────────────
// Queue Buttons
// ─────────────────────────────────────────────────────────────

function buildQueueActionButtons(trackIndex, guildId) {
	return new ActionRowBuilder().addComponents(
		new ButtonBuilder()
			.setCustomId(`play_now_${trackIndex}_${guildId}`)
			.setLabel('Play Now')
			.setStyle(ButtonStyle.Primary),

		new ButtonBuilder()
			.setCustomId(`play_next_${trackIndex}_${guildId}`)
			.setLabel('Play Next')
			.setStyle(ButtonStyle.Secondary),

		new ButtonBuilder()
			.setCustomId(`remove_track_${trackIndex}_${guildId}`)
			.setLabel('Remove')
			.setStyle(ButtonStyle.Danger),
	);
}

// ─────────────────────────────────────────────────────────────
// Play Command
// ─────────────────────────────────────────────────────────────

class PlayCommand extends Command {
	constructor() {
		super({
			name: 'play',

			description:
				'Play music from YouTube, Spotify, and more',

			category: 'music',

			examples: [
				'play never gonna give you up',
				'play rick astley --src yt',
				'play despacito --src sp',
				'play https://www.youtube.com/watch?v=dQw4w9WgXcQ',
			],

			cooldown: 3,

			voiceRequired: true,
			sameVoiceRequired: false,

			permissions: ['Connect', 'Speak'],

			enabledSlash: true,

			slashData: {
				name: ['music', 'play'],

				description:
					'Play music from various sources',

				options: [
					{
						name: 'query',
						description:
							'Song name, URL, or search query',

						type: 3,
						required: true,
						autocomplete: true,
					},

					{
						name: 'source',
						description:
							'Music source to search from',

						type: 3,
						required: false,

						choices: [
							{
								name: 'Spotify',
								value: 'sp',
							},
							{
								name: 'YouTube',
								value: 'yt',
							},
							{
								name: 'Apple Music',
								value: 'am',
							},
							{
								name: 'SoundCloud',
								value: 'sc',
							},
							{
								name: 'Deezer',
								value: 'dz',
							},
						],
					},

					{
						name: 'position',

						description:
							'Position in queue (1 = next)',

						type: 4,

						required: false,

						min_value: 1,
					},
				],
			},
		});
	}

	// ─────────────────────────────────────────────────────────
	// Autocomplete
	// ─────────────────────────────────────────────────────────

	async autocomplete({ interaction, client }) {
		try {
			const focused =
				interaction.options.getFocused(true);

			if (focused.name !== 'query') {
				return interaction.respond([]).catch(() => {});
			}

			const query = focused.value?.trim();

			if (!query || query.length < 2) {
				return interaction.respond([]).catch(() => {});
			}

			// Direct URLs
			if (isUrl(query)) {
				return interaction.respond([
					{
						name: truncate(
							`URL: ${query}`,
							100,
						),

						value: query.slice(0, 100),
					},
				]).catch(() => {});
			}

			let source = normalizeSource(
				interaction.options.getString('source') ||
				'yt',
			);

			// Spotify autocomplete is slower
			if (source === 'spsearch') {
				source = 'ytsearch';
			}

			// Cache
			client.autocompleteCache ??= new Map();

			const cacheKey =
				`${source}:${query.toLowerCase()}`;

			const cached =
				client.autocompleteCache.get(cacheKey);

			if (cached) {
				return interaction.respond(cached)
					.catch(() => {});
			}

			// Timeout protection
			let timeoutId;

			const timeoutPromise = new Promise(resolve => {
				timeoutId = setTimeout(
					() => resolve(null),
					2800,
				);
			});

			const result = await Promise.race([
				client.music.search(query, {
					source,
					limit: 10,
				})
				.catch(error => {
					logger.error(
						'PlayCommand',
						`Autocomplete search failed: ${error.message}`,
						error,
					);

					return null;
				}),

				timeoutPromise,
			]);

			clearTimeout(timeoutId);

			// No results
			if (!result?.tracks?.length) {
				return interaction.respond([
					{
						name: truncate(
							`No results for "${query}"`,
							100,
						),

						value: query.slice(0, 100),
					},
				]).catch(() => {});
			}

			// Build choices
			const choices = result.tracks
				.filter(track =>
					track?.info?.title &&
					(track?.info?.uri ||
					track?.info?.title),
				)

				.slice(0, 10)

				.map(track => {
					const title =
						track.info.title.replace(/\n/g, ' ');

					const author =
						track.info.author
							? ` — ${track.info.author}`
							: '';

					const duration =
						track.info.duration
							? ` (${formatTrackDuration(
								track.info.duration,
							)})`
							: '';

					const fullName =
						`${title}${author}${duration}`;

					return {
						name: truncate(fullName, 100),

						value: (
							track.info.uri ||
							track.info.title
						).slice(0, 100),
					};
				});

			// Fallback
			if (!choices.length) {
				choices.push({
					name: truncate(
						`Search: ${query}`,
						100,
					),

					value: query.slice(0, 100),
				});
			}

			// Cache for 30s
			client.autocompleteCache.set(
				cacheKey,
				choices,
			);

			setTimeout(() => {
				client.autocompleteCache.delete(cacheKey);
			}, 30_000);

			return interaction.respond(choices)
				.catch(() => {});
		} catch (error) {
			logger.error(
				'PlayCommand',
				`Autocomplete fatal error: ${error.message}`,
				error,
			);

			return interaction.respond([]).catch(() => {});
		}
	}

	// ─────────────────────────────────────────────────────────
	// Execute
	// ─────────────────────────────────────────────────────────

	async execute({ client, interaction }) {
		try {
			await interaction.deferReply();

			const query =
				interaction.options.getString('query');

			const source =
				interaction.options.getString('source');

			const position =
				interaction.options.getInteger('position');

			await interaction.editReply({
				components: [
					buildLoadingCard(
						`Searching for **${query}**…`,
					),
				],

				flags: MessageFlags.IsComponentsV2,
			});

			const voiceChannel =
				interaction.member.voice.channel;

			const player =
				client.music.getPlayer(
					interaction.guild.id,
				) ||

				(await client.music.createPlayer({
					guildId: interaction.guild.id,

					textChannelId:
						interaction.channel.id,

					voiceChannelId:
						voiceChannel.id,
				}));

			const pm = new PlaybackController(player);

			const result =
				await this._handlePlayRequest({
					client,

					guildId:
						interaction.guild.id,

					query,

					source,

					requester:
						interaction.user,

					position,

					pm,
				});

			await this._updateInteraction(
				interaction,
				result,
				interaction.guild.id,
				client,
				interaction.user.id,
			);
		} catch (error) {
			logger.error(
				'PlayCommand',
				`Execute error: ${error.message}`,
				error,
			);

			const errCard =
				buildErrorCard(
					'An error occurred. Please try again.',
				);

			try {
				if (
					interaction.replied ||
					interaction.deferred
				) {
					await interaction.editReply({
						components: [errCard],

						flags:
							MessageFlags.IsComponentsV2,
					});
				} else {
					await interaction.reply({
						components: [errCard],

						flags:
							MessageFlags.IsComponentsV2,

						ephemeral: true,
					});
				}
			} catch {}
		}
	}

	// ─────────────────────────────────────────────────────────
	// Play Request
	// ─────────────────────────────────────────────────────────

	async _handlePlayRequest({
		client,
		guildId,
		query,
		source,
		requester,
		position,
		pm,
	}) {
		try {
			if (!pm.isConnected) {
				await pm.connect();
			}

			const options = {
				requester,
			};

			if (!isUrl(query)) {
				options.source =
					normalizeSource(source);
			}

			const searchResult =
				await client.music.search(
					query,
					options,
				);

			if (!searchResult?.tracks?.length) {
				return {
					success: false,

					message:
						`No results found for: **${query}**`,
				};
			}

			if (
				searchResult.loadType === 'playlist'
			) {
				return this._handlePlaylist(
					pm,
					searchResult,
					position,
					guildId,
					requester.id,
				);
			}

			return this._handleSingleTrack(
				pm,
				searchResult.tracks[0],
				position,
				guildId,
				requester.id,
			);
		} catch (error) {
			logger.error(
				'PlayCommand',
				`Play request error: ${error.message}`,
				error,
			);

			return {
				success: false,

				message:
					'An error occurred while processing your request.',
			};
		}
	}

	// ─────────────────────────────────────────────────────────
	// Single Track
	// ─────────────────────────────────────────────────────────

	async _handleSingleTrack(
		pm,
		track,
		position,
		guildId,
		userId,
	) {
		const wasEmpty =
			pm.queue.tracks.length === 0 &&
			!pm.isPlaying;

		const qm =
			new QueueController(pm.player);

		const limitCheck =
			qm.canAdd(
				1,
				userId,
				guildId,
			);

		if (!limitCheck.allowed) {
			return {
				success: false,

				message:
					limitCheck.message,

				isPremiumLimit:
					!limitCheck.hasPremium,
			};
		}

		await pm.addTracks(
			track,
			position
				? position - 1
				: undefined,
		);

		if (wasEmpty) {
			await pm.play();

			return {
				success: true,

				type: 'playing',

				track,
			};
		}

		return {
			success: true,

			type: 'queued',

			track,

			queuePosition:
				position ||
				pm.queue.tracks.length,

			showButtons: true,

			premiumStatus: {
				hasPremium:
					limitCheck.hasPremium,

				maxSongs:
					limitCheck.maxSongs,
			},
		};
	}

	// ─────────────────────────────────────────────────────────
	// Playlist
	// ─────────────────────────────────────────────────────────

	async _handlePlaylist(
		pm,
		searchResult,
		position,
		guildId,
		userId,
	) {
		const tracks =
			searchResult.tracks;

		const wasEmpty =
			pm.queue.tracks.length === 0 &&
			!pm.isPlaying;

		const qm =
			new QueueController(pm.player);

		const limitCheck =
			qm.canAdd(
				tracks.length,
				userId,
				guildId,
			);

		if (!limitCheck.allowed) {
			return {
				success: false,

				message:
					limitCheck.message,

				isPremiumLimit:
					!limitCheck.hasPremium,
			};
		}

		const tracksToAdd =
			limitCheck.canAddAll
				? tracks
				: tracks.slice(
					0,
					limitCheck.limitedCount,
				);

		await pm.addTracks(
			tracksToAdd,
			position
				? position - 1
				: undefined,
		);

		if (
			wasEmpty &&
			tracksToAdd.length > 0
		) {
			await pm.play();
		}

		const typePrefix =
			wasEmpty
				? 'playlist_playing'
				: 'playlist_queued';

		const typeSuffix =
			limitCheck.canAddAll
				? ''
				: '_partial';

		return {
			success: true,

			type:
				typePrefix +
				typeSuffix,

			playlist:
				searchResult.playlist,

			tracks:
				tracksToAdd,

			totalTracks:
				tracks.length,

			premiumStatus: {
				hasPremium:
					limitCheck.hasPremium,

				maxSongs:
					limitCheck.maxSongs,
			},
		};
	}

	// ─────────────────────────────────────────────────────────
	// Result Container
	// ─────────────────────────────────────────────────────────

	_buildResultContainer(result) {
		if (!result.success) {
			return result.isPremiumLimit
				? buildPremiumCard(result.message)
				: buildErrorCard(result.message);
		}

		const {
			type,
			track,
			playlist,
			tracks,
		} = result;

		// Single
		if (type === 'playing') {
			return buildTrackCard({
				header:
					'🎵 Now Playing',

				track,

				accent: true,
			});
		}

		if (type === 'queued') {
			return buildTrackCard({
				header:
					'✅ Added to Queue',

				track,

				subtext:
					`Position ${result.queuePosition}`,
			});
		}

		// Playlist
		const added =
			tracks.length;

		const total =
			result.totalTracks ||
			added;

		const partial =
			type.endsWith('_partial')
				? ` (${added} of ${total})`
				: '';

		const playing =
			type.startsWith(
				'playlist_playing',
			);

		const header =
			playing
				? `🎵 Playing Playlist${partial}`
				: `✅ Queued Playlist${partial}`;

		return buildTrackCard({
			header,

			track:
				tracks[0],

			subtext:
				`${added} track${added === 1 ? '' : 's'} · ${playlist?.name ?? 'Playlist'}`,

			accent: playing,
		});
	}

	// ─────────────────────────────────────────────────────────
	// Update Interaction
	// ─────────────────────────────────────────────────────────

	async _updateInteraction(
		interaction,
		result,
		guildId,
		client,
		userId,
	) {
		try {
			const container =
				this._buildResultContainer(result);

			if (
				result.success &&
				result.showButtons &&
				result.queuePosition
			) {
				const buttonRow =
					buildQueueActionButtons(
						result.queuePosition - 1,
						guildId,
					);

				await interaction.editReply({
					content: '',

					components: [
						container,
						buttonRow,
					],

					flags:
						MessageFlags.IsComponentsV2,
				});

				await this._setupButtonCollector(
					interaction,
					guildId,
					client,
					userId,
				);
			} else {
				await interaction.editReply({
					content: '',

					components: [
						container,
					],

					flags:
						MessageFlags.IsComponentsV2,
				});
			}
		} catch (error) {
			logger.error(
				'PlayCommand',
				`Update interaction error: ${error.message}`,
				error,
			);
		}
	}

	// ─────────────────────────────────────────────────────────
	// Button Collector
	// ─────────────────────────────────────────────────────────

	async _setupButtonCollector(
		interactionOrMessage,
		guildId,
		client,
		userId,
	) {
		let message;

		try {
			message =
				interactionOrMessage.fetchReply
					? await interactionOrMessage.fetchReply()
					: interactionOrMessage;
		} catch (err) {
			logger.warn(
				'PlayCommand',
				'Could not fetch reply',
				err,
			);

			return;
		}

		const filter = i =>
			i.user.id === userId &&
			i.customId.endsWith(
				`_${guildId}`,
			);

		const collector =
			message.createMessageComponentCollector({
				filter,

				time: 300_000,

				max: 1,

				dispose: true,
			});

		collector.on(
			'collect',
			async interaction => {
				let actionCompleted =
					false;

				try {
					await interaction.deferUpdate();

					const parts =
						interaction.customId.split(
							'_',
						);

					if (parts.length < 3) {
						return;
					}

					parts.pop();

					const trackIndexStr =
						parts.pop();

					const action =
						parts.join('_');

					const trackIndex =
						parseInt(
							trackIndexStr,
							10,
						);

					if (
						isNaN(trackIndex)
					) {
						return;
					}

					if (
						!interaction.member
							?.voice
							?.channel
					) {
						return interaction.followUp({
							content:
								'You must be in a voice channel.',

							ephemeral: true,
						}).catch(() => {});
					}

					const player =
						client.music?.getPlayer(
							guildId,
						);

					if (!player) {
						return interaction.followUp({
							content:
								'No active player found.',

							ephemeral: true,
						}).catch(() => {});
					}

					const pm =
						new PlaybackController(player);

					if (
						trackIndex < 0 ||
						trackIndex >=
						player.queue.tracks.length
					) {
						return interaction.followUp({
							content:
								'Track no longer exists.',

							ephemeral: true,
						}).catch(() => {});
					}

					const track =
						player.queue.tracks[
							trackIndex
						];

					let newContainer;

					switch (action) {
						case 'play_now':
							await pm.moveTrack(
								trackIndex,
								0,
							);

							await pm.skip();

							newContainer =
								buildSuccessCard(
									`Playing now: **${track.info.title}**`,
								);

							actionCompleted =
								true;

							break;

						case 'play_next':
							await pm.moveTrack(
								trackIndex,
								0,
							);

							newContainer =
								buildSuccessCard(
									`Next up: **${track.info.title}**`,
								);

							actionCompleted =
								true;

							break;

						case 'remove_track':
							await pm.removeTrack(
								trackIndex,
							);

							newContainer =
								buildSuccessCard(
									`Removed: **${track.info.title}**`,
								);

							actionCompleted =
								true;

							break;
					}

					if (
						actionCompleted &&
						newContainer
					) {
						await interaction.editReply({
							components: [
								newContainer,
							],

							flags:
								MessageFlags.IsComponentsV2,
						});
					}
				} catch (error) {
					logger.error(
						'PlayCommand',
						`Collector error: ${error.message}`,
						error,
					);

					if (!actionCompleted) {
						await interaction.followUp({
							content:
								'An error occurred.',

							ephemeral: true,
						}).catch(() => {});
					}
				}
			},
		);

		collector.on(
			'end',
			async (_, reason) => {
				if (
					reason === 'limit' ||
					reason === 'messageDelete'
				) {
					return;
				}

				try {
					const currentMessage =
						message.fetchReply
							? await message.fetchReply()
								.catch(() => null)
							: message;

					if (
						!currentMessage
							?.components
							?.length
					) {
						return;
					}

					await currentMessage.edit({
						components:
							disableComponents(
								currentMessage.components,
							),

						flags:
							MessageFlags.IsComponentsV2,
					});
				} catch (error) {
					const ignored = [
						10008,
						10003,
						50001,
					];

					if (
						!ignored.includes(
							error.code,
						)
					) {
						logger.error(
							'PlayCommand',
							`Disable component error: ${error.message}`,
							error,
						);
					}
				}
			},
		);
	}
}

// ─────────────────────────────────────────────────────────────
// Disable Components
// ─────────────────────────────────────────────────────────────

function disableComponents(components) {
	return components.map(component => {
		if (
			component.type ===
			ComponentType.ActionRow
		) {
			return {
				...component.toJSON(),

				components:
					component.components.map(
						sub => ({
							...sub.toJSON(),
							disabled: true,
						}),
					),
			};
		}

		if (
			component.type ===
			ComponentType.Container
		) {
			return {
				...component.toJSON(),

				components:
					disableComponents(
						component.components,
					),
			};
		}

		if (
			component.type ===
			ComponentType.Section
		) {
			const out = {
				...component.toJSON(),

				components:
					disableComponents(
						component.components,
					),
			};

			if (
				component.accessory?.type ===
				ComponentType.Button
			) {
				out.accessory = {
					...component.accessory.toJSON(),

					disabled: true,
				};
			}

			return out;
		}

		return component.toJSON();
	});
}

export default new PlayCommand();
