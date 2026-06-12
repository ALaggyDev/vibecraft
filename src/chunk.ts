import * as THREE from "three";
import { BlockId } from "./blocks";
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT } from "./constants";
import { hash3D, SimplexNoise } from "./noise";

const indexOf = (x: number, y: number, z: number): number =>
  x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;

export class Chunk {
  readonly blocks = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
  readonly group = new THREE.Group();
  generated = false;
  dirty = true;
  meshed = false;
  maxY = 0;

  constructor(
    readonly x: number,
    readonly z: number,
  ) {
    this.group.position.set(x * CHUNK_SIZE, 0, z * CHUNK_SIZE);
    this.group.matrixAutoUpdate = false;
    this.group.updateMatrix();
  }

  get(x: number, y: number, z: number): BlockId {
    if (
      x < 0 ||
      x >= CHUNK_SIZE ||
      z < 0 ||
      z >= CHUNK_SIZE ||
      y < 0 ||
      y >= WORLD_HEIGHT
    ) {
      return BlockId.Air;
    }
    return this.blocks[indexOf(x, y, z)] as BlockId;
  }

  set(x: number, y: number, z: number, block: BlockId): void {
    if (
      x < 0 ||
      x >= CHUNK_SIZE ||
      z < 0 ||
      z >= CHUNK_SIZE ||
      y < 0 ||
      y >= WORLD_HEIGHT
    ) {
      return;
    }
    const index = indexOf(x, y, z);
    const previous = this.blocks[index] as BlockId;
    this.blocks[index] = block;
    if (block !== BlockId.Air) this.maxY = Math.max(this.maxY, y);
    if (
      block === BlockId.Air &&
      previous !== BlockId.Air &&
      y === this.maxY
    ) {
      while (this.maxY > 0 && !this.layerHasBlocks(this.maxY)) {
        this.maxY -= 1;
      }
    }
    this.dirty = true;
  }

  replaceMeshes(...meshes: readonly (THREE.Mesh | null)[]): void {
    for (const child of [...this.group.children]) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      this.group.remove(child);
    }
    for (const mesh of meshes) {
      if (mesh) this.group.add(mesh);
    }
    this.dirty = false;
    this.meshed = true;
  }

  dispose(): void {
    for (const child of this.group.children) {
      (child as THREE.Mesh).geometry.dispose();
    }
    this.group.removeFromParent();
  }

  private layerHasBlocks(y: number): boolean {
    const offset = y * CHUNK_SIZE * CHUNK_SIZE;
    for (let index = 0; index < CHUNK_SIZE * CHUNK_SIZE; index += 1) {
      if (this.blocks[offset + index] !== BlockId.Air) return true;
    }
    return false;
  }
}

export type BiomeName = "Plains" | "Forest" | "Desert" | "Snowy Hills";

interface TerrainColumn {
  readonly height: number;
  readonly biome: BiomeName;
  readonly shoreMaterial: BlockId;
}

const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const amount = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return amount * amount * (3 - 2 * amount);
};

export class TerrainGenerator {
  private readonly terrainNoise = new SimplexNoise(0x77ac31);
  private readonly detailNoise = new SimplexNoise(0x2bd771);
  private readonly ridgeNoise = new SimplexNoise(0x5e17c9);
  private readonly temperatureNoise = new SimplexNoise(0x741d2a);
  private readonly moistureNoise = new SimplexNoise(0x4387bf);
  private readonly seabedTransitionNoise = new SimplexNoise(0x5ea8ed);
  private readonly seabedPatchNoise = new SimplexNoise(0x0cea45);
  private readonly caveNoiseA = new SimplexNoise(0xca7e51);
  private readonly caveNoiseB = new SimplexNoise(0x9d317f);
  private readonly columnCache = new Map<string, TerrainColumn>();

  heightAt(worldX: number, worldZ: number): number {
    return this.columnAt(worldX, worldZ).height;
  }

  biomeAt(worldX: number, worldZ: number): BiomeName {
    return this.columnAt(worldX, worldZ).biome;
  }

