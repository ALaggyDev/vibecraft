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
    this.blocks[indexOf(x, y, z)] = block;
    this.dirty = true;
  }

  replaceMeshes(opaque: THREE.Mesh | null, transparent: THREE.Mesh | null): void {
    for (const child of [...this.group.children]) {
      const mesh = child as THREE.Mesh;
      mesh.geometry.dispose();
      this.group.remove(child);
    }
    if (opaque) this.group.add(opaque);
    if (transparent) this.group.add(transparent);
    this.dirty = false;
    this.meshed = true;
  }

  dispose(): void {
    for (const child of this.group.children) {
      (child as THREE.Mesh).geometry.dispose();
    }
    this.group.removeFromParent();
  }
}

export class TerrainGenerator {
  private readonly terrainNoise = new SimplexNoise(0x77ac31);
  private readonly detailNoise = new SimplexNoise(0x2bd771);
  private readonly heightCache = new Map<string, number>();

  heightAt(worldX: number, worldZ: number): number {
    const key = `${worldX},${worldZ}`;
    const cached = this.heightCache.get(key);
    if (cached !== undefined) return cached;
    const continental = this.terrainNoise.noise2D(worldX / 180, worldZ / 180);
    const hills = this.terrainNoise.noise2D(worldX / 58, worldZ / 58);
    const detail = this.detailNoise.noise2D(worldX / 24, worldZ / 24);
    const rolling = Math.max(-0.35, hills) * 13;
    const height = Math.max(
      45,
      Math.min(92, Math.floor(62 + continental * 8 + rolling + detail * 2.5)),
    );
    if (this.heightCache.size > 250_000) this.heightCache.clear();
    this.heightCache.set(key, height);
    return height;
  }

  generate(chunk: Chunk): void {
    const worldStartX = chunk.x * CHUNK_SIZE;
    const worldStartZ = chunk.z * CHUNK_SIZE;
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const worldX = worldStartX + x;
        const worldZ = worldStartZ + z;
        const height = this.heightAt(worldX, worldZ);
        const beach = height <= SEA_LEVEL + 2;
        for (let y = 0; y < WORLD_HEIGHT; y += 1) {
          let id = BlockId.Air;
          if (y === 0) {
            id = BlockId.Bedrock;
          } else if (y < height - 4) {
            const coal = y < 88 && hash3D(worldX, y, worldZ, 0xcea1) > 0.982;
            const iron = y < 68 && hash3D(worldX, y, worldZ, 0x1a0f) > 0.989;
            id = iron ? BlockId.IronOre : coal ? BlockId.CoalOre : BlockId.Stone;
          } else if (y < height) {
            id = beach ? BlockId.Sand : BlockId.Dirt;
          } else if (y === height) {
            id = beach ? BlockId.Sand : BlockId.Grass;
          } else if (y <= SEA_LEVEL) {
            id = BlockId.Water;
          }
          chunk.set(x, y, z, id);
        }
      }
    }
    this.addTrees(chunk);
    chunk.generated = true;
    chunk.dirty = true;
  }

  private addTrees(chunk: Chunk): void {
    const startX = chunk.x * CHUNK_SIZE;
    const startZ = chunk.z * CHUNK_SIZE;
    for (let rootZ = startZ - 2; rootZ <= startZ + CHUNK_SIZE + 2; rootZ += 1) {
      for (let rootX = startX - 2; rootX <= startX + CHUNK_SIZE + 2; rootX += 1) {
        if (hash3D(rootX, 0, rootZ, 0x7ee5) < 0.992) continue;
        const ground = this.heightAt(rootX, rootZ);
        if (ground <= SEA_LEVEL + 2 || ground > WORLD_HEIGHT - 8) continue;
        const trunkHeight = 4 + Math.floor(hash3D(rootX, 1, rootZ, 0x1ea7) * 3);
        for (let y = ground + 1; y <= ground + trunkHeight; y += 1) {
          this.setWorldLocal(chunk, rootX, y, rootZ, BlockId.OakLog);
        }
        const top = ground + trunkHeight;
        for (let y = top - 2; y <= top + 1; y += 1) {
          const radius = y === top + 1 ? 1 : 2;
          for (let z = -radius; z <= radius; z += 1) {
            for (let x = -radius; x <= radius; x += 1) {
              if (
                Math.abs(x) === radius &&
                Math.abs(z) === radius &&
                hash3D(rootX + x, y, rootZ + z, 0x1eaf) < 0.45
              ) {
                continue;
              }
              if (x === 0 && z === 0 && y <= top) continue;
              this.setWorldLocal(chunk, rootX + x, y, rootZ + z, BlockId.OakLeaves);
            }
          }
        }
      }
    }
  }

  private setWorldLocal(
    chunk: Chunk,
    worldX: number,
    y: number,
    worldZ: number,
    block: BlockId,
  ): void {
    const localX = worldX - chunk.x * CHUNK_SIZE;
    const localZ = worldZ - chunk.z * CHUNK_SIZE;
    if (localX >= 0 && localX < CHUNK_SIZE && localZ >= 0 && localZ < CHUNK_SIZE) {
      chunk.set(localX, y, localZ, block);
    }
  }
}
