import * as THREE from "three";
import { BlockId } from "./blocks";
import { Chunk, TerrainGenerator } from "./chunk";
import { CHUNK_SIZE, RENDER_DISTANCE, WORLD_HEIGHT } from "./constants";
import type { BlockAccess } from "./lighting";
import { ChunkMesher } from "./mesher";

const floorDiv = (value: number, divisor: number): number => Math.floor(value / divisor);
const positiveMod = (value: number, divisor: number): number =>
  ((value % divisor) + divisor) % divisor;
const keyOf = (x: number, z: number): string => `${x},${z}`;

export class World implements BlockAccess {
  readonly group = new THREE.Group();
  readonly chunks = new Map<string, Chunk>();
  private readonly generator = new TerrainGenerator();
  private generationQueue: Chunk[] = [];
  private meshQueue: Chunk[] = [];
  private centerChunkX = Number.NaN;
  private centerChunkZ = Number.NaN;

  constructor(private mesher: ChunkMesher | null = null) {}

  setMesher(mesher: ChunkMesher): void {
    this.mesher = mesher;
  }

  getBlock(x: number, y: number, z: number): BlockId {
    if (y < 0 || y >= WORLD_HEIGHT) return BlockId.Air;
    const chunkX = floorDiv(x, CHUNK_SIZE);
    const chunkZ = floorDiv(z, CHUNK_SIZE);
    const chunk = this.chunks.get(keyOf(chunkX, chunkZ));
    if (!chunk?.generated) return BlockId.Air;
    return chunk.get(positiveMod(x, CHUNK_SIZE), y, positiveMod(z, CHUNK_SIZE));
  }

  setBlock(x: number, y: number, z: number, block: BlockId): boolean {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const chunkX = floorDiv(x, CHUNK_SIZE);
    const chunkZ = floorDiv(z, CHUNK_SIZE);
    const chunk = this.chunks.get(keyOf(chunkX, chunkZ));
    if (!chunk?.generated) return false;
    const localX = positiveMod(x, CHUNK_SIZE);
    const localZ = positiveMod(z, CHUNK_SIZE);
    chunk.set(localX, y, localZ, block);
    this.queueMesh(chunk);
    if (localX === 0) this.markDirty(chunkX - 1, chunkZ);
    if (localX === CHUNK_SIZE - 1) this.markDirty(chunkX + 1, chunkZ);
    if (localZ === 0) this.markDirty(chunkX, chunkZ - 1);
    if (localZ === CHUNK_SIZE - 1) this.markDirty(chunkX, chunkZ + 1);
    return true;
  }

  getTerrainHeight(x: number, z: number): number {
    return this.generator.heightAt(x, z);
  }

  update(playerX: number, playerZ: number): void {
    const chunkX = floorDiv(playerX, CHUNK_SIZE);
    const chunkZ = floorDiv(playerZ, CHUNK_SIZE);
    if (chunkX !== this.centerChunkX || chunkZ !== this.centerChunkZ) {
      this.centerChunkX = chunkX;
      this.centerChunkZ = chunkZ;
      this.refreshQueues();
    }
    const start = performance.now();
    while (this.generationQueue.length > 0 && performance.now() - start < 5) {
      const chunk = this.generationQueue.shift()!;
      if (!chunk.generated) {
        this.generator.generate(chunk);
        this.queueNearbyMeshes(chunk.x, chunk.z);
      }
    }
    while (this.meshQueue.length > 0 && performance.now() - start < 10) {
      const chunk = this.meshQueue.shift()!;
      if (chunk.dirty && this.neighborsReady(chunk.x, chunk.z)) {
        this.mesher?.mesh(chunk);
      }
    }
  }

  remeshAll(): void {
    for (const chunk of this.chunks.values()) {
      chunk.dirty = true;
      this.queueMesh(chunk);
    }
  }

  get loadedChunkCount(): number {
    let count = 0;
    for (const chunk of this.chunks.values()) {
      if (chunk.meshed) count += 1;
    }
    return count;
  }

  private refreshQueues(): void {
    const wanted: { x: number; z: number; distance: number }[] = [];
    const generationRadius = RENDER_DISTANCE + 1;
    for (let dz = -generationRadius; dz <= generationRadius; dz += 1) {
      for (let dx = -generationRadius; dx <= generationRadius; dx += 1) {
        const distance = Math.hypot(dx, dz);
        if (distance > generationRadius + 0.35) continue;
        wanted.push({
          x: this.centerChunkX + dx,
          z: this.centerChunkZ + dz,
          distance,
        });
      }
    }
    wanted.sort((a, b) => a.distance - b.distance);
    const wantedKeys = new Set(wanted.map(({ x, z }) => keyOf(x, z)));
    for (const item of wanted) {
      const key = keyOf(item.x, item.z);
      let chunk = this.chunks.get(key);
      if (!chunk) {
        chunk = new Chunk(item.x, item.z);
        this.chunks.set(key, chunk);
        this.group.add(chunk.group);
      }
      chunk.group.visible = item.distance <= RENDER_DISTANCE + 0.35;
    }

    for (const [key, chunk] of this.chunks) {
      if (!wantedKeys.has(key)) {
        chunk.dispose();
        this.chunks.delete(key);
      }
    }
    this.generationQueue = wanted
      .map(({ x, z }) => this.chunks.get(keyOf(x, z))!)
      .filter((chunk) => !chunk.generated);
    this.meshQueue = wanted
      .filter(({ distance }) => distance <= RENDER_DISTANCE + 0.35)
      .map(({ x, z }) => this.chunks.get(keyOf(x, z))!)
      .filter((chunk) => chunk.generated && chunk.dirty);
  }

  private neighborsReady(x: number, z: number): boolean {
    return (
      this.chunks.get(keyOf(x - 1, z))?.generated === true &&
      this.chunks.get(keyOf(x + 1, z))?.generated === true &&
      this.chunks.get(keyOf(x, z - 1))?.generated === true &&
      this.chunks.get(keyOf(x, z + 1))?.generated === true
    );
  }

  private markDirty(x: number, z: number): void {
    const chunk = this.chunks.get(keyOf(x, z));
    if (!chunk) return;
    chunk.dirty = true;
    this.queueMesh(chunk);
  }

  private queueNearbyMeshes(x: number, z: number): void {
    this.markDirty(x, z);
    this.markDirty(x - 1, z);
    this.markDirty(x + 1, z);
    this.markDirty(x, z - 1);
    this.markDirty(x, z + 1);
  }

  private queueMesh(chunk: Chunk): void {
    if (!this.meshQueue.includes(chunk)) {
      this.meshQueue.push(chunk);
    }
  }
}
