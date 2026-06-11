import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
} from 'discord.js';
import { Command }  from '#engine/BaseCommand';
import { buildCard, buildErrorCard, buildTrackCard, sendContainer } from '#helpers/ConsoleUI';
import { logger }   from '#helpers/ConsoleLogger';

const LOOP_LABELS = {
	off:   'Loop off',
	track: 'Loop: Track',
	queue: 'Loop: Queue',
};

class LoopCommand extends Command {
	constructor() {
		super({
			name:              'loop',
			description:       'Toggle loop mode between off, track, and queue',
			usage:             'loop [off|track|queue]',
			aliases:           ['repeat'],
			category:          'music',
			examples:          ['loop', 'loop off', 'loop track', 'loop queue'],
			cooldown:          5,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			enabledSlash:      true,
			slashData: {
				name:        'loop',
				description: 'Toggle the loop mode',
				options: [
					{
						name:        'mode',
						description: 'Loop mode to set',
						type:        3,
						required:    false,
						choices: [
							{ name: 'Off',   value: 'off'   },
							{ name: 'Track', value: 'track' },
							{ name: 'Queue', value: 'queue' },
						],
					},
				],
			},
		});
	}



	async execute({ interaction, pm, client }) {
		const mode = interaction.options.getString('mode');
		if (mode) return this._applyMode(interaction, pm, mode);
		return this._showPanel(interaction, pm, interaction.user);
	}

	// ── Apply mode directly ─────────────────────────────────────────────────

	async _applyMode(ctx, pm, mode) {
		await pm.setRepeatMode(mode);
		const msg = await sendContainer(ctx, this._buildLoopCard(pm), { fetchReply: true });
		if (msg) this._setupCollector(msg, ctx.author || ctx.user, pm);
	}

	// ── Show interactive panel ──────────────────────────────────────────────

	async _showPanel(ctx, pm, user) {
		const msg = await sendContainer(ctx, this._buildLoopCard(pm), { fetchReply: true });
		if (msg) this._setupCollector(msg, user, pm);
	}

	// ── Card builder ────────────────────────────────────────────────────────

	_buildLoopCard(pm) {
		const mode  = pm.repeatMode || 'off';
		const label = LOOP_LABELS[mode] || 'Loop off';
		const track = pm.currentTrack;

		const modeHints = {
			off:   'No repeat. Tracks play once.',
			track: 'Current track repeats indefinitely.',
			queue: `All ${pm.queueSize} tracks repeat on loop.`,
		};

		const container = buildCard({
			header:    `🎵 **${label}**`,
			body:      `-# ${modeHints[mode]}`,
			thumbnail: track?.info?.artworkUrl,
		});

		// Loop mode buttons
		container.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId(`loop_off_${pm.guildId}`)
					.setLabel('Off')
					.setStyle(mode === 'off' ? ButtonStyle.Primary : ButtonStyle.Secondary)
					.setDisabled(mode === 'off'),
				new ButtonBuilder()
					.setCustomId(`loop_track_${pm.guildId}`)
					.setLabel('Track')
					.setStyle(mode === 'track' ? ButtonStyle.Primary : ButtonStyle.Secondary)
					.setDisabled(mode === 'track'),
				new ButtonBuilder()
					.setCustomId(`loop_queue_${pm.guildId}`)
					.setLabel('Queue')
					.setStyle(mode === 'queue' ? ButtonStyle.Primary : ButtonStyle.Secondary)
					.setDisabled(mode === 'queue'),
			),
		);

		return container;
	}

	// ── Collector ───────────────────────────────────────────────────────────

	_setupCollector(message, author, pm) {
		const filter    = i => i.user.id === author.id;
		const collector = message.createMessageComponentCollector({ filter, time: 300_000 });

		collector.on('collect', async interaction => {
			try {
				await interaction.deferUpdate();
				const player = interaction.client.music?.getPlayer(interaction.guild.id);
				if (!player) { collector.stop(); return; }

				if (interaction.customId.startsWith('loop_')) {
					const newMode = interaction.customId.split('_')[1];
					await player.setRepeatMode(newMode);
					await interaction.editReply({
						components: [this._buildLoopCard(player)],
						flags:      MessageFlags.IsComponentsV2,
					});
				}
			} catch (error) {
				logger.error('LoopCommand', 'Collector error:', error);
			}
		});

		collector.on('end', async (_, reason) => {
			if (reason === 'limit' || reason === 'messageDelete') return;
			try {
				const msg = message.fetchReply ? await message.fetchReply().catch(() => null) : message;
				if (!msg?.components?.length) return;
				// Remove action rows on expiry — keep the text card
				const withoutButtons = _stripActionRows(msg.components);
				await msg.edit({ components: withoutButtons, flags: MessageFlags.IsComponentsV2 });
			} catch (error) {
				if (![10008, 50001].includes(error.code)) {
					logger.error('LoopCommand', `Error disabling components: ${error.message}`, error);
				}
			}
		});
	}
}

function _stripActionRows(components) {
	return components
		.filter(c => c.type !== ComponentType.ActionRow)
		.map(c => {
			if (c.type === ComponentType.Container) {
				return { ...c.toJSON(), components: _stripActionRows(c.components) };
			}
			return c.toJSON();
		});
}

export default new LoopCommand();