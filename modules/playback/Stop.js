import { MessageFlags }    from 'discord.js';
import { Command }         from '#engine/BaseCommand';
import { buildSuccessCard, buildTrackCard, sendContainer } from '#helpers/ConsoleUI';

class StopCommand extends Command {
	constructor() {
		super({
			name:              'stop',
			description:       'Stop music playback, clear the queue, and disconnect from voice',
			usage:             'stop',
			aliases:           ['disconnect', 'leave'],
			category:          'music',
			examples:          ['stop', 'disconnect', 'leave'],
			cooldown:          3,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			enabledSlash:      true,
			slashData: {
				name:        'stop',
				description: 'Stop music playback and clear the queue',
			},
		});
	}



	async execute({ interaction, pm }) {
		return this._handleStop(interaction, pm);
	}

	async _handleStop(ctx, pm) {
		const lastTrack    = pm.currentTrack;
		const is247Enabled = await pm.is247ModeEnabled();

		await pm.stop();

		const header = is247Enabled
			? `✅ Queue cleared — 24/7 mode is keeping me connected.`
			: `🚫 Stopped — disconnected from voice.`;

		// If there was a track playing, show a compact track card for context
		if (lastTrack) {
			return sendContainer(ctx, buildTrackCard({
				header,
				track:   lastTrack,
				subtext: is247Enabled ? '24/7 mode active' : 'Playback stopped',
			}));
		}

		return sendContainer(ctx, buildSuccessCard(header));
	}
}

export default new StopCommand();
