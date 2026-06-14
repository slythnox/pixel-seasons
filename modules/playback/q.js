import { Command }       from '#engine/BaseCommand';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	ContainerBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	ThumbnailBuilder,
} from 'discord.js';
import { PlaybackController } from '#controllers/PlaybackController';
import { db }            from '#store/StoreManager';
import { config }        from '#config/config';
import { logger }        from '#helpers/ConsoleLogger';
import { buildErrorCard, NAPSTER_CYAN } from '#helpers/ConsoleUI';
import { formatTrackDuration } from '#helpers/StringFormatters';

const TRACKS_PER_PAGE = 5;

class QueueCommand extends Command {
	constructor() {
		super({
			name:              'queue',
			description:       'View and manage the song queue',
			usage:             'queue [page]',
			aliases:           ['q'],
			category:          'music',
			examples:          ['queue', 'queue 2', 'q 3'],
			cooldown:          5,
			voiceRequired:     true,
			sameVoiceRequired: false,
			enabledSlash:      true,
			slashData: {
				name:        'queue',
				description: 'View and manage the song queue',
				options: [
					{
						name:        'page',
						description: 'Page number to view',
						type:        4,
						required:    false,
						min_value:   1,
					},
				],
			},
		});
	}

	async execute({ interaction, client }) {
		const page = interaction.options.getInteger('page') || 1;
		return this._handleQueue(client, interaction.guild.id, interaction, page);
	}

	async _handleQueue(client, guildId, ctx, page) {
		const player = client.music?.getPlayer(guildId);
		if (!player || !player.queue.current) {
			return this._reply(ctx, buildErrorCard('Nothing is playing right now.'));
		}

		const userId  = ctx.user?.id || ctx.author?.id;
		const message = await this._reply(ctx, this._buildQueueContainer(player, page, guildId, userId));
		if (message) this._setupCollector(message, client, guildId);
	}

	_buildQueueContainer(player, page, guildId, userId) {
		const current = player.queue.current;
		const tracks  = player.queue.tracks;
		const maxPages = Math.max(1, Math.ceil(tracks.length / TRACKS_PER_PAGE));
		page = Math.max(1, Math.min(page, maxPages));

		const prem = this._getPremium(guildId, userId);

		const container = new ContainerBuilder().setAccentColor(NAPSTER_CYAN);

		// ── Now Playing section ──────────────────────────────────────────────
		container.addSectionComponents(
			new SectionBuilder()
				.addTextDisplayComponents(
					new TextDisplayBuilder().setContent(`🎵 **Now Playing**`),
					new TextDisplayBuilder().setContent(
						`### [${current.info.title}](${current.info.uri || 'https://discord.com'})\n` +
						`-# by **${current.info.author || 'Unknown'}** · ${formatTrackDuration(current.info.duration)}`,
					),
				)
				.setThumbnailAccessory(
					new ThumbnailBuilder().setURL(current.info.artworkUrl || config.assets.defaultTrackArtwork),
				),
		);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
		);

