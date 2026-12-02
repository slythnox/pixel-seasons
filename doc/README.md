# pixel-seasons Documentation

Technical documentation explaining how **pixel-seasons** is designed, structured, and procedurally rendered in real time using HTML5 Canvas 2D and Vanilla ES Modules.

## Contents

1. **[Architecture & Lifecycle](architecture.md)** — Directory layout, module dependency graph, `AnimationLoop`, responsive DPR sizing, and UI event wiring.
2. **[Rendering Pipeline](rendering-pipeline.md)** — Low-resolution offscreen `PixelBuffer`, nearest-neighbour scaling, Bayer 4x4 ordered dithering, quality presets, and the `Uint32Array` circular `HalftoneLayer`.
3. **[Procedural World & Physics](world-and-physics.md)** — Exact layer compositing order, coherent wind field, sky/sunbeams, forest generation, scanline lake reflections, walkable terrain, pendulum swing physics, and object-pooled weather particles.
4. **[Seasons & Smooth Transitions](seasons-and-transitions.md)** — Season configuration schema, environmental differences across Autumn/Summer/Winter, and zero-allocation recursive interpolation via `SeasonManager`.

## Running Locally

Because the app uses native ES Modules (`<script type="module" src="app.js">`), serve the root directory over HTTP:

```powershell
python -m http.server 8137
```

Then open `http://127.0.0.1:8137/`.
