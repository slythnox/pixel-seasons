# Procedural Pixel-Art Seasonal Landscape

A real-time procedural generative-art lakeside landscape rendered on HTML5 Canvas 2D with Vanilla ES Modules, featuring nearest-neighbour pixelation, an independent brightness-responsive circular halftone dot-matrix layer, and smooth transitions between **Autumn**, **Summer**, and **Winter**.

## Project Structure

```text
animation/
├── index.html
├── README.md
├── app.js                      # Application bootstrap & event wiring
├── styles/
│   └── main.css                # Fullscreen stage & minimal dark HUD styling
├── core/
│   ├── animationLoop.js        # Clamped delta-time rAF loop & visibility pause
│   ├── colour.js               # Bayer 4x4 dithering, RGB mixing & state interpolation
│   └── math.js                 # Seeded PRNG, easing & pixel drawing primitives
├── render/
│   ├── halftoneLayer.js        # Brightness-modulated circular LED dot-matrix pass
│   ├── pixelBuffer.js          # Low-resolution offscreen canvas & nearest scaling
│   └── renderer.js             # Master rendering pipeline & quality presets
├── seasons/
│   ├── seasonManager.js        # Season registry & eased crossfade state machine
│   ├── autumn.js               # Autumn palette & leaf-fall parameters
│   ├── summer.js               # Summer palette & sparkle/ripple parameters
│   └── winter.js               # Winter palette, snow & frozen lake parameters
├── ui/
│   └── controls.js             # HUD controls, settings drawer & hotkeys
└── world/
    ├── forest.js               # Multi-layer forest silhouettes, trunks & canopies
    ├── lake.js                 # Scanline reflections, ripples, glints & ice cracks
    ├── landscape.js            # Scene orchestrator & shared wind field
    ├── particles.js            # Pooled leaves, sparkles, snowflakes & motes
    ├── sky.js                  # Dithered sky, sun/moon glow, clouds & light rays
    ├── swing.js                # Harmonic pendulum wooden swing
    └── terrain.js              # Walkable shoreline banks, boulders, grass & reeds
```

## Running Locally

Serve the directory over HTTP (required for ES Modules):

```powershell
python -m http.server 8137
```

Then open `http://127.0.0.1:8137/`.

## Controls & Shortcuts

- `1` / `2` / `3`: Switch between **Autumn**, **Summer**, and **Winter**
- `Space`: Play / Pause
- `F`: Toggle Fullscreen
- `H`: Hide / Show HUD