  caveAt(worldX: number, y: number, worldZ: number): boolean {
    return this.isCave(worldX, y, worldZ, this.heightAt(worldX, worldZ));
  }

  seabedAt(worldX: number, worldZ: number): BlockId {
    return this.columnAt(worldX, worldZ).shoreMaterial;
  }

  generate(chunk: Chunk): void {
    const worldStartX = chunk.x * CHUNK_SIZE;
    const worldStartZ = chunk.z * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const worldX = worldStartX + x;
        const worldZ = worldStartZ + z;
        const column = this.columnAt(worldX, worldZ);
        const columnTop = Math.max(column.height, SEA_LEVEL);
        for (let y = 0; y <= columnTop; y += 1) {
          chunk.set(x, y, z, this.blockAt(worldX, y, worldZ, column));
        }
      }
    }
    this.addTrees(chunk);
    this.addCacti(chunk);
    this.addPlants(chunk);
    chunk.generated = true;
    chunk.dirty = true;
  }

  private columnAt(worldX: number, worldZ: number): TerrainColumn {
    const key = `${worldX},${worldZ}`;
    const cached = this.columnCache.get(key);
    if (cached) return cached;

    const continental = this.fbm(this.terrainNoise, worldX / 390, worldZ / 390, 4);
    const rolling = this.fbm(this.detailNoise, worldX / 92, worldZ / 92, 3);
    const ridge = 1 - Math.abs(this.ridgeNoise.noise2D(worldX / 175, worldZ / 175));
    const mountainMask = smoothstep(0.08, 0.62, continental);
    const peaks = ridge ** 3 * mountainMask * 24;
    const height = Math.max(
      39,
      Math.min(
        108,
        Math.floor(
          SEA_LEVEL +
            2 +
            continental * 17 +
            rolling * (4 + mountainMask * 7) +
            peaks,
        ),
      ),
    );

    const temperature =
      this.fbm(this.temperatureNoise, worldX / 330, worldZ / 330, 3) -
      Math.max(0, height - 82) / 38;
    const moisture = this.fbm(this.moistureNoise, worldX / 280, worldZ / 280, 3);
    const biome: BiomeName =
      height > 94 || temperature < -0.52
        ? "Snowy Hills"
        : temperature > 0.28 && moisture < -0.08
          ? "Desert"
          : moisture > 0.12
            ? "Forest"
            : "Plains";
    const shoreMaterial =
      height <= SEA_LEVEL + 2
        ? this.seabedBlock(worldX, worldZ, height)
        : BlockId.Sand;
    const column = { height, biome, shoreMaterial };
    if (this.columnCache.size > 300_000) this.columnCache.clear();
    this.columnCache.set(key, column);
    return column;
  }

  private blockAt(
    worldX: number,
    y: number,
    worldZ: number,
    column: TerrainColumn,
  ): BlockId {
    if (y === 0) return BlockId.Bedrock;
    if (y > column.height) return y <= SEA_LEVEL ? BlockId.Water : BlockId.Air;

    const depth = column.height - y;
    if (depth > 4 && this.isCave(worldX, y, worldZ, column.height)) {
      return BlockId.Air;
    }
    if (depth > 4) {
      if (this.inOreVein(worldX, y, worldZ, 0x1a0f, 0.976) && y < 68) {
        return BlockId.IronOre;
      }
      if (this.inOreVein(worldX, y, worldZ, 0xcea1, 0.964) && y < 92) {
        return BlockId.CoalOre;
      }
      return BlockId.Stone;
    }

    const beach = column.height <= SEA_LEVEL + 2;
    if (beach) {
      return column.shoreMaterial;
    }
    if (column.biome === "Desert") return BlockId.Sand;
    if (depth === 0) {
      return column.biome === "Snowy Hills" ? BlockId.Snow : BlockId.Grass;
    }
    return BlockId.Dirt;
  }

  private seabedBlock(
    worldX: number,
    worldZ: number,
    height: number,
  ): BlockId {
    const oceanDepth = Math.max(0, SEA_LEVEL - height);
    const transition =
      this.fbm(
        this.seabedTransitionNoise,
        worldX / 72,
        worldZ / 72,
        3,
      ) * 2.8;
    const patch = this.fbm(
      this.seabedPatchNoise,
      worldX / 13,
      worldZ / 13,
      2,
    );
    const gravelBoundary = 4.5 + transition;
    const shallow = oceanDepth <= gravelBoundary;

    if (shallow) {
      return patch < -0.58 ? BlockId.Gravel : BlockId.Sand;
    }
    return patch > 0.58 ? BlockId.Sand : BlockId.Gravel;
  }

  private addTrees(chunk: Chunk): void {
    const startX = chunk.x * CHUNK_SIZE;
    const startZ = chunk.z * CHUNK_SIZE;
    for (let rootZ = startZ - 2; rootZ <= startZ + CHUNK_SIZE + 2; rootZ += 1) {
      for (let rootX = startX - 2; rootX <= startX + CHUNK_SIZE + 2; rootX += 1) {
        const column = this.columnAt(rootX, rootZ);
        if (
          column.height <= SEA_LEVEL + 2 ||
          column.height > WORLD_HEIGHT - 9 ||
          column.biome === "Desert" ||
          column.biome === "Snowy Hills"
        ) {
          continue;
        }
        const treeChance = column.biome === "Forest" ? 0.982 : 0.995;
        if (hash3D(rootX, 0, rootZ, 0x7ee5) < treeChance) continue;
        if (!this.isGentleSlope(rootX, rootZ, column.height)) continue;

        const trunkHeight = 4 + Math.floor(hash3D(rootX, 1, rootZ, 0x1ea7) * 3);
        for (let y = column.height + 1; y <= column.height + trunkHeight; y += 1) {
          this.setWorldLocal(chunk, rootX, y, rootZ, BlockId.OakLog, true);
        }
        const top = column.height + trunkHeight;
        for (let y = top - 2; y <= top + 1; y += 1) {
          const radius = y === top + 1 ? 1 : 2;
          for (let z = -radius; z <= radius; z += 1) {
            for (let x = -radius; x <= radius; x += 1) {
              if (
                Math.abs(x) === radius &&
                Math.abs(z) === radius &&
                hash3D(rootX + x, y, rootZ + z, 0x1eaf) < 0.42
              ) {
                continue;
              }
              if (x === 0 && z === 0 && y <= top) continue;
              this.setWorldLocal(
                chunk,
                rootX + x,
                y,
                rootZ + z,
                BlockId.OakLeaves,
                false,
              );
            }
          }
        }
      }
    }
  }

  private addCacti(chunk: Chunk): void {
    const startX = chunk.x * CHUNK_SIZE;
    const startZ = chunk.z * CHUNK_SIZE;
    for (let rootZ = startZ; rootZ < startZ + CHUNK_SIZE; rootZ += 1) {
      for (let rootX = startX; rootX < startX + CHUNK_SIZE; rootX += 1) {
        const column = this.columnAt(rootX, rootZ);
        if (
          column.biome !== "Desert" ||
          column.height <= SEA_LEVEL + 2 ||
          hash3D(rootX, 2, rootZ, 0xcac7) < 0.997
        ) {
          continue;
        }
        const cactusHeight = 2 + Math.floor(hash3D(rootX, 3, rootZ, 0xcac8) * 2);
        for (let y = 1; y <= cactusHeight; y += 1) {
          this.setWorldLocal(
            chunk,
            rootX,
            column.height + y,
            rootZ,
            BlockId.Cactus,
            true,
          );
        }
      }
    }
  }

  private addPlants(chunk: Chunk): void {
    const startX = chunk.x * CHUNK_SIZE;
    const startZ = chunk.z * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const worldX = startX + x;
        const worldZ = startZ + z;
        const column = this.columnAt(worldX, worldZ);
        if (
          column.biome === "Desert" ||
          column.biome === "Snowy Hills" ||
          column.height <= SEA_LEVEL + 2 ||
          chunk.get(x, column.height + 1, z) !== BlockId.Air
        ) {
          continue;
        }
        const chance = hash3D(worldX, column.height, worldZ, 0xf10a);
        const grassThreshold = column.biome === "Forest" ? 0.82 : 0.89;
        let plant = BlockId.Air;
        if (chance > 0.985) {
          plant = chance > 0.993 ? BlockId.Poppy : BlockId.Dandelion;
        } else if (chance > grassThreshold) {
          plant = BlockId.TallGrass;
        }
        if (plant !== BlockId.Air) {
          chunk.set(x, column.height + 1, z, plant);
        }
      }
    }
  }

  private isCave(worldX: number, y: number, worldZ: number, height: number): boolean {
    if (y < 7 || y > height - 5) return false;
    const tunnelA = Math.abs(
      this.caveNoiseA.noise3D(
        worldX / 42,
        y / 31,
        worldZ / 42,
      ),
    );
    const tunnelB = Math.abs(
      this.caveNoiseB.noise3D(
        (worldX + 173) / 37,
        (y - 29) / 27,
        (worldZ - 91) / 37,
      ),
    );
    const chamber = this.caveNoiseA.noise3D(
      (worldX - 250) / 54,
      (y + 70) / 41,
      (worldZ + 130) / 54,
    );
    const nearSurface = Math.max(0, (y - (height - 22)) / 17);
    const spaghetti = tunnelA < 0.075 && tunnelB < 0.24;
    const room = chamber > 0.64 + nearSurface * 0.13 && tunnelB < 0.48;
    return spaghetti || room;
  }

  private inOreVein(
    worldX: number,
    y: number,
    worldZ: number,
    seed: number,
    threshold: number,
  ): boolean {
    const cluster = hash3D(
      Math.floor(worldX / 2),
      Math.floor(y / 2),
      Math.floor(worldZ / 2),
      seed,
    );
    return cluster > threshold && hash3D(worldX, y, worldZ, seed + 1) > 0.24;
  }

  private isGentleSlope(worldX: number, worldZ: number, height: number): boolean {
    return (
      Math.abs(this.heightAt(worldX + 1, worldZ) - height) <= 1 &&
      Math.abs(this.heightAt(worldX - 1, worldZ) - height) <= 1 &&
      Math.abs(this.heightAt(worldX, worldZ + 1) - height) <= 1 &&
      Math.abs(this.heightAt(worldX, worldZ - 1) - height) <= 1
    );
  }

  private fbm(
    noise: SimplexNoise,
    x: number,
    z: number,
    octaves: number,
  ): number {
    let total = 0;
    let amplitude = 1;
    let frequency = 1;
    let normalizer = 0;
    for (let octave = 0; octave < octaves; octave += 1) {
      total += noise.noise2D(x * frequency, z * frequency) * amplitude;
      normalizer += amplitude;
      amplitude *= 0.5;
      frequency *= 2;
    }
    return total / normalizer;
  }

  private setWorldLocal(
    chunk: Chunk,
    worldX: number,
    y: number,
    worldZ: number,
    block: BlockId,
    overwrite: boolean,
  ): void {
    const localX = worldX - chunk.x * CHUNK_SIZE;
    const localZ = worldZ - chunk.z * CHUNK_SIZE;
    if (
      localX < 0 ||
      localX >= CHUNK_SIZE ||
      localZ < 0 ||
      localZ >= CHUNK_SIZE ||
      y < 0 ||
      y >= WORLD_HEIGHT
    ) {
      return;
    }
    const current = chunk.get(localX, y, localZ);
    if (
      overwrite ||
      current === BlockId.Air ||
      current === BlockId.OakLeaves ||
      current === BlockId.TallGrass
    ) {
      chunk.set(localX, y, localZ, block);
    }
  }
}
