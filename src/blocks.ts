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
  Gravel,
  Snow,
  TallGrass,
  Dandelion,
  Poppy,
  Cactus,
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
  | "gravel"
  | "snow"
  | "tall_grass"
  | "dandelion"
  | "poppy"
  | "cactus_top"
  | "cactus_side"
  | "cactus_bottom"
  | "missing";

export type BlockModel = "cube" | "cross";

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
  readonly replaceable: boolean;
  readonly model: BlockModel;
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
  replaceable: options.replaceable ?? false,
  model: options.model ?? "cube",
  breakTime: options.breakTime ?? 0.75,
});

export const BLOCKS: readonly BlockDefinition[] = [
  block(BlockId.Air, "Air", "missing", {
    solid: false,
    transparent: true,
    replaceable: true,
    breakTime: Infinity,
  }),
  block(BlockId.Grass, "Grass Block", "grass_side", {
    top: "grass_top",
    bottom: "dirt",
    breakTime: 0.9,
  }),
  block(BlockId.Dirt, "Dirt", "dirt", { breakTime: 0.75 }),
  block(BlockId.Stone, "Stone", "stone", { breakTime: 7.5 }),
  block(BlockId.Cobblestone, "Cobblestone", "cobblestone", { breakTime: 10 }),
  block(BlockId.Sand, "Sand", "sand", { breakTime: 0.75 }),
  block(BlockId.OakLog, "Oak Log", "oak_log", {
    top: "oak_log_top",
    bottom: "oak_log_top",
    breakTime: 3,
  }),
  block(BlockId.OakPlanks, "Oak Planks", "oak_planks", { breakTime: 3 }),
  block(BlockId.OakLeaves, "Oak Leaves", "oak_leaves", {
    transparent: true,
    breakTime: 0.3,
  }),
  block(BlockId.Glass, "Glass", "glass", {
    transparent: true,
    breakTime: 0.45,
  }),
  block(BlockId.Water, "Water", "water", {
    solid: false,
    transparent: true,
    liquid: true,
    replaceable: true,
    breakTime: Infinity,
  }),
  block(BlockId.CoalOre, "Coal Ore", "coal_ore", { breakTime: 15 }),
  block(BlockId.IronOre, "Iron Ore", "iron_ore", { breakTime: 15 }),
  block(BlockId.Bedrock, "Bedrock", "bedrock", { breakTime: Infinity }),
  block(BlockId.Gravel, "Gravel", "gravel", { breakTime: 0.9 }),
  block(BlockId.Snow, "Snow Block", "snow", { breakTime: 0.3 }),
  block(BlockId.TallGrass, "Short Grass", "tall_grass", {
    solid: false,
    transparent: true,
    replaceable: true,
    model: "cross",
    breakTime: 0.05,
  }),
  block(BlockId.Dandelion, "Dandelion", "dandelion", {
    solid: false,
    transparent: true,
    replaceable: true,
    model: "cross",
    breakTime: 0.05,
  }),
  block(BlockId.Poppy, "Poppy", "poppy", {
    solid: false,
    transparent: true,
    replaceable: true,
    model: "cross",
    breakTime: 0.05,
  }),
  block(BlockId.Cactus, "Cactus", "cactus_side", {
    top: "cactus_top",
    bottom: "cactus_bottom",
    breakTime: 0.6,
  }),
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
