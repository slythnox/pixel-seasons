# Procedural World & Physics

Every frame, `LandscapeScene` (`world/landscape.js`) updates the lake simulation and pooled particles, then renders all world layers in a deliberate depth order onto `sceneCanvas`.

## 1. Coherent Wind Field (`LandscapeScene.windAt`)

All swaying trees, reeds, particles, and the wooden swing sample the same continuous wind function:

```js
windAt(x, y, time) =
  Math.sin(time * 0.72 + x * 0.015 + y * 0.008) * 6.5 +
  Math.sin(time * 1.65 - x * 0.024) * 3.2
```

This creates travelling gusts across the canvas rather than uniform side-to-side oscillation.

## 2. Exact Rendering Order (`LandscapeScene.render`)

1. `SkyLayer.renderSky` — Stepped Bayer-dithered sky, glowing sun/moon disc & concentric halos, drifting pixel clouds.
2. `ForestLayer.renderBackgroundForest` — Far misty ridge, mid-far pines & deciduous silhouettes, and mid-shoreline shaded trees.
3. `SkyLayer.renderShoreMist` — Soft animated mist bands hovering along the far waterline.
4. `ParticlePool.render(..., 0, 0.56)` — Distant particles (`depth < 0.56`) falling behind the foreground tree and swing.
5. `ForestLayer.renderForegroundTrees` — Upper left hero trunk, overhanging branch, sub-twig, right framing tree, and ruffled canopy clusters.
6. `SwingLayer.render` — Drawn before the lake snapshot so the upper ropes/swing contribute naturally to the water reflection.
7. `LakeLayer.render` — Snapshots `0 .. topY` into `reflectionCanvas`, renders water depth gradient, scanline-rippled reflections, surface shimmer, ripples, glints, and winter ice.
8. `TerrainLayer.render` — Undulating left/right banks, embeds lower trunk collars (`forest.renderHeroTrunkBase`), turf/snow collar, swing ground shadow, faceted boulders, fallen leaves, grass tufts, ferns, and curving reeds.
9. `SwingLayer.render` — Re-drawn cleanly in front of the lake, frozen ice, and shoreline so ropes and seat are never occluded.
10. `SkyLayer.renderAtmosphericLighting` — Diagonal volumetric light rays (`globalCompositeOperation = 'screen'`).
11. `ParticlePool.render(..., 0.56, 1.05)` — Near foreground particles (`depth >= 0.56`) passing in front of trees, swing, and banks.
12. `SkyLayer.renderVignette` — Subtle dark pixel edge framing.

---

## 3. Layer Implementations

### Sky & Lighting (`world/sky.js`)
- **Quantized Dithered Sky**: Divides sky height (`lake.topRatio * virtH`) into `2px` horizontal bands, quantizes transitions into `5` steps per color stop, and applies `bayerThreshold(x, y)` inside `[0.22, 0.78]` transition zones.
- **Sun / Moon**: Draws three translucent stepped halo discs (`2.7×`, `1.85×`, `1.25×` base radius) around a solid core (`0.65×`).
- **Clouds**: Stepped pixel-art cloud silhouettes wrapping seamlessly across `(nx + time * speed) % 1.25 - 0.12`.
- **Volumetric Rays**: Four polygonal shafts radiating from `sunPos` downward across the lake cove, pulsing gently out of phase.

### Forest & Hero Tree (`world/forest.js`)
- **Deterministic Generation**: Uses `createSeededRandom(133742)` inside `ensureLayout(virtW, virtH)`, caching silhouettes until virtual resolution changes.
- **Background Depth**:
  - *Far ridge*: Continuous polyline dipping gently around `nx = 0.56` to frame the sun over the cove.
  - *Mid-far treeline*: Mix of 3-tier pines and rounded clusters scaled slightly smaller near the central cove opening.
  - *Mid-shoreline trees*: Multi-cluster deciduous crowns shaded relative to `sunPos[0]` plus 4-tier pines, receiving dual-tone snow caps (`snowShadow` + `snowColor`) when `snowAmount > 0.15`.
- **Foreground Hero Tree & Anchors**:
  - `getSwingAnchors` computes subtle branch sway (`branchSwayX`, `branchSwayY`) and returns exact rope attachment points on the overhanging branch (`nx = 0.232` and `0.295`, `ny = 0.252`).
  - `renderHeroTrunkBase` draws exponentially flared lower trunk collars with vertical bark ridges, rendered inside `TerrainLayer` just beneath foreground turf/grass collars so trunks sit naturally in the ground without exposed roots.
  - Canopy clusters (`62` left + `40` right) use `densityGate` and `foliageDensity` so Autumn and Summer appear lush while Winter thins naturally.

