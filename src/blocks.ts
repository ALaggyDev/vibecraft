export enum BlockId {
  Air,
  Grass,
  Dirt,
  Stone,
  Cobblestone,
  Sand,
  OakLog,
  OakPlanks,
  OakLeaves,
  Glass,
  Water,
  CoalOre,
  IronOre,
  Bedrock,
}

export type TextureName =
  | "grass_top"
  | "grass_side"
  | "dirt"
  | "stone"
  | "cobblestone"
  | "sand"
  | "oak_log_top"
  | "oak_log"
  | "oak_planks"
  | "oak_leaves"
  | "glass"
  | "water"
  | "coal_ore"
  | "iron_ore"
  | "bedrock"
  | "missing";

export interface BlockDefinition {
  readonly id: BlockId;
  readonly name: string;
  readonly textures: {
    readonly top: TextureName;
    readonly bottom: TextureName;
    readonly side: TextureName;
  };
  readonly solid: boolean;
  readonly transparent: boolean;
  readonly liquid: boolean;
  readonly breakTime: number;
}

const block = (
  id: BlockId,
  name: string,
  side: TextureName,
  options: Partial<Omit<BlockDefinition, "id" | "name" | "textures">> & {
    top?: TextureName;
    bottom?: TextureName;
  } = {},
): BlockDefinition => ({
  id,
  name,
  textures: {
    side,
    top: options.top ?? side,
    bottom: options.bottom ?? side,
  },
  solid: options.solid ?? true,
  transparent: options.transparent ?? false,
  liquid: options.liquid ?? false,
  breakTime: options.breakTime ?? 0.75,
});

export const BLOCKS: readonly BlockDefinition[] = [
  block(BlockId.Air, "Air", "missing", {
    solid: false,
    transparent: true,
    breakTime: Infinity,
  }),
  block(BlockId.Grass, "Grass Block", "grass_side", {
    top: "grass_top",
    bottom: "dirt",
    breakTime: 0.6,
  }),
  block(BlockId.Dirt, "Dirt", "dirt", { breakTime: 0.5 }),
  block(BlockId.Stone, "Stone", "stone", { breakTime: 1.5 }),
  block(BlockId.Cobblestone, "Cobblestone", "cobblestone", { breakTime: 2 }),
  block(BlockId.Sand, "Sand", "sand", { breakTime: 0.5 }),
  block(BlockId.OakLog, "Oak Log", "oak_log", {
    top: "oak_log_top",
    bottom: "oak_log_top",
    breakTime: 2,
  }),
  block(BlockId.OakPlanks, "Oak Planks", "oak_planks", { breakTime: 1.5 }),
  block(BlockId.OakLeaves, "Oak Leaves", "oak_leaves", {
    transparent: true,
    breakTime: 0.2,
  }),
  block(BlockId.Glass, "Glass", "glass", {
    transparent: true,
    breakTime: 0.3,
  }),
  block(BlockId.Water, "Water", "water", {
    solid: false,
    transparent: true,
    liquid: true,
    breakTime: Infinity,
  }),
  block(BlockId.CoalOre, "Coal Ore", "coal_ore", { breakTime: 3 }),
  block(BlockId.IronOre, "Iron Ore", "iron_ore", { breakTime: 3 }),
  block(BlockId.Bedrock, "Bedrock", "bedrock", { breakTime: Infinity }),
];

export const HOTBAR_BLOCKS: readonly BlockId[] = [
  BlockId.Grass,
  BlockId.Dirt,
  BlockId.Stone,
  BlockId.Cobblestone,
  BlockId.OakPlanks,
  BlockId.OakLog,
  BlockId.OakLeaves,
  BlockId.Glass,
  BlockId.Sand,
];

export const isOccluder = (id: BlockId): boolean =>
  id !== BlockId.Air &&
  id !== BlockId.Water &&
  id !== BlockId.Glass &&
  id !== BlockId.OakLeaves;

export const isCollidable = (id: BlockId): boolean => BLOCKS[id].solid;

export const textureForFace = (
  id: BlockId,
  face: "top" | "bottom" | "side",
): TextureName => BLOCKS[id].textures[face];
