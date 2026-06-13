import { MessageFlags } from 'discord.js';

import { Command }   from '#engine/BaseCommand';
import { logger }    from '#helpers/ConsoleLogger';
import { buildErrorCard, buildNowPlayingCard } from '#helpers/ConsoleUI';

class NowPlayingCommand extends Command {
  constructor() {
    super({
      name: 'nowplaying',
      description: 'Displays the currently playing song.',
      usage: 'nowplaying',
      aliases: ['np'],
      category: 'music',
      examples: [
        'nowplaying',
        'np',
      ],
      cooldown: 10,
      voiceRequired: false,
      sameVoiceRequired: false,
      enabledSlash: true,
      slashData: {
        name: 'nowplaying',
        description: 'Displays the currently playing song.',
      },
    });
  }

  async execute({ client, interaction }) {
    return this._handleNowPlaying(client, interaction.guild.id, interaction);
  }

  async _handleNowPlaying(client, guildId, context) {
    const player = client.music?.getPlayer(guildId);

    if (!player || !player.queue.current) {
      return this._replyError(context, 'There is nothing playing right now.');
    }

    try {
      const track = player.queue.current;
      const container = buildNowPlayingCard(track, track.requester);

      await this._reply(context, { components: [container], flags: MessageFlags.IsComponentsV2 });
    } catch (error) {
      logger.error('NowPlayingCommand', `Failed to send now playing card: ${error.message}`, error);
      return this._replyError(context, 'An error occurred while displaying the Now Playing card.');
    }
  }

  async _reply(context, payload) {
    try {
      if (context.interaction) {
        if (context.interaction.deferred || context.interaction.replied) {
          await context.interaction.editReply(payload);
        } else {
          await context.interaction.reply(payload);
        }
      } else if (context.message) {
        await context.message.channel.send(payload);
      } else if (context.deferred || context.replied) {
        await context.editReply(payload);
      } else {
        await context.reply(payload);
      }
    } catch (error) {
      logger.error('NowPlayingCommand', 'Failed to send reply in NowPlaying command:', error);
    }
  }

  async _replyError(context, message) {
    const payload = {
      components: [buildErrorCard(message)],
      flags:      MessageFlags.IsComponentsV2,
      ephemeral:  true,
    };
    if (context.interaction) {
      if (context.interaction.deferred || context.interaction.replied) {
        return context.interaction.editReply(payload);
      }
      return context.interaction.reply(payload);
    } else if (context.message) {
      return context.message.reply(payload);
    }
    return context.reply(payload);
  }
}

export default new NowPlayingCommand();
