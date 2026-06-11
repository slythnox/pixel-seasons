import { MessageFlags }       from 'discord.js';
import { Command }            from '#engine/BaseCommand';
import { buildErrorCard, buildTrackCard, sendContainer } from '#helpers/ConsoleUI';

class PauseCommand extends Command {
	constructor() {
		super({
			name:              'pause',
			description:       'Pause the currently playing track',
			usage:             'pause',
			aliases:           ['pa'],
			category:          'music',
			examples:          ['pause', 'pa'],
			cooldown:          3,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			playingRequired:   true,
			enabledSlash:      true,
			slashData: {
				name:        'pause',
				description: 'Pause the current track',
			},
		});
	}



	async execute({ interaction, pm }) {
		return this._handlePause(interaction, pm);
	}

	async _handlePause(ctx, pm) {
		if (pm.isPaused) {
			return sendContainer(ctx, buildErrorCard('The player is already paused.'), { ephemeral: true });
		}

		await pm.pause();

		return sendContainer(ctx, buildTrackCard({
			header: `⏸️ Paused`,
			track:  pm.currentTrack,
		}));
	}
}

export default new PauseCommand();