# Rendering Pipeline

The visual engine separates **pixelated world rendering** from **circular halftone dot-matrix processing**, allowing pixel density and dot-matrix appearance to be configured independently.

```text
Procedural Scene (world/*)
        │  draws onto
        ▼
  sceneCanvas (virtW × virtH)
        ├──► 1. Nearest-neighbour upscale (imageSmoothingEnabled = false) ──► displayCanvas
        │
        └──► 2. Area-averaged downsample (cols × rows)
                    │
                    ▼
             Uint32Array circular dot-mask stamp ──► htCanvas
                    │
                    └──► Alpha-blended overlay (intensity) ──► displayCanvas
```

---

## 1. Low-Resolution Pixelation (`render/pixelBuffer.js`)

Instead of rendering at full screen resolution and applying a blur/pixelate filter afterward, the entire landscape renders directly onto a small offscreen canvas (`sceneCanvas`):

- **Virtual dimensions**:
  ```js
  virtW = Math.max(160, Math.round(viewW / pixelSize))
  virtH = Math.max(100, Math.round(viewH / pixelSize))
  ```
  where `pixelSize` defaults to `4` (configurable from `2` to `10`).
- **Backing canvas DPR**: `displayCanvas` scales with `Math.min(Math.max(1, rawDpr), maxDpr)`.
- **Nearest-neighbour scaling**: `blitToDisplay()` sets `displayCtx.imageSmoothingEnabled = false` and draws `sceneCanvas` across the full `displayCanvas`, producing razor-sharp square pixel edges.
- **CSS fallback**: `.display-canvas` in `styles/main.css` also declares `image-rendering: pixelated; image-rendering: crisp-edges;`.

---

## 2. Ordered Dithering & Colour Utilities (`core/colour.js`)

To preserve authentic pixel-art texture instead of smooth gradients:

- **Bayer 4×4 Matrix (`BAYER_4X4`)**: A normalized 16-entry threshold matrix (`0/16` to `15/16`) sampled via `bayerThreshold(x, y)` using bitmasks `((y & 3) << 2) | (x & 3)`.
- **Quantized transitions**: Used in `SkyLayer` between sky palette bands and in `TerrainLayer` across the sunlit crest (`baseLight`), mid-slope (`baseMid`), and shadowed lower bank (`baseDark`).
- **Pixel-snapped geometry (`core/math.js`)**:
  - `drawPixelLine`: Integer-stepped Bresenham line algorithm used for swing ropes so diagonal lines stay crisp without anti-aliased fringes.
  - `drawPixelCluster`: Horizontal span-sliced elliptical discs with optional sinusoidal edge ruffling (`seed`) for organic foliage silhouettes.

---

## 3. Circular Halftone / Dot-Matrix Layer (`render/halftoneLayer.js`)

Drawing tens of thousands of `ctx.arc()` calls per frame in Canvas 2D would drop below 60 FPS on large displays. `HalftoneLayer` achieves smooth circular dot-matrix rendering with zero per-frame allocations:

1. **Grid & Buffers (`resize`)**:
   - Maintains an offscreen `htCanvas` capped at `maxWidth` (`1440`px in `high`, `1120`px in `balanced`, `800`px in `eco`) while preserving viewport aspect ratio.
   - Divides `htCanvas` into a uniform grid of `cols × rows` cells of size `dotSpacing` (`7`px default; `8`px in `eco`).
   - Maintains a tiny `sampleCanvas` of exact size `cols × rows`.

2. **Precomputed 32-Level Circular Sprite Table (`_rebuildDotMasks`)**:
   - Rebuilt only when `dotSpacing` or `dotRadiusScale` (`0.35`–`1.05`, default `0.82`) changes—never per frame.
   - Generates `LEVELS = 32` `Uint8Array(dotSpacing * dotSpacing)` masks representing luminance levels from dark (`0`) to bright (`31`).
   - Each mask computes radial distance from the cell center with a radius that grows non-linearly with brightness:
     - `minR = (dotSpacing * 0.5) * 0.24 * dotRadiusScale` (preserves subtle dot structure in deep shadows)
     - `maxR = (dotSpacing * 0.5) * 1.04 * dotRadiusScale`
     - `radius = minR + (maxR - minR) * Math.pow(t, 0.78)`
   - Adds a 1.1px anti-aliased edge feather plus a mild central LED hotspot (`coreBoost`).

3. **Per-Frame Luminance Sampling & `Uint32Array` Stamping (`render`)**:
   - Draws `sceneCanvas` into `sampleCanvas` with `imageSmoothingEnabled = true` so each cell averages the underlying pixels cleanly without moiré noise.
   - Reads `sampleData` once (`cols × rows` pixels—typically ~15k–30k pixels).
   - Computes perceived luminance per cell: `lum = (77 * r + 150 * g + 29 * b) >> 8`.
   - Looks up `mask = dotMasks[(lum * 31) >> 8]` and stamps each pixel in the `dotSpacing × dotSpacing` tile directly into `htBuf32` (`Uint32Array` view over `htImageData.data.buffer`, respecting runtime endianness detection via `_detectLittleEndian()`):
     - Dark inter-dot CRT/LED bezel (`gain ≈ 26/256`) where `m === 0`
     - Illuminated LED dot (`gain` up to `(26 + 268)/256`) where `m === 255`
   - Uploads via `putImageData` and blends over `displayCanvas` at `globalAlpha = intensity` (default `0.58`).

---

## 4. Quality Presets (`render/renderer.js`)

| Preset | `maxDpr` | Halftone `maxWidth` | `dotSpacing` | Particle `activeLimit` |
| --- | --- | --- | --- | --- |
| `high` | `2` | `1440` | `7` | `380` |
| `balanced` | `1.5` | `1120` | `7` | `240` |
| `eco` | `1` | `800` | `8` | `140` |