		// ── Queue status line ────────────────────────────────────────────────
		const queueLabel = tracks.length === 0
			? '-# Queue is empty'
			: `-# ${tracks.length} track${tracks.length === 1 ? '' : 's'} · ${prem.hasPremium ? 'Premium' : 'Free'} (${tracks.length}/${prem.maxSongs})`;

		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(queueLabel),
		);

		// ── Up next list ─────────────────────────────────────────────────────
		if (tracks.length > 0) {
			container.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			);

			const start    = (page - 1) * TRACKS_PER_PAGE;
			const pageTracks = tracks.slice(start, start + TRACKS_PER_PAGE);

			pageTracks.forEach((track, idx) => {
				const pos = start + idx + 1;
				container.addSectionComponents(
					new SectionBuilder()
						.addTextDisplayComponents(
							new TextDisplayBuilder().setContent(
								`**${pos}.** [${track.info.title}](${track.info.uri || 'https://discord.com'})`,
							),
							new TextDisplayBuilder().setContent(
								`-# ${track.requester?.username || 'Unknown'} · ${formatTrackDuration(track.info.duration)}`,
							),
						)
						.setThumbnailAccessory(
							new ThumbnailBuilder().setURL(
								track.info.artworkUrl || config.assets.defaultTrackArtwork,
							),
						),
				);
			});

			// Remove from page dropdown
			container.addActionRowComponents(
				new ActionRowBuilder().addComponents(
					new StringSelectMenuBuilder()
						.setCustomId(`q_remove_${guildId}`)
						.setPlaceholder('Remove a track…')
						.setMinValues(1)
						.setMaxValues(pageTracks.length)
						.addOptions(pageTracks.map((track, idx) => ({
							label:       track.info.title.substring(0, 100),
							description: `by ${track.info.author || 'Unknown'}`.substring(0, 100),
							value:       `${start + idx}`,
						}))),
				),
			);

			// Pagination
			container.addActionRowComponents(
				new ActionRowBuilder().addComponents(
					new ButtonBuilder()
						.setCustomId(`q_page_${page - 1}_${guildId}`)
						.setLabel('◀')
						.setStyle(ButtonStyle.Secondary)
						.setDisabled(page === 1),
					new ButtonBuilder()
						.setCustomId('q_info_button')
						.setLabel(`${page} / ${maxPages}`)
						.setStyle(ButtonStyle.Secondary)
						.setDisabled(true),
					new ButtonBuilder()
						.setCustomId(`q_page_${page + 1}_${guildId}`)
						.setLabel('▶')
						.setStyle(ButtonStyle.Secondary)
						.setDisabled(page >= maxPages),
				),
			);
		}

		return container;
	}

	_getPremium(guildId, userId) {
		const status = db.hasAnyPremium(userId, guildId);
		return {
			hasPremium: !!status,
			maxSongs:   status ? config.queue.maxSongs.premium : config.queue.maxSongs.free,
		};
	}

	async _setupCollector(message, client, guildId) {
		logger.debug('QueueCollector', `Started component collector for guild ${guildId}`);
		const filter    = i => i.customId.startsWith('q_') && i.customId.endsWith(guildId);
		const collector = message.createMessageComponentCollector({ filter, time: 300_000 });

		let currentPage = 1;

		collector.on('collect', async interaction => {
			logger.debug('QueueCollector', `Collected interaction ${interaction.customId} for guild ${guildId}`);
			await interaction.deferUpdate();
			const player = client.music?.getPlayer(guildId);
			if (!player) { collector.stop(); return; }

			const parts  = interaction.customId.split('_');
			const action = parts[1];

			if (action === 'page') {
				currentPage = parseInt(parts[2], 10);
				const newContainer = this._buildQueueContainer(player, currentPage, guildId, interaction.user.id);
				await interaction.editReply({ components: [newContainer], flags: MessageFlags.IsComponentsV2 });

			} else if (action === 'remove' && interaction.isSelectMenu()) {
				const pm = new PlaybackController(player);
				const indices = interaction.values.map(v => parseInt(v, 10)).sort((a, b) => b - a);
				for (const idx of indices) {
					if (idx < player.queue.tracks.length) await pm.queue.remove(idx);
				}

				const newMaxPages = Math.max(1, Math.ceil(player.queue.tracks.length / TRACKS_PER_PAGE));
				currentPage = Math.min(currentPage, newMaxPages);
				const newContainer = this._buildQueueContainer(player, currentPage, guildId, interaction.user.id);
				await interaction.editReply({ components: [newContainer], flags: MessageFlags.IsComponentsV2 });
			}
		});

		collector.on('end', async (_, reason) => {
			logger.debug('QueueCollector', `Ended component collector for guild ${guildId} (reason: ${reason})`);
			if (reason === 'limit' || reason === 'messageDelete') return;
			try {
				const msg = message.fetchReply ? await message.fetchReply().catch(() => null) : message;
				if (!msg?.components?.length) return;
				await msg.edit({
					components: _disableInteractiveComponents(msg.components),
					flags:      MessageFlags.IsComponentsV2,
				});
			} catch (error) {
				logger.debug('QueueCommand', `Error disabling components: ${error.message}`);
			}
		});
	}

	async _reply(ctx, container) {
		const payload = {
			components: [container],
			flags:      MessageFlags.IsComponentsV2,
			fetchReply: true,
		};
		try {
			if (ctx.replied || ctx.deferred) return ctx.followUp(payload);
			return ctx.reply(payload);
		} catch (e) {
			logger.error('QueueCommand', 'Failed to reply:', e);
			return null;
		}
	}
}

function _disableInteractiveComponents(components) {
	return components.map(c => {
		if (c.type === ComponentType.ActionRow) {
			return {
				...c.toJSON(),
				components: c.components.map(sub => ({ ...sub.toJSON(), disabled: true })),
			};
		}
		if (c.type === ComponentType.Container) {
			return { ...c.toJSON(), components: _disableInteractiveComponents(c.components) };
		}
		if (c.type === ComponentType.Section) {
			const out = { ...c.toJSON(), components: _disableInteractiveComponents(c.components) };
			if (c.accessory?.type === ComponentType.Button) {
				out.accessory = { ...c.accessory.toJSON(), disabled: true };
			}
			return out;
		}
		return c.toJSON();
	});
}

export default new QueueCommand();
