import * as THREE from "three";
import {
  BlockId,
  BLOCKS,
  isCollidable,
  isOccluder,
} from "../src/blocks";
import { Chunk, TerrainGenerator } from "../src/chunk";
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT } from "../src/constants";
import { ambientOcclusion } from "../src/lighting";
import {
  DEFAULT_MOUSE_SENSITIVITY,
  movementToWorld,
} from "../src/player";
import { movementSoundMode, soundMaterialForBlock } from "../src/audio";
import { Player } from "../src/player";
import { raycastVoxels } from "../src/raycast";
import { ChunkMesher, createVoxelMaterial } from "../src/mesher";
import { Interactions } from "../src/interactions";
import { createStarMaterial } from "../src/sky";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const equal = (actual: unknown, expected: unknown, message: string): void => {
  assert(
    Object.is(actual, expected),
    `${message}: expected ${String(expected)}, received ${String(actual)}`,
  );
};

const deepEqual = (
  actual: readonly unknown[],
  expected: readonly unknown[],
  message: string,
): void => {
  assert(
    actual.length === expected.length &&
      actual.every((value, index) => Object.is(value, expected[index])),
    `${message}: expected [${expected.join(", ")}], received [${actual.join(", ")}]`,
  );
};

const closeTo = (
  actual: number,
  expected: number,
  message: string,
  tolerance = 1e-8,
): void => {
  assert(
    Math.abs(actual - expected) < tolerance,
    `${message}: expected ${expected}, received ${actual}`,
  );
};

const movementCases = [
  { yaw: 0, expected: [0, -1], name: "north" },
  { yaw: -Math.PI / 2, expected: [1, 0], name: "east" },
  { yaw: Math.PI, expected: [0, 1], name: "south" },
  { yaw: Math.PI / 2, expected: [-1, 0], name: "west" },
] as const;

for (const testCase of movementCases) {
  const result = movementToWorld(new THREE.Vector2(0, -1), testCase.yaw);
  closeTo(result.x, testCase.expected[0], `W faces ${testCase.name} on X`);
  closeTo(result.y, testCase.expected[1], `W faces ${testCase.name} on Z`);
}

const blocks = new Map<string, BlockId>([["3,2,-1", BlockId.Stone]]);
const fakeWorld = {
  getBlock: (x: number, y: number, z: number): BlockId =>
    blocks.get(`${x},${y},${z}`) ?? BlockId.Air,
};
const hit = raycastVoxels(
  fakeWorld as never,
  new THREE.Vector3(0.5, 2.5, -0.5),
  new THREE.Vector3(1, 0, 0),
  4.5,
);
assert(hit, "voxel ray should hit the test stone");
deepEqual([hit.x, hit.y, hit.z], [3, 2, -1], "voxel hit position");
deepEqual(hit.normal.toArray(), [-1, 0, 0], "voxel hit normal");
closeTo(hit.distance, 2.5, "voxel ray distance");

const interactionBlocks = new Map<string, BlockId>([
  ["0,1,0", BlockId.Stone],
]);
const placedBlocks: string[] = [];
const placedSoundBlocks: BlockId[] = [];
const interactionWorld = {
  getBlock: (x: number, y: number, z: number): BlockId =>
    interactionBlocks.get(`${x},${y},${z}`) ?? BlockId.Air,
  setBlock: (x: number, y: number, z: number, block: BlockId): boolean => {
    interactionBlocks.set(`${x},${y},${z}`, block);
    placedBlocks.push(`${x},${y},${z}`);
    return true;
  },
};
const interactionCamera = new THREE.PerspectiveCamera();
interactionCamera.position.set(0.5, 1.5, 2.5);
interactionCamera.rotation.set(0, 0, 0);
const interactionInput = {
  mousePressed: new Set([2]),
  mouseButtons: new Set([2]),
};
const interactions = new Interactions(
  interactionWorld as never,
  {
    camera: interactionCamera,
    intersectsBlock: () => false,
  } as never,
  interactionInput as never,
  { stages: Array.from({ length: 10 }, () => new THREE.Texture()) } as never,
  { spawn: () => undefined } as never,
  () => BlockId.Dirt,
  () => undefined,
  () => undefined,
  {
    place: (block) => placedSoundBlocks.push(block),
  },
);
interactions.update(1 / 60);
interactionInput.mousePressed.clear();
interactionInput.mouseButtons.clear();
interactionInput.mousePressed.add(2);
interactionInput.mouseButtons.add(2);
interactions.update(1 / 60);
deepEqual(
  placedBlocks,
  ["0,1,1", "0,1,2"],
  "each distinct right click should place immediately despite repeat cooldown",
);
deepEqual(
  placedSoundBlocks,
  [BlockId.Dirt, BlockId.Dirt],
  "successful placements should emit material sound hooks",
);

