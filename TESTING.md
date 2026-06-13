# Testing — Napster Music

## Overview

Napster Music uses **Node.js built-in test runner** (`node:test`). No additional test framework is required.

---

## Running Tests

```bash
# Full suite
npm test

# By type
npm run test:unit        # helpers and controllers in isolation
npm run test:integration # real file-system, stub Discord client
npm run test:integrity   # import sweep across all source files
```

---

## Test Suites

### Unit Tests (`test/unit/`)

Pure unit tests with zero I/O. No real Discord connections, SQLite files, or Lavalink nodes.

| File | What is tested |
|---|---|
| `InMemoryCache.test.js` | All public methods: `set`, `get`, `has`, `delete`, `deleteByPrefix`, `deleteBySuffix`, `deleteByPredicate`, `sweep`, `destroy`, `getOrSet`, TTL expiry |
| `ConfigValidator.test.js` | `validateEnv()` with stubs for `process.exit` and `console` — required vars missing, whitespace-only values, optional var warnings |
| `CommandRegistry.test.js` | Constructor state, `_recursivelyLoad()` with a temp fixture directory, `_finalizeSlashCommands()` grouping logic, `reloadAllCommands()` return shape |
| `StoreManager.test.js` | All proxy delegation methods (guild / user / premium / scores) using in-memory stubs; `closeAll()` coverage |

### Integration Tests (`test/integration/`)

Tests that import real production code and exercise it against the live file structure, using stub Discord clients where needed.

| File | What is tested |
|---|---|
| `ListenerLoader.test.js` | Handler registration, `getAvailableEventTypes()`, `getHandlers()`, `loadAllEvents()` return value |
| `CommandLoading.test.js` | Every `.js` file under `modules/` is imported and validated for `name`, `description`, and `execute` |

### Integrity Tests (`test/integrity/`)

Auto-discovery sweep — does not test behaviour, only import health.

| File | What is tested |
|---|---|
| `ImportIntegrity.test.js` | Every file in `helpers/`, `controllers/`, `engine/`, `config/` is imported; exits if `ERR_MODULE_NOT_FOUND` or `SyntaxError` is thrown |

---

## Test Design Principles

1. **No real I/O in unit tests** — SQLite files, Discord connections, and write-streams are always stubbed.
2. **No `process.exit()` in tests** — `ConfigValidator` tests stub `process.exit` to capture exit codes without killing the runner.
3. **Sweep timers disabled** — `InMemoryCache` tests pass `sweepInterval=0` to avoid timer handle leaks.
4. **Temp directories** — `CommandRegistry` tests create a `tmp` directory for fixture commands and clean it up after.
5. **Tolerant of runtime errors in integrity tests** — `ImportIntegrity` only fails on `ERR_MODULE_NOT_FOUND` and `SyntaxError`; missing env vars or network errors are tolerated.

---

## Adding a New Test

### Unit test

1. Create `test/unit/<ClassName>.test.js`.
2. Import the class directly via a relative path (e.g. `../../helpers/MyHelper.js`).
3. Use `describe` / `it` from `node:test` and `assert` from `node:assert/strict`.
4. If the class opens I/O at import time, create a stub instead (see `StoreManager.test.js` for the pattern).

### Integration test

1. Create `test/integration/<Feature>.test.js`.
2. Import production code with relative paths.
3. Provide a minimal stub client where Discord types are expected.
4. Assertions should validate real file-system outcomes (e.g. files discovered, events registered).

### Template

```js
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MyClass } from '../../helpers/MyClass.js';

describe('MyClass', () => {
  let instance;

  before(() => {
    instance = new MyClass();
  });

  after(() => {
    instance.destroy?.();
  });

  it('does what it says', () => {
    assert.strictEqual(instance.doThing(), expectedValue);
  });
});
```

---

## CI Integration

The test suite is part of the quality gate:

```bash
npm run quality-gate    # syntax + imports + commands (fast, no test runner)
npm test                # full test suite
```

In CI pipelines, run both:

```yaml
# Example GitHub Actions step
- run: npm run quality-gate
- run: npm test
```

---

## Coverage Estimate

| Area | Estimated Coverage |
|---|---|
| `InMemoryCache` | ~95% (all public methods + edge cases) |
| `ConfigValidator` | ~90% (all code paths exercised) |
| `CommandRegistry` | ~75% (loading, finalization, reload; hot-reload excluded) |
| `StoreManager` | ~90% (all proxy methods; `#initDatabases` excluded) |
| `ListenerLoader` | ~60% (structure + success path; failure paths excluded) |
| Command files | ~30% (import + shape validation; no execution) |
| Overall | ~40–50% (source-line estimate) |

Full execution coverage would require a live Discord + Lavalink environment.
