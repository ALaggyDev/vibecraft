import { isOccluder } from "./blocks";

export interface BlockAccess {
  getBlock(x: number, y: number, z: number): number;
  getTerrainHeight(x: number, z: number): number;
}

export const ambientOcclusion = (
  world: BlockAccess,
  x: number,
  y: number,
  z: number,
  normal: readonly [number, number, number],
  tangentU: readonly [number, number, number],
  tangentV: readonly [number, number, number],
  signU: number,
  signV: number,
): number => {
  const baseX = x + normal[0];
  const baseY = y + normal[1];
  const baseZ = z + normal[2];
  const sideU = isOccluder(
    world.getBlock(
      baseX + tangentU[0] * signU,
      baseY + tangentU[1] * signU,
      baseZ + tangentU[2] * signU,
    ),
  );
  const sideV = isOccluder(
    world.getBlock(
      baseX + tangentV[0] * signV,
      baseY + tangentV[1] * signV,
      baseZ + tangentV[2] * signV,
    ),
  );
  const corner = isOccluder(
    world.getBlock(
      baseX + tangentU[0] * signU + tangentV[0] * signV,
      baseY + tangentU[1] * signU + tangentV[1] * signV,
      baseZ + tangentU[2] * signU + tangentV[2] * signV,
    ),
  );
  const level = sideU && sideV ? 0 : 3 - Number(sideU) - Number(sideV) - Number(corner);
  return [0.52, 0.68, 0.84, 1][level];
};

export const smoothSkyLight = (
  world: BlockAccess,
  x: number,
  y: number,
  z: number,
): number => {
  let total = 0;
  for (let dz = 0; dz <= 1; dz += 1) {
    for (let dx = 0; dx <= 1; dx += 1) {
      total += y >= world.getTerrainHeight(x + dx, z + dz) ? 1 : 0.88;
    }
  }
  return total * 0.25;
};