equal(BLOCKS.length, Object.keys(BlockId).length / 2, "block registry length");
BLOCKS.forEach((definition, index) => {
  equal(definition.id, index, `block registry index ${index}`);
});
equal(isCollidable(BlockId.TallGrass), false, "grass collision");
equal(BLOCKS[BlockId.TallGrass].replaceable, true, "grass replacement");
equal(isOccluder(BlockId.TallGrass), false, "short grass ambient occlusion");
equal(isOccluder(BlockId.Dandelion), false, "flower ambient occlusion");
equal(isOccluder(BlockId.Poppy), false, "flower ambient occlusion");
equal(BLOCKS[BlockId.Water].liquid, true, "water liquid property");
equal(soundMaterialForBlock(BlockId.Grass), "grass", "grass sound material");
equal(soundMaterialForBlock(BlockId.Stone), "stone", "stone sound material");
equal(soundMaterialForBlock(BlockId.OakLog), "wood", "wood sound material");
equal(soundMaterialForBlock(BlockId.Glass), "glass", "glass sound material");
equal(
  movementSoundMode(true, true, false),
  "walk",
  "seafloor movement should use footsteps",
);
equal(
  movementSoundMode(true, false, false),
  "swim",
  "free water movement should use swimming sounds",
);
equal(
  movementSoundMode(true, false, true),
  "air",
  "flight through water should not emit swimming strokes",
);
closeTo(BLOCKS[BlockId.Stone].breakTime, 7.5, "stone hand-mining time");
closeTo(BLOCKS[BlockId.CoalOre].breakTime, 15, "ore hand-mining time");

const chunk = new Chunk(-2, 3);
chunk.set(0, 0, 0, BlockId.Bedrock);
chunk.set(CHUNK_SIZE - 1, WORLD_HEIGHT - 1, CHUNK_SIZE - 1, BlockId.Glass);
equal(chunk.get(0, 0, 0), BlockId.Bedrock, "chunk lower corner");
equal(
  chunk.get(CHUNK_SIZE - 1, WORLD_HEIGHT - 1, CHUNK_SIZE - 1),
  BlockId.Glass,
  "chunk upper corner",
);
equal(chunk.maxY, WORLD_HEIGHT - 1, "chunk maximum occupied height");
chunk.set(CHUNK_SIZE - 1, WORLD_HEIGHT - 1, CHUNK_SIZE - 1, BlockId.Air);
equal(chunk.maxY, 0, "chunk height shrinks after removing its highest block");
equal(chunk.get(-1, 10, 0), BlockId.Air, "out-of-range chunk read");

const generator = new TerrainGenerator();
const biomes = new Set<string>();
let minimumHeight = Infinity;
let maximumHeight = -Infinity;
for (let z = -512; z <= 512; z += 32) {
  for (let x = -512; x <= 512; x += 32) {
    const height = generator.heightAt(x, z);
    assert(height > 0 && height < WORLD_HEIGHT - 10, "height bounds");
    minimumHeight = Math.min(minimumHeight, height);
    maximumHeight = Math.max(maximumHeight, height);
    biomes.add(generator.biomeAt(x, z));
  }
}
assert(minimumHeight < SEA_LEVEL, "terrain should generate oceans");
assert(maximumHeight > SEA_LEVEL + 18, "terrain should generate tall hills");
assert(biomes.size >= 3, "terrain sample should contain at least three biomes");

