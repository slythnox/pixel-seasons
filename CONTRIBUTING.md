# Contributing to Napster Music

Thank you for your interest in contributing!

---

## Quick Start

```bash
# 1. Clone the repo
git clone https://github.com/slythnox/Napster-Music.git
cd Napster-Music

# 2. Install dependencies
npm install

# 3. Set up environment
cp .env.example .env
# Edit .env with your Discord token, Lavalink credentials, etc.

# 4. Start in dev mode (file-watching)
npm run dev
```

**Requirements**: Node.js ≥ 24.0.0, a running Lavalink server, a Discord bot token.

---

## Project Structure

```
napster-music/
├── cluster.js          Entry point (sharded production)
├── main.js             Entry point (single process / dev)
├── engine/             NapsterClient, BaseCommand
├── controllers/        CommandRegistry, AudioController, PlaybackController
├── listeners/          Discord & Lavalink event handlers
├── modules/            Slash commands (grouped by category)
├── helpers/            Stateless utilities
├── store/              SQLite schemas and StoreManager
├── config/             Config object and audio filters
├── jobs/               Background tasks
├── scripts/            CI quality gate scripts
└── test/               Tests (unit / integration / integrity)
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for a full layer map and data-flow diagrams.

---

## Adding a New Command

1. **Create the file**: `modules/<category>/<CommandName>.js`

2. **Implement the class**:

```js
import { BaseCommand } from '#engine/BaseCommand';
import { ApplicationCommandOptionType } from 'discord.js';

export default new class MyCommand extends BaseCommand {
  constructor() {
    super({
      name:        'mycommand',
      description: 'Does something useful.',
      cooldown:    5,            // seconds
      voiceRequired:   true,    // user must be in a voice channel
      playerRequired:  false,   // music player must be active
      enabledSlash:    true,
      slashData: {
        name:        'mycommand',
        description: 'Does something useful.',
        options: [
          {
            name:        'input',
            description: 'Some input',
            type:        ApplicationCommandOptionType.String,
            required:    true,
          },
        ],
      },
    });
  }

  async execute(ctx) {
    const input = ctx.options.getString('input');
    await ctx.interaction.reply({ content: `You said: ${input}` });
  }
};
```

3. **Restart the bot** — `CommandRegistry` auto-discovers the new file.

4. **Deploy slash commands** once you are happy:
   ```bash
   node -e "import('#helpers/CommandDeployer').then(m => m.deployCommands())"
   ```

---

## Adding a New Event Listener

Event files live in `listeners/<type>/`. Types are:
- `gateway/` — Discord gateway events (fired by `client`)
- `lavalinkNode/` — Lavalink node events
- `lavalinkPlayer/` — Lavalink player events

**File shape**:
```js
// listeners/gateway/myEvent.js
export default {
  name:  'guildCreate',   // event name
  once:  false,            // use client.once() instead of client.on()
  async execute(guild, client) {
    // handler body
  },
};
```

`ListenerLoader` automatically picks up the file on next startup.

---

## Coding Conventions

| Topic | Convention |
|---|---|
| **Module system** | ESM only (`import`/`export`); no `require()` |
| **Imports** | Use `#alias/*` paths (defined in `package.json`) |
| **Logging** | Always use `logger` from `#helpers/ConsoleLogger`; never `console.log` in production code |
| **Error handling** | Wrap async work in `try/catch`; log with `logger.error` and re-throw when the caller needs to know |
| **Promises** | `await` everything; no floating promises in command handlers |
| **Caching** | Cache DB reads with `InMemoryCache`; invalidate caches on writes |
| **Formatting** | Tab indentation, single quotes, trailing commas |

---

## Running Tests

```bash
# All tests
npm test

# By suite
npm run test:unit
npm run test:integration
npm run test:integrity
```

See [TESTING.md](./TESTING.md) for what each suite covers and how to add new tests.

---

## Quality Gates

Run the full quality gate before opening a PR:

```bash
npm run quality-gate
```

This runs, in order:
1. **Syntax check** — `node --check` over entry files
2. **Import integrity** — imports every source file to catch broken aliases
3. **Command validation** — loads every command and checks required fields

Individual checks:
```bash
npm run lint            # syntax check all source files
npm run check:imports   # import integrity sweep
npm run check:commands  # command structure validation
```

---

## Pull Request Checklist

- [ ] `npm run quality-gate` passes
- [ ] `npm test` passes
- [ ] New commands have `name`, `description`, `execute()`, and a valid `slashData` block
- [ ] New event listeners export a default object with `name` and `execute()`
- [ ] Logging uses `logger`, not `console.log`
- [ ] No uncaught floating promises in command handlers
- [ ] Cache invalidation called after any write that affects premium or blacklist state
