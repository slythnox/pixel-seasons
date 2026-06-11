import { ActionRowBuilder, StringSelectMenuBuilder } from 'discord.js';
import { PlaybackController } from '#controllers/PlaybackController';
import { logger } from '#helpers/ConsoleLogger';

export default {
	name: "interactionCreate",
	once: false,
	async execute(interaction, client) {
		try {
			if (!interaction.isButton() && !interaction.isStringSelectMenu()) {
				return;
			}

			const telemetryControlIds = [
				'telemetry.previous',
				'telemetry.pause',
				'telemetry.skip', 
				'telemetry.stop',
				'telemetry.controls_select'
			];

			if (!telemetryControlIds.includes(interaction.customId)) {
				return;
			}

			if (!interaction.member?.voice?.channel) {
				return interaction.reply({
					content: '[✘ SECURE_FAIL: VOICE_CHANNEL_REQUIRED]',
					ephemeral: true
				});
			}

			const player = client.music?.getPlayer(interaction.guild.id);
			if (!player) {
				return interaction.reply({
					content: '[✘ SECURE_FAIL: NO_ACTIVE_AUDIO_STREAM]',
					ephemeral: true
				});
			}

			const pm = new PlaybackController(player);

			if (pm.voiceChannelId && interaction.member.voice.channelId !== pm.voiceChannelId) {
				return interaction.reply({
					content: '[✘ SECURE_FAIL: VOICE_CHANNEL_MISMATCH]',
					ephemeral: true
				});
			}

			if (['telemetry.pause', 'telemetry.skip', 'telemetry.previous'].includes(interaction.customId) && !pm.hasCurrentTrack) {
				return interaction.reply({
					content: '[✘ SECURE_FAIL: NO_ACTIVE_TRACK]',
					ephemeral: true
				});
			}

			await interaction.deferReply({ ephemeral: true });

			if (interaction.isButton()) {
				await handleButtonInteraction(interaction, pm);
			}

			if (interaction.isStringSelectMenu()) {
				await handleSelectMenuInteraction(interaction, pm);
			}

		} catch (error) {
			logger.error('InteractionCreate', 'Error handling music control interaction:', error);

			try {
				const errorMessage = '❌ An error occurred while processing your request.';
				if (interaction.deferred) {
					await interaction.editReply({ content: errorMessage });
				} else {
					await interaction.reply({ content: errorMessage, ephemeral: true });
				}
			} catch (replyError) {
				logger.error('InteractionCreate', 'Error sending error response:', replyError);
			}
		}
	},
};

async function handleButtonInteraction(interaction, pm) {
	const { customId } = interaction;
	let response = '';

	switch (customId) {
		case 'telemetry.previous':
			const hasPrevious = await pm.playPrevious();
			if (hasPrevious) {
				response = '[✔ STATUS_OK: PLAYBACK_PREVIOUS_TRACK_INITIATED]';
			} else {
				response = '[✘ SECURE_FAIL: NO_PREVIOUS_TRACK_FOUND]';
			}
			break;

		case 'telemetry.pause':
			if (pm.isPaused) {
				await pm.resume();
				response = '[✔ STATUS_OK: PLAYBACK_RESUMED]';
			} else {
				await pm.pause();
				response = '[✔ STATUS_OK: PLAYBACK_PAUSED]';
			}
			break;

		case 'telemetry.skip':
			const currentTrack = pm.currentTrack;
			const trackTitle = currentTrack?.info?.title || 'Unknown Track';
			await pm.skip();
			response = `[✔ STATUS_OK: SKIPPED_TRACK: ${trackTitle}]`;
			break;

		case 'telemetry.stop':
			await pm.stop();
			response = '[✔ STATUS_OK: PLAYBACK_TERMINATED_AND_BUFFER_FLUSHED]';
			break;

		default:
			response = '❌ Unknown action.';
			break;
	}

	await interaction.editReply({ content: response });
}

async function handleSelectMenuInteraction(interaction, pm) {
	const selectedValue = interaction.values[0];
	let response = '';

	switch (selectedValue) {
		case 'shuffle':
			const queueSize = pm.queueSize;
			if (queueSize === 0) {
				response = '[✘ SECURE_FAIL: PLAYBACK_BUFFER_EMPTY]';
			} else {
				await pm.shuffleQueue();
				response = `[✔ STATUS_OK: SHUFFLED_${queueSize}_TRACKS_IN_BUFFER]`;
			}
			break;

		case 'loop_off':
			await pm.setRepeatMode('off');
			response = '[✔ STATUS_OK: LOOP_MODE_DISABLED]';
			break;

		case 'loop_track':
			await pm.setRepeatMode('track');
			response = '[✔ STATUS_OK: LOOP_MODE_SINGLE_TRACK]';
			break;

		case 'loop_queue':
			await pm.setRepeatMode('queue');
			response = '[✔ STATUS_OK: LOOP_MODE_PLAYBACK_BUFFER]';
			break;

		case 'volume_down':
			const currentVolumeDown = pm.volume;
			const newVolumeDown = Math.max(0, currentVolumeDown - 20);
			await pm.setVolume(newVolumeDown);
			response = `[✔ STATUS_OK: VOLUME_LEVEL_SET_TO_${newVolumeDown}%]`;
			break;

		case 'volume_up':
			const currentVolumeUp = pm.volume;
			const newVolumeUp = Math.min(100, currentVolumeUp + 20);
			await pm.setVolume(newVolumeUp);
			response = `[✔ STATUS_OK: VOLUME_LEVEL_SET_TO_${newVolumeUp}%]`;
			break;

		default:
			response = '❌ Unknown option selected.';
			break;
	}

	await interaction.editReply({ content: response });

	if (selectedValue.startsWith('loop_')) {
		await updateSelectMenuOptions(interaction, pm);
	}
}

async function updateSelectMenuOptions(interaction, pm) {
	try {
		const originalMessage = interaction.message;
		if (!originalMessage?.components?.length) return;

		const currentMode = pm.repeatMode;

		const updatedRows = originalMessage.components.map(row => {
			const selectComponent = row.components.find(
				c => c.customId === 'telemetry.controls_select'
			);

			if (!selectComponent) {
				return ActionRowBuilder.from(row);
			}

			const updatedOptions = selectComponent.options.map(option => {
				const isActive = (
					(option.value === 'loop_off'    && currentMode === 'off')   ||
					(option.value === 'loop_track'  && currentMode === 'track') ||
					(option.value === 'loop_queue'  && currentMode === 'queue')
				);

				let label       = option.label.replace(' ✓', '');
				let description = option.description?.replace('Currently active', '') || '';

				if (option.value === 'loop_off')   label = isActive ? 'Loop: Off ✓'   : 'Loop: Off';
				if (option.value === 'loop_track') label = isActive ? 'Loop: Track ✓' : 'Loop: Track';
				if (option.value === 'loop_queue') label = isActive ? 'Loop: Playback Buffer ✓' : 'Loop: Playback Buffer';
				if (option.value === 'loop_off')   description = isActive ? 'Currently active' : 'No repeat';
				if (option.value === 'loop_track') description = isActive ? 'Currently active' : 'Repeat current song';
				if (option.value === 'loop_queue') description = isActive ? 'Currently active' : 'Repeat entire queue';

				return { ...option, label, description };
			});

			const updatedMenu = StringSelectMenuBuilder.from(selectComponent)
				.setOptions(updatedOptions);

			return new ActionRowBuilder().addComponents(updatedMenu);
		});

		await originalMessage.edit({ components: updatedRows });

	} catch (error) {
		logger.error('InteractionCreate', 'Error updating select menu options:', error);
	}
}