const foliageWorld = {
  getBlock: (x: number, y: number, z: number): BlockId =>
    x === 1 && y === 1 && z === 0 ? BlockId.TallGrass : BlockId.Air,
  getTerrainHeight: () => 0,
};
closeTo(
  ambientOcclusion(
    foliageWorld,
    0,
    0,
    0,
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
    1,
    1,
  ),
  1,
  "foliage should not darken adjacent block vertices",
);

const shallowFloor = { sand: 0, gravel: 0 };
const deepFloor = { sand: 0, gravel: 0 };
const boundaryChanges = [0, 0, 0];
const boundarySamples = [0, 0, 0];
for (let z = -384; z <= 384; z += 2) {
  for (let x = -384; x <= 384; x += 2) {
    const height = generator.heightAt(x, z);
    if (height >= SEA_LEVEL) continue;
    const floor = generator.seabedAt(x, z);
    const counts = SEA_LEVEL - height <= 4 ? shallowFloor : deepFloor;
    if (floor === BlockId.Sand) counts.sand += 1;
    if (floor === BlockId.Gravel) counts.gravel += 1;

    const nextHeight = generator.heightAt(x + 1, z);
    if (nextHeight >= SEA_LEVEL) continue;
    const residue = ((x % 3) + 3) % 3;
    boundarySamples[residue] += 1;
    if (floor !== generator.seabedAt(x + 1, z)) {
      boundaryChanges[residue] += 1;
    }
  }
}
assert(
  shallowFloor.sand > shallowFloor.gravel * 4,
  "shallow ocean floors should be predominantly sand",
);
assert(
  deepFloor.gravel > deepFloor.sand * 4,
  "deep ocean floors should be predominantly gravel",
);
assert(
  shallowFloor.gravel > 100 && deepFloor.sand > 100,
  "seabeds should contain occasional contrasting material patches",
);
const boundaryRates = boundaryChanges.map(
  (changes, index) => changes / boundarySamples[index],
);
assert(
  Math.max(...boundaryRates) - Math.min(...boundaryRates) < 0.015,
  "seabed transitions should not align to a repeating three-block grid",
);

let caveSamples = 0;
let caveCells = 0;
let caveTransitions = 0;
for (let z = -96; z <= 96; z += 8) {
  for (let x = -96; x <= 96; x += 8) {
    let previousCave = generator.caveAt(x, 8, z);
    for (let y = 8; y <= 56; y += 4) {
      const cave = generator.caveAt(x, y, z);
      caveSamples += 1;
      caveCells += Number(cave);
      if (cave !== previousCave) caveTransitions += 1;
      previousCave = cave;
    }
  }
}
assert(caveCells / caveSamples > 0.025, "caves should not be vanishingly rare");
assert(caveCells / caveSamples < 0.22, "caves should not hollow out the world");
assert(caveTransitions > 80, "caves should vary vertically instead of forming a flat cut");

const generated = new Chunk(0, 0);
generator.generate(generated);
equal(generated.generated, true, "chunk generation state");
for (let z = 0; z < CHUNK_SIZE; z += 1) {
  for (let x = 0; x < CHUNK_SIZE; x += 1) {
    equal(generated.get(x, 0, z), BlockId.Bedrock, "bedrock floor");
  }
}

