import * as THREE from "three";
import type { TextureName } from "./blocks";

const TILE_SIZE = 16;
const ATLAS_COLUMNS = 4;
const TEXTURE_NAMES: readonly TextureName[] = [
  "grass_top",
  "grass_side",
  "dirt",
  "stone",
  "cobblestone",
  "sand",
  "oak_log_top",
  "oak_log",
  "oak_planks",
  "oak_leaves",
  "glass",
  "water",
  "coal_ore",
  "iron_ore",
  "bedrock",
  "gravel",
  "snow",
  "tall_grass",
  "dandelion",
  "poppy",
  "cactus_top",
  "cactus_side",
  "cactus_bottom",
  "missing",
];

const PACK_FILE_ALIASES: Record<TextureName, readonly string[]> = {
  grass_top: ["grass_block_top.png", "grass_top.png"],
  grass_side: ["grass_block_side.png", "grass_side.png"],
  dirt: ["dirt.png"],
  stone: ["stone.png"],
  cobblestone: ["cobblestone.png"],
  sand: ["sand.png"],
  oak_log_top: ["oak_log_top.png", "log_oak_top.png"],
  oak_log: ["oak_log.png", "log_oak.png"],
  oak_planks: ["oak_planks.png", "planks_oak.png"],
  oak_leaves: ["oak_leaves.png", "leaves_oak.png"],
  glass: ["glass.png"],
  water: ["water_still.png", "water.png"],
  coal_ore: ["coal_ore.png"],
  iron_ore: ["iron_ore.png"],
  bedrock: ["bedrock.png"],
  gravel: ["gravel.png"],
  snow: ["snow.png", "snow_block.png"],
  tall_grass: ["short_grass.png", "grass.png"],
  dandelion: ["dandelion.png", "flower_dandelion.png"],
  poppy: ["poppy.png", "flower_rose.png"],
  cactus_top: ["cactus_top.png"],
  cactus_side: ["cactus_side.png"],
  cactus_bottom: ["cactus_bottom.png"],
  missing: [],
};

type PixelCanvas = HTMLCanvasElement;

const canvas16 = (): PixelCanvas => {
  const canvas = document.createElement("canvas");
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  return canvas;
};

const hash = (x: number, y: number, seed: number): number => {
  let value = Math.imul(x + seed * 1013, 374761393);
  value = Math.imul(value ^ Math.imul(y + seed * 37, 668265263), 1274126177);
  return ((value ^ (value >>> 13)) >>> 0) / 0xffffffff;
};

