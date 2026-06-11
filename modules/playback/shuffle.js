import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
} from 'discord.js';
import { Command }  from '#engine/BaseCommand';
import { buildErrorCard, buildSuccessCard, sendContainer } from '#helpers/ConsoleUI';
import { logger }   from '#helpers/ConsoleLogger';

class ShuffleCommand extends Command {
	constructor() {
		super({
			name:              'shuffle',
			description:       'Shuffle the queue to randomize track order',
			usage:             'shuffle',
			aliases:           ['shu', 'sh', 'shuf', 'mix'],
			category:          'music',
			examples:          ['shuffle', 'shu', 'mix'],
			cooldown:          5,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			enabledSlash:      true,
			slashData: {
				name:        'shuffle',
				description: 'Shuffle the queue',
			},
		});
	}



	async execute({ interaction, pm }) {
		return this._handleShuffle(interaction, pm);
	}

	async _handleShuffle(ctx, pm) {
		if (pm.queueSize < 1) {
			return sendContainer(ctx, buildErrorCard('The queue is empty.'), { ephemeral: true });
		}

		await pm.shuffleQueue();

		const container = buildSuccessCard(`Shuffled **${pm.queueSize}** tracks.`);
		container.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId(`shuffle_again_${pm.guildId}`)
					.setLabel('Shuffle Again')
					.setStyle(ButtonStyle.Secondary),
			),
		);

		const message = await sendContainer(ctx, container, { fetchReply: true });
		if (message) this._setupCollector(message, ctx.author || ctx.user, pm.guildId);
	}

	_setupCollector(message, author, guildId) {
		const filter    = i => i.user.id === author.id && i.customId === `shuffle_again_${guildId}`;
		const collector = message.createMessageComponentCollector({ filter, time: 300_000 });

		collector.on('collect', async interaction => {
			try {
				await interaction.deferUpdate();
				const player = interaction.client.music?.getPlayer(guildId);
				if (!player || player.queueSize < 1) {
					return interaction.editReply({ components: [buildErrorCard('Queue is empty.')] });
				}

				await player.shuffleQueue();
				const updated = buildSuccessCard(`Shuffled **${player.queueSize}** tracks.`);
				updated.addActionRowComponents(
					new ActionRowBuilder().addComponents(
						new ButtonBuilder()
							.setCustomId(`shuffle_again_${guildId}`)
							.setLabel('Shuffle Again')
							.setStyle(ButtonStyle.Secondary),
					),
				);
				await interaction.editReply({ components: [updated], flags: MessageFlags.IsComponentsV2 });
			} catch (error) {
				logger.error('ShuffleCommand', 'Collector error:', error);
			}
		});

		collector.on('end', async (_, reason) => {
			if (reason === 'limit' || reason === 'messageDelete') return;
			try {
				const msg = message.fetchReply ? await message.fetchReply().catch(() => null) : message;
				if (!msg?.components?.length) return;
				const disabled = msg.components.map(c => {
					if (c.type === ComponentType.ActionRow) {
						return { ...c.toJSON(), components: c.components.map(s => ({ ...s.toJSON(), disabled: true })) };
					}
					return c.toJSON();
				});
				await msg.edit({ components: disabled, flags: MessageFlags.IsComponentsV2 });
			} catch (error) {
				if (![10008, 50001].includes(error.code)) {
					logger.error('ShuffleCommand', `Error disabling components: ${error.message}`, error);
				}
			}
		});
	}
}

export default new ShuffleCommand();