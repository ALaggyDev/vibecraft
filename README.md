# Voxel Sandbox

A browser-based voxel sandbox built from scratch with TypeScript, Three.js, and
Vite. Chunk storage, terrain generation, meshing, ambient occlusion, collisions,
ray casting, block interaction, and lighting are implemented locally without a
game engine or voxel/physics library.

## Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite and click the game to capture the mouse.

For a production build:

```bash
npm run build
npm run preview
```

## Controls

- `WASD`: Move
- Mouse: Look
- `Space`: Jump; double-tap to toggle flight
- `Ctrl` or double-tap `W`: Sprint
- `Shift`: Sneak, or descend while flying
- `F`: Toggle flight
- Hold left mouse: Break the targeted block
- Right mouse: Place the selected block
- `1`-`9` or mouse wheel: Select a hotbar slot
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
16x16 with nearest-neighbor filtering.

## Implemented Milestones

1. Pointer-lock first-person camera and creative-style fly movement.
2. Streaming 16x16x128 chunks with simplex-noise terrain, water, beaches, trees,
   and coal/iron ore.
3. Face-culled meshes, exact directional face shading, smooth vertex AO, and a
   render distance of 8 chunks.
4. A 0.6x1.8 player AABB with Minecraft movement speeds, gravity, jumping,
   sprinting, sneaking edge protection, and collision.
5. 4.5-block voxel ray casting, timed breaking, ten crack stages, safe placement,
   hotbar selection, target outline, and first-person held-item animation.
6. Fog, drifting square clouds, square sun/moon, a 20-minute day/night cycle,
   F3-style debug data, generated original pixel textures, and resource packs.