const transparentChunk = new Chunk(0, 0);
transparentChunk.set(0, 1, 0, BlockId.Glass);
transparentChunk.set(1, 1, 0, BlockId.Water);
transparentChunk.generated = true;
const meshWorld = {
  getBlock: (x: number, y: number, z: number): BlockId =>
    transparentChunk.get(x, y, z),
  getTerrainHeight: () => 1,
  getBiome: () => "Plains",
};
const fakeAtlas = {
  texture: null,
  uv: () => [0, 0, 1, 1] as const,
};
const opaqueMaterial = createVoxelMaterial(fakeAtlas as never, false);
const transparentMaterial = createVoxelMaterial(fakeAtlas as never, true);
new ChunkMesher(
  meshWorld,
  fakeAtlas as never,
  opaqueMaterial,
  transparentMaterial,
).mesh(transparentChunk);
deepEqual(
  transparentChunk.group.children.map((child) => child.renderOrder),
  [1, 2],
  "water and glass should be separate ordered meshes",
);
equal(transparentMaterial.depthWrite, false, "transparent voxels should not write depth");
equal(
  transparentMaterial.side,
  THREE.DoubleSide,
  "transparent voxel faces should render from underwater and inside glass",
);
equal(
  createStarMaterial().depthTest,
  true,
  "stars should be depth-tested behind world geometry",
);

const playerKeys = new Set<string>();
const playerPressed = new Set<string>();
const fakeInput = {
  mouseDX: 0,
  mouseDY: 0,
  flightTapped: false,
  sprintTapped: false,
  isDown: (code: string) => playerKeys.has(code),
  wasPressed: (code: string) => playerPressed.has(code),
};
let waterMode = false;
let ledgeMode = false;
let wallMode = false;
const flatWorld = {
  getBlock: (x: number, y: number, _z: number): BlockId => {
    if (wallMode && x === 2 && y >= 1 && y <= 3) return BlockId.Stone;
    if (ledgeMode && x === 1 && y === 1) return BlockId.Stone;
    if (y <= 0) return BlockId.Stone;
    if (waterMode && (!ledgeMode || x <= 0) && y <= (ledgeMode ? 1 : 2)) {
      return BlockId.Water;
    }
    return BlockId.Air;
  },
  getTerrainHeight: () => 0,
  findSpawn: () => new THREE.Vector3(0.5, 1, 0.5),
};
const camera = new THREE.PerspectiveCamera();
const player = new Player(camera, flatWorld as never, fakeInput as never);
player.mouseSensitivity = DEFAULT_MOUSE_SENSITIVITY * 2;
fakeInput.mouseDX = 10;
fakeInput.mouseDY = -5;
player.update(0);
closeTo(
  player.yaw,
  -10 * DEFAULT_MOUSE_SENSITIVITY * 2,
  "adjustable horizontal mouse sensitivity",
);
closeTo(
  player.pitch,
  5 * DEFAULT_MOUSE_SENSITIVITY * 2,
  "adjustable vertical mouse sensitivity",
);
fakeInput.mouseDX = 0;
fakeInput.mouseDY = 0;
player.mouseSensitivity = DEFAULT_MOUSE_SENSITIVITY;
player.yaw = 0;
player.pitch = 0;
player.position.set(0.5, 1, 0.5);
for (let frame = 0; frame < 5; frame += 1) player.update(1 / 60);
assert(player.grounded, "player should settle on the flat floor");
closeTo(player.position.y, 1, "ground collision height", 0.001);

player.yaw = -Math.PI / 2;
playerKeys.add("KeyW");
for (let frame = 0; frame < 60; frame += 1) player.update(1 / 60);
playerKeys.clear();
assert(player.position.x > 4.2, "facing east and holding W should move east");

playerKeys.add("Space");
let jumpPeak = player.position.y;
const jumpStart = player.position.y;
for (let frame = 0; frame < 120; frame += 1) {
  player.update(1 / 120);
  if (frame === 0) playerKeys.delete("Space");
  jumpPeak = Math.max(jumpPeak, player.position.y);
}
assert(player.grounded, "player should land after jumping");
assert(
  Math.abs(jumpPeak - jumpStart - 1.25) < 0.035,
  `jump should rise 1.25 blocks, received ${(jumpPeak - jumpStart).toFixed(3)}`,
);