const fillNoise = (
  base: readonly [number, number, number],
  spread: number,
  seed: number,
): PixelCanvas => {
  const canvas = canvas16();
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const image = context.createImageData(TILE_SIZE, TILE_SIZE);
  for (let y = 0; y < TILE_SIZE; y += 1) {
    for (let x = 0; x < TILE_SIZE; x += 1) {
      const variation = (hash(x, y, seed) - 0.5) * spread;
      const offset = (x + y * TILE_SIZE) * 4;
      image.data[offset] = Math.max(0, Math.min(255, base[0] + variation));
      image.data[offset + 1] = Math.max(0, Math.min(255, base[1] + variation));
      image.data[offset + 2] = Math.max(0, Math.min(255, base[2] + variation));
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
};

const copy = (source: PixelCanvas): PixelCanvas => {
  const canvas = canvas16();
  canvas.getContext("2d")!.drawImage(source, 0, 0);
  return canvas;
};

const drawFirstFrame = (
  target: PixelCanvas,
  bitmap: ImageBitmap,
): void => {
  const context = target.getContext("2d")!;
  const frameSize = Math.min(bitmap.width, bitmap.height);
  context.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  context.imageSmoothingEnabled = false;
  context.drawImage(
    bitmap,
    0,
    0,
    frameSize,
    frameSize,
    0,
    0,
    TILE_SIZE,
    TILE_SIZE,
  );
};

const tintIfGrayscale = (
  canvas: PixelCanvas,
  tint: readonly [number, number, number],
): void => {
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const image = context.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
  let saturation = 0;
  let samples = 0;
  for (let index = 0; index < image.data.length; index += 4) {
    if (image.data[index + 3] < 32) continue;
    const red = image.data[index];
    const green = image.data[index + 1];
    const blue = image.data[index + 2];
    saturation += Math.max(red, green, blue) - Math.min(red, green, blue);
    samples += 1;
  }
  if (samples === 0 || saturation / samples > 20) return;
  for (let index = 0; index < image.data.length; index += 4) {
    image.data[index] = (image.data[index] * tint[0]) / 255;
    image.data[index + 1] = (image.data[index + 1] * tint[1]) / 255;
    image.data[index + 2] = (image.data[index + 2] * tint[2]) / 255;
  }
  context.putImageData(image, 0, 0);
};

const setPixel = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  alpha = 1,
): void => {
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(x, y, 1, 1);
  context.globalAlpha = 1;
};

const makePlant = (
  flower: string | null,
  seed: number,
): PixelCanvas => {
  const canvas = canvas16();
  const context = canvas.getContext("2d")!;
  const stems = flower ? [7, 8] : [3, 6, 9, 12];
  for (const stemX of stems) {
    const lean = Math.floor(hash(stemX, seed, 91) * 3) - 1;
    for (let y = 6; y < 16; y += 1) {
      const x = stemX + Math.round(((15 - y) / 9) * lean);
      setPixel(context, x, y, y % 3 === 0 ? "#3d8b36" : "#52a846");
      if (!flower && y > 8 && (y + stemX) % 3 === 0) {
        setPixel(context, x + (stemX % 2 === 0 ? 1 : -1), y, "#65b84e");
      }
    }
  }
  if (flower) {
    context.fillStyle = flower;
    context.fillRect(6, 3, 4, 4);
    context.fillStyle = "#f3c83c";
    context.fillRect(7, 4, 2, 2);
    context.fillStyle = flower;
    context.fillRect(5, 4, 1, 2);
    context.fillRect(10, 4, 1, 2);
  }
  return canvas;
};

const makeTextures = (): Map<TextureName, PixelCanvas> => {
  const textures = new Map<TextureName, PixelCanvas>();
  const dirt = fillNoise([134, 93, 57], 42, 1);
  const grassTop = fillNoise([91, 166, 61], 50, 2);
  const grassSide = copy(dirt);
  const grassContext = grassSide.getContext("2d")!;
  grassContext.fillStyle = "#5fa640";
  grassContext.fillRect(0, 0, 16, 3);
  for (let x = 0; x < 16; x += 1) {
    const depth = 2 + Math.floor(hash(x, 7, 3) * 3);
    grassContext.fillStyle = hash(x, 2, 4) > 0.45 ? "#579c3b" : "#70b34d";
    grassContext.fillRect(x, 2, 1, depth);
  }

  const stone = fillNoise([126, 126, 126], 42, 5);
  const cobble = fillNoise([112, 112, 112], 30, 6);
  const cobbleContext = cobble.getContext("2d")!;
  for (let y = 0; y < 16; y += 4) {
    cobbleContext.fillStyle = "#696969";
    cobbleContext.fillRect(0, y, 16, 1);
    for (let x = (y / 4) % 2 === 0 ? 4 : 1; x < 16; x += 6) {
      cobbleContext.fillRect(x, y, 1, 4);
    }
  }

  const sand = fillNoise([220, 207, 151], 27, 7);
  const log = fillNoise([101, 77, 43], 30, 8);
  const logContext = log.getContext("2d")!;
  for (let x = 1; x < 16; x += 4) {
    logContext.fillStyle = x % 8 === 1 ? "#76552d" : "#8c6738";
    logContext.fillRect(x, 0, 2, 16);
  }

  const logTop = fillNoise([158, 125, 72], 22, 9);
  const logTopContext = logTop.getContext("2d")!;
  logTopContext.strokeStyle = "#72502b";
  logTopContext.lineWidth = 1;
  for (const inset of [1.5, 4.5]) {
    logTopContext.strokeRect(inset, inset, 15 - inset * 2, 15 - inset * 2);
  }

  const planks = fillNoise([166, 128, 72], 25, 10);
  const planksContext = planks.getContext("2d")!;
  planksContext.fillStyle = "#76552e";
  for (let y = 3; y < 16; y += 4) {
    planksContext.fillRect(0, y, 16, 1);
    const seam = (y * 3) % 13;
    planksContext.fillRect(seam, y - 3, 1, 3);
  }

  const leaves = fillNoise([48, 112, 49], 60, 11);
  const leavesContext = leaves.getContext("2d")!;
  leavesContext.clearRect(0, 0, 16, 16);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const value = hash(x, y, 12);
      if (value > 0.11) {
        setPixel(
          leavesContext,
          x,
          y,
          value > 0.68 ? "#5aa34f" : value > 0.36 ? "#478f43" : "#387d3b",
          1,
        );
      }
    }
  }

  const glass = canvas16();
  const glassContext = glass.getContext("2d")!;
  glassContext.fillStyle = "rgba(184, 226, 232, 0.24)";
  glassContext.fillRect(0, 0, 16, 16);
  glassContext.fillStyle = "rgba(223, 250, 251, 0.82)";
  glassContext.fillRect(0, 0, 16, 1);
  glassContext.fillRect(0, 0, 1, 16);
  glassContext.fillStyle = "rgba(151, 202, 212, 0.68)";
  glassContext.fillRect(15, 0, 1, 16);
  glassContext.fillRect(0, 15, 16, 1);
  glassContext.fillRect(3, 3, 2, 1);
  glassContext.fillRect(3, 4, 1, 2);

  const water = fillNoise([43, 105, 191], 26, 13);
  const waterContext = water.getContext("2d")!;
  waterContext.globalAlpha = 0.72;
  waterContext.fillStyle = "#3d7fc9";
  for (let y = 1; y < 16; y += 4) {
    waterContext.fillRect((y * 3) % 7, y, 8, 1);
  }
  waterContext.globalCompositeOperation = "destination-in";
  waterContext.fillStyle = "rgba(255,255,255,0.72)";
  waterContext.fillRect(0, 0, 16, 16);
  waterContext.globalCompositeOperation = "source-over";
  waterContext.globalAlpha = 1;

  const ore = (
    source: PixelCanvas,
    colorA: string,
    colorB: string,
    seed: number,
  ): PixelCanvas => {
    const result = copy(source);
    const context = result.getContext("2d")!;
    for (let i = 0; i < 18; i += 1) {
      const x = Math.floor(hash(i, 3, seed) * 15);
      const y = Math.floor(hash(i, 7, seed + 1) * 15);
      setPixel(context, x, y, i % 3 === 0 ? colorB : colorA);
      if (i % 4 === 0) setPixel(context, x + 1, y, colorA);
    }
    return result;
  };

  const bedrock = fillNoise([73, 73, 73], 85, 18);
  const gravel = fillNoise([128, 124, 121], 68, 19);
  const gravelContext = gravel.getContext("2d")!;
  for (let i = 0; i < 22; i += 1) {
    const x = Math.floor(hash(i, 2, 20) * 16);
    const y = Math.floor(hash(i, 4, 21) * 16);
    setPixel(gravelContext, x, y, i % 2 === 0 ? "#89837f" : "#aaa49f");
  }
  const snow = fillNoise([239, 245, 247], 14, 22);
  const cactusSide = fillNoise([50, 133, 54], 28, 23);
  const cactusContext = cactusSide.getContext("2d")!;
  cactusContext.fillStyle = "#2d7132";
  for (let x = 1; x < 16; x += 5) cactusContext.fillRect(x, 0, 1, 16);
  cactusContext.fillStyle = "#74b864";
  for (let x = 3; x < 16; x += 5) cactusContext.fillRect(x, 0, 1, 16);
  const cactusTop = fillNoise([70, 151, 67], 24, 24);
  const cactusTopContext = cactusTop.getContext("2d")!;
  cactusTopContext.strokeStyle = "#2d7132";
  cactusTopContext.strokeRect(1.5, 1.5, 12, 12);
  const cactusBottom = fillNoise([45, 111, 48], 20, 25);
  const missing = canvas16();
  const missingContext = missing.getContext("2d")!;
  missingContext.fillStyle = "#f0f";
  missingContext.fillRect(0, 0, 16, 16);
  missingContext.fillStyle = "#111";
  missingContext.fillRect(0, 0, 8, 8);
  missingContext.fillRect(8, 8, 8, 8);

  textures.set("grass_top", grassTop);
  textures.set("grass_side", grassSide);
  textures.set("dirt", dirt);
  textures.set("stone", stone);
  textures.set("cobblestone", cobble);
  textures.set("sand", sand);
  textures.set("oak_log_top", logTop);
  textures.set("oak_log", log);
  textures.set("oak_planks", planks);
  textures.set("oak_leaves", leaves);
  textures.set("glass", glass);
  textures.set("water", water);
  textures.set("coal_ore", ore(stone, "#2c2c2c", "#111", 14));
  textures.set("iron_ore", ore(stone, "#b48a6a", "#8d674f", 16));
  textures.set("bedrock", bedrock);
  textures.set("gravel", gravel);
  textures.set("snow", snow);
  textures.set("tall_grass", makePlant(null, 26));
  textures.set("dandelion", makePlant("#f2dc3c", 27));
  textures.set("poppy", makePlant("#d93632", 28));
  textures.set("cactus_top", cactusTop);
  textures.set("cactus_side", cactusSide);
  textures.set("cactus_bottom", cactusBottom);
  textures.set("missing", missing);
  return textures;
};

