import {
	ActionRowBuilder,
	ComponentType,
	MessageFlags,
	StringSelectMenuBuilder,
} from 'discord.js';
import { Command }       from '#engine/BaseCommand';
import { PlaybackController } from '#controllers/PlaybackController';
import { buildErrorCard, buildTrackCard, buildSuccessCard, sendContainer } from '#helpers/ConsoleUI';
import { logger }  from '#helpers/ConsoleLogger';

class SkipCommand extends Command {
	constructor() {
		super({
			name:              'skip',
			description:       'Skip the current track or jump to a specific track in the queue',
			usage:             'skip [amount]',
			aliases:           ['s', 'next'],
			category:          'music',
			examples:          ['skip', 'skip 3', 's 5', 'next'],
			cooldown:          2,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			playingRequired:   true,
			enabledSlash:      true,
			slashData: {
				name:        'skip',
				description: 'Skip the current track or multiple tracks',
				options: [
					{
						name:        'amount',
						description: 'Number of tracks to skip (default: 1)',
						type:        4,
						required:    false,
						min_value:   1,
					},
				],
			},
		});
	}



	async execute({ client, interaction, pm }) {
		const amount = interaction.options.getInteger('amount') || 1;
		return this._handleSkip(client, interaction, pm, amount);
	}

	async _handleSkip(client, ctx, pm, amount) {
		const queueSize    = pm.queueSize;
		const skippedTrack = pm.currentTrack;

		if (amount > queueSize + 1) {
			return sendContainer(ctx, buildErrorCard(`Cannot skip ${amount} tracks — only ${queueSize} in queue.`), { ephemeral: true });
		}

		// Skipping past last track → stop
		if (amount > queueSize) {
			await pm.skip();
			return sendContainer(ctx, buildTrackCard({
				header:  `⏭️ Skipped — queue is now empty`,
				track:   skippedTrack,
				subtext: 'Playback stopped',
			}));
		}

		const nextTrack = pm.queue.tracks[amount - 1];
		await pm.skip(amount);

		const container = buildTrackCard({
			header:  `⏭️ Skipped${amount > 1 ? ` ${amount} tracks` : ''}`,
			track:   nextTrack || skippedTrack,
			subtext: nextTrack ? 'Now playing' : 'Queue ended',
		});

		// Offer "skip to" menu if there are more tracks
		if (pm.queueSize > 0) {
			const options = pm.queue.tracks.slice(0, 25).map((track, index) => ({
				label:       track.info.title.substring(0, 100),
				description: `by ${track.info.author || 'Unknown'}`.substring(0, 100),
				value:       `${index}`,
			}));
			container.addActionRowComponents(
				new ActionRowBuilder().addComponents(
					new StringSelectMenuBuilder()
						.setCustomId(`skip_to_track_${pm.guildId}`)
						.setPlaceholder('Jump to another track…')
						.addOptions(options),
				),
			);

			const message = await sendContainer(ctx, container, { fetchReply: true });
			if (message) this._setupJumpCollector(message, client, pm.guildId);
			return;
		}

		return sendContainer(ctx, container);
	}

	async _setupJumpCollector(message, client, guildId) {
		const filter    = i => i.customId === `skip_to_track_${guildId}`;
		const collector = message.createMessageComponentCollector({ filter, time: 60_000, max: 1 });

		collector.on('collect', async interaction => {
			await interaction.deferUpdate();
			const player = client.music?.getPlayer(guildId);
			if (!player?.playing) {
				return interaction.editReply({ content: 'The player is no longer active.', components: [] });
			}

			const pm         = new PlaybackController(player);
			const trackIndex = parseInt(interaction.values[0], 10);

			if (trackIndex >= pm.queueSize) {
				return interaction.editReply({ content: 'This track is no longer in the queue.', components: [] });
			}

			const target = pm.queue.tracks[trackIndex];
			await pm.skip(trackIndex + 1);

			await interaction.editReply({
				components: [buildTrackCard({
					header:  `⏭️ Jumped to track`,
					track:   target,
					subtext: 'Now playing',
				})],
				flags: MessageFlags.IsComponentsV2,
			});
		});

		collector.on('end', async (_, reason) => {
			if (reason === 'limit' || reason === 'messageDelete') return;
			try {
				const msg = message.fetchReply ? await message.fetchReply().catch(() => null) : message;
				if (!msg?.components?.length) return;
				const disabled = _disableActionRows(msg.components);
				await msg.edit({ components: disabled, flags: MessageFlags.IsComponentsV2 });
			} catch (error) {
				if (![10008, 10003, 50001].includes(error.code)) {
					logger.error('SkipCommand', `Error disabling components: ${error.message}`, error);
				}
			}
		});
	}
}

function _disableActionRows(components) {
	return components.map(c => {
		if (c.type === ComponentType.ActionRow) {
			return { ...c.toJSON(), components: c.components.map(sub => ({ ...sub.toJSON(), disabled: true })) };
		}
		if (c.type === ComponentType.Container) {
			return { ...c.toJSON(), components: _disableActionRows(c.components) };
		}
		return c.toJSON();
	});
}

export default new SkipCommand();