playerKeys.add("Space");
let heldJumpCount = 0;
let previouslyGrounded = player.grounded;
for (let frame = 0; frame < 360; frame += 1) {
  player.update(1 / 120);
  if (previouslyGrounded && !player.grounded) heldJumpCount += 1;
  previouslyGrounded = player.grounded;
}
playerKeys.clear();
assert(heldJumpCount >= 3, "holding Space should continuously jump after landing");
for (let frame = 0; frame < 180; frame += 1) player.update(1 / 120);

waterMode = true;
player.position.set(0.5, 1.1, 0.5);
player.velocity.set(0, 0, 0);
playerKeys.add("Space");
for (let frame = 0; frame < 45; frame += 1) player.update(1 / 60);
playerKeys.clear();
assert(player.inWater, "player should detect water around their body");
assert(player.position.y > 1.5, "holding Space in water should swim upward");

waterMode = false;
player.position.set(0.5, 1.1, 0.5);
player.velocity.set(0, 0, 0);
playerPressed.add("KeyF");
player.update(1 / 60);
playerPressed.clear();
assert(player.flying, "F should enable flight");
waterMode = true;
player.position.set(0.5, 1.1, 0.5);
player.velocity.set(0, 0, 0);
playerKeys.add("KeyW");
const underwaterFlightStart = player.position.clone();
for (let frame = 0; frame < 60; frame += 1) player.update(1 / 60);
playerKeys.clear();
assert(player.inWater, "flying should still detect water around the body");
assert(player.submerged, "flying underwater should retain underwater visuals");
assert(
  player.position.distanceTo(underwaterFlightStart) > 10.5,
  "water should not slow creative flight",
);

waterMode = false;
player.position.set(0.5, 1.1, 0.5);
player.velocity.set(0, 0, 0);
playerKeys.add("ShiftLeft");
for (let frame = 0; frame < 60; frame += 1) player.update(1 / 60);
playerKeys.clear();
assert(player.position.y >= 0.999, "creative flight should still collide with blocks");

wallMode = true;
player.position.set(0.5, 1, 0.5);
player.velocity.set(0, 0, 0);
player.yaw = -Math.PI / 2;
playerKeys.add("KeyW");
for (let frame = 0; frame < 30; frame += 1) player.update(1 / 60);
assert(player.position.x < 1.71, "normal creative flight should stop at a wall");
playerPressed.add("KeyN");
player.update(1 / 60);
playerPressed.clear();
assert(player.noclip, "N should enable noclip flight");
for (let frame = 0; frame < 30; frame += 1) player.update(1 / 60);
playerKeys.clear();
wallMode = false;
assert(player.position.x > 2.5, "noclip flight should pass through a wall");

playerPressed.add("KeyF");
player.update(1 / 60);
playerPressed.clear();
assert(!player.flying && !player.noclip, "leaving flight should also disable noclip");

waterMode = true;
ledgeMode = true;
player.position.set(0.5, 1, 0.5);
player.velocity.set(0, 0, 0);
player.yaw = -Math.PI / 2;
playerKeys.add("KeyW");
playerKeys.add("Space");
let clearedLedge = false;
let waterExitPeak = player.position.y;
for (let frame = 0; frame < 90; frame += 1) {
  player.update(1 / 60);
  waterExitPeak = Math.max(waterExitPeak, player.position.y);
  if (player.grounded && player.position.y >= 1.99) {
    clearedLedge = true;
    break;
  }
}
playerKeys.clear();
waterMode = false;
ledgeMode = false;
assert(player.position.y >= 1.99, "swimming upward should mount a one-block shore ledge");
assert(waterExitPeak >= 1.99, "water exit assistance should reach the ledge top");
assert(
  waterExitPeak < 2.7,
  `water exit assistance should not launch the player too high (${waterExitPeak.toFixed(3)})`,
);
assert(clearedLedge, "the player should cross the ledge while above its top");

console.log(
  `Invariant checks passed: movement, physics, raycast, ${BLOCKS.length} blocks, chunks, terrain (${[...biomes].join(", ")}).`,
);
