# Architecture & Lifecycle

## Design Goals

- **Zero external runtime dependencies**: Built solely with HTML5, CSS3, Canvas 2D, and native ES Modules.
- **100% procedural**: No background images, spritesheets, GIFs, or video assets; every sky band, tree, ripple, particle, and halftone dot is computed in real time.
- **Minimal per-frame allocations**: Offscreen canvases, `ImageData` / `Uint32Array` buffers, particle slots, ripple rings, and interpolated season-state objects are pre-allocated and mutated in place.

## Directory Structure

```text
animation/
├── index.html                  # Full-viewport canvas stage & minimal HUD markup
├── app.js                      # Application bootstrap & module wiring
├── styles/main.css             # Dark translucent HUD, settings drawer & responsive rules
├── core/
│   ├── animationLoop.js        # Delta-time rAF loop, speed scale & tab-visibility pause
│   ├── colour.js               # Bayer 4x4 matrix, RGB helpers & in-place state interpolation
│   └── math.js                 # Clamping, easing, seeded PRNG & pixel primitives
├── render/
│   ├── pixelBuffer.js          # Low-resolution offscreen canvas & nearest-neighbour blit
│   ├── halftoneLayer.js        # Brightness-responsive circular LED dot-matrix pass
│   └── renderer.js             # Pipeline coordinator & quality presets
├── seasons/
│   ├── seasonManager.js        # Season registry & 2.4s eased transition state machine
│   ├── autumn.js               # Autumn palette & environmental parameters
│   ├── summer.js               # Summer palette & environmental parameters
│   └── winter.js               # Winter palette & environmental parameters
├── world/
│   ├── landscape.js            # Master layer orchestrator & shared wind field
│   ├── sky.js                  # Stepped sky, sun/moon glow, clouds, mist & sunbeams
│   ├── forest.js               # Distant silhouettes, embedded trunks, boughs & canopies
│   ├── lake.js                 # Scanline reflections, pooled ripples, glints & winter ice
│   ├── terrain.js              # Walkable shoreline banks, boulders, grass, ferns & reeds
│   ├── swing.js                # Dual-rope harmonic pendulum swing
│   └── particles.js            # 380-slot pre-allocated particle pool
└── ui/
    └── controls.js             # DOM event listeners, sliders & keyboard shortcuts
```

## Module Data Flow

```text
app.js
 ├── Renderer (render/renderer.js)
 │    ├── PixelBuffer (render/pixelBuffer.js)   --> sceneCanvas -> displayCanvas
 │    └── HalftoneLayer (render/halftoneLayer.js) --> sceneCanvas -> htCanvas -> displayCanvas
 ├── SeasonManager (seasons/seasonManager.js)   --> maintains activeState in place
 ├── ParticlePool (world/particles.js)
 ├── LandscapeScene (world/landscape.js)
 │    ├── SkyLayer (world/sky.js)
 │    ├── ForestLayer (world/forest.js)
 │    ├── LakeLayer (world/lake.js)
 │    ├── TerrainLayer (world/terrain.js)
 │    └── SwingLayer (world/swing.js)
 ├── AnimationLoop (core/animationLoop.js)
 └── initControls (ui/controls.js)
```

## Central Animation Loop (`core/animationLoop.js`)

`AnimationLoop` drives simulation and rendering via `requestAnimationFrame`:

1. **Delta-time clamping**: Computes `rawDt = (now - lastTimestamp) / 1000` clamped to `[0.001, 0.05]` seconds so switching tabs or throttling never causes large physics jumps.
2. **Speed & pause control**: Scales simulation `dt = paused ? 0 : rawDt * speed` and accumulates `elapsedTime += dt`.
3. **Background tab throttling**: Subscribes to `document.visibilitychange`. When `document.hidden` becomes `true`, it cancels any pending `requestAnimationFrame` callback; when visible again, it resets `lastTimestamp` and resumes.
4. **Static redraw guard**: In `app.js`, when `paused` is active (`dt === 0`), the loop avoids unnecessary redraws unless a user changes season, pixel size, halftone intensity, dot radius, or quality preset (`needsStaticRedraw = true`).

## Responsive Sizing & Controls (`app.js`, `ui/controls.js`)

- **Resize & orientation handling**: `window.resize` and `orientationchange` invoke `renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1)`.
- **Automatic mobile preset**: `initControls` checks `window.matchMedia('(max-width: 768px)')` on startup and automatically selects the `balanced` quality preset on narrower screens.
- **Minimal DOM updates**: Sliders and buttons only update their `<output>` labels or `aria-pressed` / `aria-expanded` attributes on explicit user input or `fullscreenchange` events—never inside the animation loop.
- **Keyboard shortcuts**: `1`/`2`/`3` select Autumn/Summer/Winter, `Space` toggles play/pause, `F` toggles fullscreen, and `H` hides/shows the floating HUD.
