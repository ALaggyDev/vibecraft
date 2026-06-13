# VibeCraft

A browser-based voxel sandbox built from scratch with TypeScript, Three.js, and
Vite. Chunk storage, terrain generation, meshing, ambient occlusion, collisions,
ray casting, block interaction, and lighting are implemented locally without a
game engine or voxel/physics library.

VibeCraft is vibe-coded using GPT-5.5 to practice vibe coding and test its
coding abilities.

## Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite and click the game to capture the mouse.
For the strongest browser input capture, use **Fullscreen input capture** on the
pause screen. Chrome and other Chromium browsers can then reserve gameplay keys
such as `Ctrl+W` through the Keyboard Lock API. Browsers that do not support it
still fall back to normal pointer lock.

Mouse sensitivity can be adjusted from 0% to 200% on the pause screen. The
setting is saved locally in the browser.

Sound volume can be adjusted or muted on the pause screen. Footsteps, block
interactions, movement, and water use material-specific voxel foley from
Minetest Game. See `public/audio/LICENSE-AUDIO.md` for attribution and license
details.

For a production build:

```bash
npm run build
npm run preview
```

## GitHub Pages

The GitHub Actions workflow in `.github/workflows/deploy-pages.yml` builds and
deploys VibeCraft whenever the repository's default branch is updated. It can
also be run manually from the Actions tab.

Before the first deployment, open the repository's **Settings > Pages** and set
**Source** to **GitHub Actions**.

## Controls

- `WASD`: Move
- Mouse: Look
- `Space`: Jump continuously while held; double-tap to toggle flight
- `Ctrl` or double-tap `W`: Sprint
- `Shift`: Sneak, or descend while flying
- `F`: Toggle flight
- `N`: Toggle collision-free noclip flight
- `E`: Open the creative block inventory; drag blocks to the hotbar or use `1`-`9`
- Hold left mouse: Break the targeted block
- Right mouse: Place the selected block
- Middle mouse: Pick the targeted block into the hotbar
- `1`-`9` or mouse wheel: Select a hotbar slot
- `F1`: Hide the HUD and held item
- `F2`: Save a PNG screenshot
- `F3`: Toggle the debug overlay
- `Esc`: Release the mouse

## Resource Packs

Use **Load resource pack** on the pause screen and select an unpacked resource
pack folder. The loader reads PNG files under:

```text
assets/minecraft/textures/block/
```

It recognizes current block names such as `grass_block_top.png`,
`grass_block_side.png`, `oak_log.png`, `oak_planks.png`, `water_still.png`, and
the other blocks represented in the hotbar/world. Textures are resampled to
16x16 with nearest-neighbor filtering. Animated texture strips use their first
frame, and grayscale grass/leaves receive a plains-style foliage tint.

## Validation

```bash
npm test
npm run benchmark
npm run build
npm run check
```

The invariant suite checks cardinal movement, collision grounding, exact jump
height, swimming and water exits, flight and noclip, voxel ray casting, block
metadata, chunk bounds, cave shape/density, transparent mesh ordering, terrain
height ranges, biome variety, generated bedrock, and that `three` remains the
only browser runtime dependency. The benchmark generates a fixed 64-chunk area
and reports terrain generation time per chunk.

## Implemented Milestones

1. Pointer-lock first-person camera and creative-style fly movement.
2. Streaming 16x16x128 chunks with simplex-noise oceans, plains, forests,
   deserts, snowy hills, true 3D caves, beaches, plants, trees, cacti, and ore
   veins.
3. Face-culled meshes, exact directional face shading, smooth vertex AO, and a
   render distance of 8 chunks.
4. A 0.6x1.8 player AABB with Minecraft movement speeds, gravity, jumping,
   sprinting, sneaking edge protection, and collision.
5. 4.5-block voxel ray casting, timed breaking, ten crack stages, debris
   particles, safe repeated placement, pick-block, target outline, and animated
   first-person arm/block rendering.
6. Gradient sky, stars, drifting square clouds, square sun/moon, underwater fog,
   a 20-minute day/night cycle, F3-style debug data, generated original pixel
   textures, creative inventory, fullscreen keyboard capture, and Java-layout
   resource packs.