export class TextureAtlas {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  readonly tiles = makeTextures();
  readonly columns = ATLAS_COLUMNS;
  readonly rows = Math.ceil(TEXTURE_NAMES.length / ATLAS_COLUMNS);
  version = 0;

  constructor() {
    this.canvas.width = this.columns * TILE_SIZE;
    this.canvas.height = this.rows * TILE_SIZE;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.rebuild();
  }

  uv(name: TextureName): readonly [number, number, number, number] {
    const index = Math.max(0, TEXTURE_NAMES.indexOf(name));
    const column = index % this.columns;
    const row = Math.floor(index / this.columns);
    const insetU = 0.01 / this.canvas.width;
    const insetV = 0.01 / this.canvas.height;
    const u0 = column / this.columns + insetU;
    const u1 = (column + 1) / this.columns - insetU;
    const v0 = 1 - (row + 1) / this.rows + insetV;
    const v1 = 1 - row / this.rows - insetV;
    return [u0, v0, u1, v1];
  }

  tile(name: TextureName): PixelCanvas {
    return this.tiles.get(name) ?? this.tiles.get("missing")!;
  }

  async loadResourcePack(files: FileList): Promise<number> {
    const byName = new Map<string, File>();
    for (const file of Array.from(files)) {
      const path = (file.webkitRelativePath || file.name).replaceAll("\\", "/").toLowerCase();
      if (path.includes("assets/minecraft/textures/block/")) {
        byName.set(path.slice(path.lastIndexOf("/") + 1), file);
      }
    }

    let loaded = 0;
    const loadedNames = new Set<TextureName>();
    for (const name of TEXTURE_NAMES) {
      const fileName = PACK_FILE_ALIASES[name].find((alias) => byName.has(alias));
      if (!fileName) continue;
      const bitmap = await createImageBitmap(byName.get(fileName)!);
      const tile = this.tile(name);
      drawFirstFrame(tile, bitmap);
      bitmap.close();
      loadedNames.add(name);
      loaded += 1;
    }

    if (loadedNames.has("grass_top")) {
      tintIfGrayscale(this.tile("grass_top"), [124, 189, 80]);
    }
    if (loadedNames.has("oak_leaves")) {
      tintIfGrayscale(this.tile("oak_leaves"), [96, 161, 74]);
    }
    const grassOverlay = byName.get("grass_block_side_overlay.png");
    if (grassOverlay) {
      const bitmap = await createImageBitmap(grassOverlay);
      const overlay = canvas16();
      drawFirstFrame(overlay, bitmap);
      bitmap.close();
      tintIfGrayscale(overlay, [124, 189, 80]);
      this.tile("grass_side").getContext("2d")!.drawImage(overlay, 0, 0);
      loaded += 1;
    }

    this.version += 1;
    this.rebuild();
    return loaded;
  }

