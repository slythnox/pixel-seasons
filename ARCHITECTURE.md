# Napster Music — Architecture

## Overview

Napster Music is a production Discord music bot built for scale (100k+ guilds). It streams audio via **Lavalink** nodes, manages guild data with **SQLite**, and uses **discord.js v14** with discord-hybrid-sharding for multi-process deployment.

```
┌─────────────────────────────────────────────────────────────────┐
│                        cluster.js                               │
│              discord-hybrid-sharding ClusterManager             │
└──────────────────────────┬──────────────────────────────────────┘
                           │  spawns N workers
              ┌────────────▼────────────┐
              │        main.js          │
              │  env validation → boot  │
              └────────────┬────────────┘
                           │
              ┌────────────▼────────────┐
              │     NapsterClient       │  extends discord.js Client
              │  engine/NapsterClient   │
              └──┬──────┬───────┬───────┘
                 │      │       │
      ┌──────────▼─┐  ┌─▼────┐ ┌▼──────────────┐
      │  AudioCtrl │  │  DB  │ │ CommandRegistry│
      │  Lavalink  │  │Store │ │ ListenerLoader │
      └────────────┘  └──────┘ └───────────────┘
```

---

## Layer Map

| Layer | Directory | Responsibility |
|---|---|---|
| **Entry** | `cluster.js`, `main.js` | Process launch, env validation, signal handling |
| **Engine** | `engine/` | `NapsterClient` (DI root), `BaseCommand` base class |
| **Controllers** | `controllers/` | `CommandRegistry`, `AudioController`, `PlaybackController`, `QueueController`, `PlaybackWatchdog` |
| **Listeners** | `listeners/` | Discord Gateway events, Lavalink node/player events |
| **Modules** | `modules/` | Individual slash commands (playback, admin, config, integration, telemetry) |
| **Helpers** | `helpers/` | Stateless utilities: caching, guards, Spotify, HTTP, formatting |
| **Store** | `store/` | SQLite schemas (Guild, User, Premium, Scores), `StoreManager` façade |
| **Config** | `config/` | Environment-sourced config object, audio filter presets |
| **Jobs** | `jobs/` | Background recurring tasks |
| **Scripts** | `scripts/` | CI quality gate scripts |
| **Tests** | `test/` | Unit, integration, integrity tests |

---

## Core Subsystems

### 1. Command Pipeline

```
Discord Interaction
        │
        ▼
interactionCreate listener (gateway/music/interactionCreate.js)
        │
        ▼
CommandRegistry.commands.get(commandName)
        │
        ▼
runGuards(interaction, command, { client })    ← helpers/RequestGuards.js
  • guardCooldown       (ThrottleManager)
  • guardBlacklist      (InMemoryCache + SQLite)
  • guardMaintenance
  • guardOwnerOnly
  • guardUserPermissions
  • guardBotPermissions
  • guardPremium        (InMemoryCache + SQLite)
  • guardVoiceChannel
  • guardSameVoiceChannel
  • guardPlayerRequired
  • guardPlayingRequired
        │
        ▼  (all guards pass)
RequestContext created
        │
        ▼
command.execute(ctx)
```

### 2. Caching Architecture

| Cache | File | TTL | Key Format | Purpose |
|---|---|---|---|---|
| `premiumCache` | `GuardCaches.js` | 60s | `userId:guildId` | Avoid DB reads for premium checks |
| `blacklistCache` | `GuardCaches.js` | 120s | `user:id` / `guild:id` | Avoid DB reads for blacklist checks |
| `searchCache` | `SpotifyClient.js` | 60s | `sp:query` | Deduplicate Spotify search queries |

Cache invalidation is **explicit**: `invalidatePremiumCache()` and `invalidateBlacklistCache()` are called from `StoreManager` on write operations.

### 3. Database Layer

- **Backend**: `better-sqlite3` (synchronous) with WAL journal mode.
- **Schemas**: `GuildSchema`, `UserSchema`, `PremiumSchema`, `ScoresSchema` each extend `SqliteStore`.
- **Async API**: `SqliteStore` spawns a Worker thread lazily for non-blocking reads (`getAsync`, `allAsync`, `execAsync`). Worker requests have a **30-second hard timeout** to prevent hanging promises.
- **Façade**: `StoreManager` aggregates all schemas and exposes proxy methods; imported as `db` singleton.

### 4. Audio System

- **Lavalink client**: `lavalink-client` v2 handles node connections, player lifecycle, and queue management.
- **AudioController**: wraps the Lavalink client; registered as `client.music`.
- **PlaybackController**: stateless façade over a `Player` instance, used by command `execute()` methods.
- **PlaybackWatchdog**: monitors idle state and disconnects players after the configured idle timeout.

### 5. Sharding

`cluster.js` uses `discord-hybrid-sharding`. Each worker process runs `main.js` and a full `NapsterClient`. Shard IDs are injected via `getInfo()`. The `client.cluster` property is `null` when running without a ClusterManager (e.g. `node main.js` for development).

---

## Dependency Graph (key files)

```
main.js
  └─ engine/NapsterClient
       ├─ controllers/AudioController
       │    └─ lavalink-client
       ├─ controllers/CommandRegistry
       │    └─ modules/**/*.js  (loaded at startup)
       ├─ listeners/ListenerLoader
       │    ├─ listeners/DiscordGateway.js
       │    ├─ listeners/LavalinkNodeGateway.js
       │    └─ listeners/LavalinkPlayerGateway.js
       ├─ store/StoreManager
       │    ├─ store/schema/GuildSchema.js
       │    ├─ store/schema/UserSchema.js
       │    ├─ store/schema/PremiumSchema.js
       │    └─ store/schema/ScoresSchema.js
       └─ helpers/ConsoleLogger  (singleton, imported by most files)
```

---

## Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `DISCORD_TOKEN` | ✅ | Bot login token |
| `CLIENT_ID` | ✅ | Application ID for slash command registration |
| `OWNER_IDS` | ⚠️ | Comma-separated owner user IDs |
| `LAVALINK_HOST` | ⚠️ | Lavalink node hostname |
| `LAVALINK_PASSWORD` | ⚠️ | Lavalink authentication |
| `SPOTIFY_CLIENT_ID` | ⚠️ | Spotify API integration |
| `SPOTIFY_CLIENT_SECRET` | ⚠️ | Spotify API integration |
| `NODE_ENV` | optional | `development` enables verbose logging |
| `DEBUG` | optional | `true` enables debug log level |
| `WEBHOOK_URL` | optional | Discord webhook for log delivery |

---

## Adding a New Command

1. Create `modules/<category>/<name>.js`
2. Import and extend `BaseCommand` from `#engine/BaseCommand`
3. Set `name`, `description`, `slashData`, and override `execute(ctx)`
4. The `CommandRegistry` auto-discovers and loads it on next startup

---

## Import Aliases

Defined in `package.json` under `"imports"`:

```
#modules/*    → ./modules/*.js
#listeners/*  → ./listeners/*.js
#controllers/* → ./controllers/*.js
#jobs/*       → ./jobs/*.js
#helpers/*    → ./helpers/*.js
#store/*      → ./store/*.js
#config/*     → ./config/*.js
#engine/*     → ./engine/*.js
```
