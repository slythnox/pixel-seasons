# Maintenance Guide — Napster Music

## Routine Checklist

| Frequency | Task |
|---|---|
| Daily | Check `logs/error.log` for new ERROR entries |
| Weekly | Verify Lavalink node connectivity; check bot uptime metrics |
| Monthly | Rotate SQLite databases (backup + vacuum); review log file sizes |
| On deploy | Run `npm run quality-gate` before restarting the cluster |

---

## Log Management

Logs are written to the `logs/` directory:

| File | Contents |
|---|---|
| `logs/bot.log` | All log levels (INFO, SUCCESS, WARN, ERROR, DEBUG, PERF) |
| `logs/error.log` | ERROR entries only (duplicated for easy tailing) |

**Rotation**: The logger auto-rotates any file exceeding **5 MB** by renaming it to `bot.log.<timestamp>`. Old rotated files are not automatically deleted — remove them periodically:

```bash
# List old log files
ls logs/*.log.*

# Delete rotated logs older than 30 days (Linux/macOS)
find logs/ -name "*.log.*" -mtime +30 -delete
```

**Tailing in production**:
```bash
tail -f logs/error.log         # errors only
tail -f logs/bot.log           # full stream
grep "ERROR" logs/bot.log      # extract all errors
```

---

## Database Maintenance

Four SQLite databases live in `store/data/`:

| File | Contents |
|---|---|
| `guild.db` | Guild blacklist records |
| `user.db` | User data and blacklist records |
| `premium.db` | Premium grants (user and guild level) |
| `scores.db` | Per-user score (leaderboard data) |

### Backup

```bash
# Simple file copy (safe while bot is offline)
cp store/data/*.db /backup/napster-$(date +%Y%m%d)/

# Online backup (safe while bot is running — WAL mode)
sqlite3 store/data/guild.db ".backup '/backup/guild-$(date +%Y%m%d).db'"
```

### Vacuum (reclaim disk space after deletions)

```bash
# Run periodically — best done while bot is offline
sqlite3 store/data/premium.db "VACUUM;"
sqlite3 store/data/scores.db  "VACUUM;"
```

### Check database integrity

```bash
sqlite3 store/data/guild.db "PRAGMA integrity_check;"
```

---

## Lavalink Node Management

Nodes are configured in `config/config.js` (and via env vars). The bot connects to `node-eu` and `node-us` at startup.

**Adding a node**: Add an entry to `config.nodes` and restart. The lavalink-client handles reconnects automatically (`retryAmount: 5`, `retryDelay: 3000ms`).

**Checking node health**: Node connect/disconnect events are logged by `listeners/lavalinkNode/`. Watch for:
```
[LavalinkNode] Node node-eu disconnected
[LavalinkNode] Node node-eu reconnected
```

**Lavalink plugins**: Ensure the Lavalink server has the required plugins for YouTube, SoundCloud, Spotify, etc. Refer to your Lavalink server's `application.yml`.

---

## Cluster Management

The bot runs via `discord-hybrid-sharding`. Each shard is a separate worker process.

```bash
# Start cluster (production)
npm start

# Development (file-watching, single shard)
npm run dev

# Graceful shutdown
kill -SIGTERM <pid>     # sends SIGTERM → triggers client.cleanup()

# Force kill (not recommended)
kill -SIGKILL <pid>
```

**Respawn**: The ClusterManager is configured with `respawn: true` — if a worker crashes, it is automatically restarted. Monitor with `pm2` or a similar process supervisor in production.

---

## Environment Variable Reference

| Variable | Default | Notes |
|---|---|---|
| `DISCORD_TOKEN` | — | **Required** |
| `CLIENT_ID` | — | **Required** |
| `OWNER_IDS` | `''` | Comma-separated user IDs |
| `LAVALINK_HOST` | `localhost` | Primary Lavalink host |
| `LAVALINK_PORT` | `2333` | Primary Lavalink port |
| `LAVALINK_PASSWORD` | `youshallnotpass` | Primary Lavalink auth |
| `LAVALINK_SECURE` | `false` | Set to `true` for WSS |
| `LAVALINK_EU_*` / `LAVALINK_US_*` | same as above | Per-node overrides |
| `SPOTIFY_CLIENT_ID` | — | Spotify Web API |
| `SPOTIFY_CLIENT_SECRET` | — | Spotify Web API |
| `NODE_ENV` | `development` | Set to `production` in prod |
| `DEBUG` | `false` | `true` enables DEBUG log level |
| `WEBHOOK_URL` | — | Discord webhook for remote log delivery |
| `WEBHOOK_ENABLED` | `true` | Set to `false` to disable webhook logging |
| `BOT_FARM_PROTECTION` | `true` | Block guilds with fewer than `BOT_FARM_MIN_MEMBERS` |
| `BOT_FARM_MIN_MEMBERS` | `5` | Minimum member count to allow bot usage |

---

## Performance Monitoring

### Key metrics to watch

| Metric | How to observe | Alert threshold |
|---|---|---|
| Event loop lag | `perf_hooks.monitorEventLoopDelay` | > 100ms sustained |
| Heap usage | `process.memoryUsage().heapUsed` | > 500 MB |
| SQLite worker timeouts | `logs/error.log` — `SqliteStore worker timeout` | Any occurrence |
| Lavalink reconnects | `logs/bot.log` — node disconnect events | > 3/hour |
| Unhandled rejections | `logs/error.log` — `Unhandled Promise Rejection` | Any occurrence |

### Cache effectiveness

The bot uses three in-memory caches:
- **premiumCache** (60s TTL) — reduces SQLite reads for premium checks
- **blacklistCache** (120s TTL) — reduces SQLite reads for blacklist checks
- **searchCache** (60s TTL) — deduplicates Spotify search queries

If you observe high SQLite read volume, check if the caches are being invalidated too aggressively (e.g. frequent `invalidatePremiumCache` calls).

### Known performance improvement opportunities (not yet implemented)

1. **Spotify token refresh lock** — concurrent requests can trigger a double-refresh of the access token. A simple mutex (using a shared promise) would prevent this.
2. **`guardCooldown` premium double-read** — on a cold cache, the guard reads premium status from SQLite and stores it; `guardPremium` (which runs later) re-reads from the now-warm cache. This is already correct but worth documenting.

---

## Deploying Slash Commands

Slash commands must be deployed to Discord's API whenever the command set changes:

```bash
node -e "
  import('#helpers/CommandDeployer').then(async m => {
    await m.deployCommands();
  });
"
```

Or use the built-in `/slash deploy` admin command (owner-only).

---

## Upgrading Dependencies

```bash
# Check outdated packages
npm outdated

# Update non-breaking
npm update

# Upgrade major versions manually — always test after
npm install discord.js@latest
npm test && npm run quality-gate
```

> [!CAUTION]
> `lavalink-client` and `discord.js` major-version upgrades can break command handling and audio. Always test in a development environment first.
