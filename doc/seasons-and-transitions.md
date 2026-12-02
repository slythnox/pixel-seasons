# Seasons & Smooth Transitions

## Season Configuration Schema (`seasons/*.js`)

Every season factory (`createAutumnSeason`, `createSummerSeason`, `createWinterSeason`) returns an identical tree of RGB arrays (`[r, g, b]`) and scalar parameters:

- **`sky`**: `stops` (4-stop gradient), `sunPos`, `sunCore`, `sunGlow`, `sunRadius`, `rayStrength`, `mistColor`, `mistAlpha`, `cloudColor`, `cloudAlpha`.
- **`lighting`**: `ambientTint`, `gradeWarmth`, `contrast`, `vignetteStrength`.
- **`forest`**: `farRidge`, `midFarTrees` (3 tones), `midShoreTrees` (5 tones), `nearFoliage` (5 tones), `trunkDark`, `trunkMid`, `trunkLight`, `foliageDensity`, `pineRatio`, `swayAmp`, `windSpeed`.
- **`ground`**: `baseDark`, `baseMid`, `baseLight`, `shoreWet`, `grassTips` (3 tones), `rockDark`, `rockLight`, `snowAmount`, `snowColor`, `snowShadow`, `fallenLeafCarpet`.
- **`lake`**: `topRatio`, `bottomRatio`, `deepWater`, `midWater`, `shallowWater`, `reflectionStrength`, `rippleAmp`, `rippleSpeed`, `glintColor`, `glintIntensity`, `iceAmount`, `iceColor`, `iceHighlight`.
- **`particles`**: `density`, `windInfluence`, `leafWeight`, `sparkleWeight`, `snowWeight`, `moteWeight`, `leafColors` (4 tones), `sparkleColor`, `snowColor`.

## Seasonal Characteristics

| Feature | Autumn (`autumn.js`) | Summer (`summer.js`) | Winter (`winter.js`) |
| --- | --- | --- | --- |
| **Sky & Sun** | Indigo dusk → burnt amber/gold horizon (`sunPos: [0.56, 0.43]`) | Teal-cerulean → warm yellow mist (`sunPos: [0.56, 0.31]`) | Arctic slate → frosty silver-blue (`sunPos: [0.56, 0.37]`) |
| **Foliage Density** | `0.96` (burnt orange, amber, crimson, gold) | `1.0` (deep forest green, emerald, lime) | `0.56` (muted dark evergreen + snow caps) |
| **Ground & Snow** | Russet-ochre turf + `0.92` fallen leaf carpet | Lush meadow green (`snowAmount: 0`) | `1.0` snow cover (`#eff6fc` / `#9cb4cc`) |
| **Lake Surface** | Warm dusk mirror (`rippleAmp: 0.85`, `iceAmount: 0`) | Vivid turquoise (`rippleAmp: 1.25`, `glintIntensity: 1.0`) | Frozen ice sheet (`iceAmount: 1.0`, `rippleAmp: 0.14`, ice cracks) |
| **Dominant Particles** | Leaves (`leafWeight: 0.86`, `density: 1.48`) | Sparkles (`sparkleWeight: 0.86`, `density: 0.82`) | Snowflakes (`snowWeight: 0.92`, `density: 1.18`) |

## Smooth Transition State Machine (`seasons/seasonManager.js`)

When the user selects a season:

1. `SeasonManager.transitionTo(seasonId)` snapshots the **current live blended state** (`fromState = cloneSeasonState(activeState)`) rather than snapping to a preset endpoint—so clicking a third season mid-transition retargets seamlessly without visual jumps.
2. Each frame in `SeasonManager.update(rawDt)` advances `transitionElapsed` toward `transitionDuration = 2.4` seconds and applies `easeInOutCubic(progress)`.
3. `interpolateSeasonState(fromState, targetState, eased, activeState)` (`core/colour.js`) recursively walks every scalar, `[r, g, b]` tuple, and color array, **mutating `activeState` in place** so transitions allocate zero per-frame objects.
4. Because foliage densities, snow coverage, ice amount, ripple amplitude, and particle spawn weights all live inside `activeState`, the environment physically transforms alongside its color palette: snow accumulates gradually, ripples calm as ice forms, and particle spawns shift organically as old particles finish their natural lifespan.
