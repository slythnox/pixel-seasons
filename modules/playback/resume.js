import { MessageFlags }       from 'discord.js';
import { Command }            from '#engine/BaseCommand';
import { buildErrorCard, buildTrackCard, sendContainer } from '#helpers/ConsoleUI';

class ResumeCommand extends Command {
	constructor() {
		super({
			name:              'resume',
			description:       'Resume the paused track and continue playback',
			usage:             'resume',
			aliases:           ['unpause'],
			category:          'music',
			examples:          ['resume', 'unpause'],
			cooldown:          3,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			enabledSlash:      true,
			slashData: {
				name:        'resume',
				description: 'Resume the paused track',
			},
		});
	}



	async execute({ interaction, pm }) {
		return this._handleResume(interaction, pm);
	}

	async _handleResume(ctx, pm) {
		if (!pm.isPaused) {
			return sendContainer(ctx, buildErrorCard('The player is not paused.'), { ephemeral: true });
		}

		await pm.resume();

		return sendContainer(ctx, buildTrackCard({
			header: `🎵 Resumed`,
			track:  pm.currentTrack,
		}));
	}
}

export default new ResumeCommand();