### Lake & Reflections (`world/lake.js`)
- **Scanline Reflections**: Copies the upper scene (`0 .. topY`) into an offscreen `reflectionCanvas`, then draws each `1px` water row from `srcY` with horizontal wave offset:
  ```js
  wave1 = Math.sin(row * 0.46 + time * 2.5 * rSpeed) * 1.15
  wave2 = Math.cos(row * 0.92 - time * 1.85 * rSpeed) * 0.65
  dx = Math.round((wave1 + wave2) * rippleAmp * (1 - iceAmount * 0.88) * depthFactor)
  ```
- **Pooled Ripples (`MAX_RIPPLES = 14`)**: Fixed pool of elliptical expanding rings triggered both periodically by ambient breeze (`nextAmbientRipple`) and when falling Autumn leaves touch the lake (`onWaterImpact`).
- **Sparkling Glints (`GLINT_COUNT = 46`)**: Deterministic seeds clustered around `sunPos[0]`, widening toward the foreground and flickering via `Math.sin(time * speed + phase)`.
- **Winter Ice (`iceAmount`)**: Blends a translucent ice sheet (`iceColor`), diagonal frost streaks, and jagged pixel fracture lines while attenuating wave distortion and ripples.

### Walkable Terrain & Botanicals (`world/terrain.js`)
- **Shoreline Profile (`bankHeightAt`)**: Forms a gently sloping, walkable left headland (`nx = 0 .. 0.32` at `virtH * 0.745..0.78`) directly beneath the swing before dipping into the central lake cove (`0.46 .. 0.64`), mirrored by a rising right bank (`0.64 .. 1.00`).
- **Painterly Bank Shading**: Draws a `shoreWet` waterline edge, dithered sunlit crest (`baseLight` → `baseMid`), and shadowed lower bank (`baseDark`), plus a soft elliptical shadow beneath the swing seat.
- **Boulder Clusters & Flora**: Uses `createSeededRandom(918273)` for 3-stone faceted shoreline boulders, multi-blade swaying grass tufts, root-hollow fern clusters, curving shoreline reeds with cattail tips, and fallen Autumn leaf litter.

### Wooden Swing (`world/swing.js`)
- **Levelled Dual-Rope Pendulum**: Computes separate rest lengths (`ropeLenL = restSeatY - anchors.left.y`, `ropeLenR = restSeatY - anchors.right.y`, with `restSeatY = virtH * 0.665`) so the wooden seat stays horizontal even when branch attachment points differ in height.
- **Trigonometric Motion**:
  - Primary pendulum oscillation (`0.085 * sin(time * 1.38)`)
  - Secondary harmonic sway (`0.025 * sin(time * 0.58 + 1.2)`)
  - Wind-gust deflection (`gust * 0.018 * windSpeed`)
  - Subtle 2.5D forward/back depth perspective (`cos(time * 1.38) * 0.035`).
- **Rendering**: Draws branch rope knots, pixel-snapped Bresenham ropes (`drawPixelLine`), a 3-tone wooden plank (`woodTop`, `woodFront`, `woodShadow`), seat tie knots, and a winter snow strip (`snowAmount > 0.2`).

### Object-Pooled Particles (`world/particles.js`)
- **Zero-Allocation Pool (`MAX_POOL = 380`)**: All particle structs are created once at startup and recycled via `active` flags.
- **Four Particle Modes**:
  - `KIND_LEAF`: Tumbling fall with sinusoidal flutter (`flutterFreq`, `flutterAmp`) and 2D flip rotation (`cos(rot)`, `sin(rot)`). Mid/near leaves hitting the open lake invoke `onWaterImpact(x, y)`.
  - `KIND_SPARKLE`: Buoyant summer pollen/firefly motes drifting gently upward/sideways with pulsing brightness.
  - `KIND_SNOW`: Three simulated depth behaviors (`speedScale = 0.45 + depth * 0.95`), where near flakes (`size = 2`) fall faster and catch stronger wind drift than tiny distant flakes.
  - `KIND_MOTE`: Subtle ambient floating dust/mist specks.
