import * as THREE from "three";
import { BlockId } from "./blocks";
import type { World } from "./world";

export interface VoxelHit {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly block: BlockId;
  readonly normal: THREE.Vector3;
  readonly distance: number;
}

export const raycastVoxels = (
  world: World,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  maxDistance: number,
): VoxelHit | null => {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  const stepZ = Math.sign(direction.z);
  const deltaX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
  const deltaY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
  const deltaZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);
  let maxX =
    direction.x === 0
      ? Infinity
      : ((stepX > 0 ? x + 1 : x) - origin.x) / direction.x;
  let maxY =
    direction.y === 0
      ? Infinity
      : ((stepY > 0 ? y + 1 : y) - origin.y) / direction.y;
  let maxZ =
    direction.z === 0
      ? Infinity
      : ((stepZ > 0 ? z + 1 : z) - origin.z) / direction.z;
  const normal = new THREE.Vector3();
  let distance = 0;

  while (distance <= maxDistance) {
    const block = world.getBlock(x, y, z);
    if (block !== BlockId.Air && block !== BlockId.Water) {
      return { x, y, z, block, normal: normal.clone(), distance };
    }
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal.set(-stepX, 0, 0);
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal.set(0, -stepY, 0);
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal.set(0, 0, -stepZ);
    }
  }
  return null;
};