  rebuild(): void {
    const context = this.canvas.getContext("2d")!;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    context.imageSmoothingEnabled = false;
    TEXTURE_NAMES.forEach((name, index) => {
      const x = (index % this.columns) * TILE_SIZE;
      const y = Math.floor(index / this.columns) * TILE_SIZE;
      context.drawImage(this.tile(name), x, y);
    });
    this.texture.needsUpdate = true;
  }
}

export class CrackTextures {
  readonly stages: readonly THREE.CanvasTexture[];

  constructor() {
    this.stages = Array.from({ length: 10 }, (_, stage) => {
      const canvas = canvas16();
      const context = canvas.getContext("2d")!;
      context.clearRect(0, 0, 16, 16);
      context.strokeStyle = `rgba(20, 20, 20, ${0.42 + stage * 0.045})`;
      context.lineWidth = 1;
      context.lineCap = "square";
      const branches = 2 + stage;
      for (let branch = 0; branch < branches; branch += 1) {
        let x = 8;
        let y = 8;
        context.beginPath();
        context.moveTo(x, y);
        const segments = 2 + Math.floor(stage / 2);
        for (let segment = 0; segment < segments; segment += 1) {
          x += Math.round((hash(branch, segment, stage + 33) - 0.5) * 6);
          y += Math.round((hash(segment, branch, stage + 47) - 0.5) * 6);
          context.lineTo(x, y);
        }
        context.stroke();
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      return texture;
    });
  }
}
