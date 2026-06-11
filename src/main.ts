import * as THREE from "three";
import "./style.css";
import { HOTBAR_BLOCKS } from "./blocks";
import { BASE_FOV, RENDER_DISTANCE } from "./constants";
import { HeldItemRenderer } from "./held-item";
import { Input } from "./input";
import { Interactions } from "./interactions";
import { ChunkMesher, createVoxelMaterial } from "./mesher";
import { Player } from "./player";
import { Sky } from "./sky";
import { CrackTextures, TextureAtlas } from "./textures";
import { UI } from "./ui";
import { World } from "./world";

const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas")!;
const menu = document.querySelector<HTMLDivElement>("#menu")!;
const packInput = document.querySelector<HTMLInputElement>("#pack-input")!;
const packStatus = document.querySelector<HTMLDivElement>("#pack-status")!;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: false,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.autoClear = true;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x78b6e7, 0.0065);
const camera = new THREE.PerspectiveCamera(
  BASE_FOV,
  window.innerWidth / window.innerHeight,
  0.05,
  RENDER_DISTANCE * 16 * 2.35,
);
const input = new Input(canvas);
const atlas = new TextureAtlas();
const opaqueMaterial = createVoxelMaterial(atlas, false);
const transparentMaterial = createVoxelMaterial(atlas, true);
const world = new World();
const mesher = new ChunkMesher(
  world,
  atlas,
  opaqueMaterial,
  transparentMaterial,
);
world.setMesher(mesher);
scene.add(world.group);

const player = new Player(camera, world, input);
player.position.set(0.5, world.getTerrainHeight(0, 0) + 2.01, 0.5);
const ui = new UI(input, atlas);
const heldItem = new HeldItemRenderer(renderer, atlas, HOTBAR_BLOCKS[0]);
const cracks = new CrackTextures();
const interactions = new Interactions(
  world,
  player,
  input,
  cracks,
  () => ui.selectedBlock,
  () => heldItem.swing(),
);
scene.add(interactions.group);
const sky = new Sky(scene, renderer);
scene.add(sky.group);

const resize = (): void => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  heldItem.resize(width, height);
};
window.addEventListener("resize", resize);
resize();

menu.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  if (target.closest(".pack-button")) return;
  input.requestPointerLock();
});

packInput.addEventListener("change", async () => {
  if (!packInput.files?.length) return;
  packStatus.textContent = "Loading block textures...";
  try {
    const count = await atlas.loadResourcePack(packInput.files);
    ui.refreshTextures();
    heldItem.refresh();
    packStatus.textContent =
      count > 0
        ? `Loaded ${count} block textures.`
        : "No supported block textures found in that folder.";
  } catch (error) {
    console.error(error);
    packStatus.textContent = "The resource pack could not be read.";
  }
  packInput.value = "";
});

let previousTime = performance.now();
const frame = (time: number): void => {
  requestAnimationFrame(frame);
  const delta = Math.min(0.05, (time - previousTime) / 1000);
  previousTime = time;

  world.update(player.position.x, player.position.z);
  if (input.pointerLocked) {
    player.update(delta);
  } else {
    camera.position.set(
      player.position.x,
      player.position.y + 1.62,
      player.position.z,
    );
  }
  const breakAmount = input.pointerLocked ? interactions.update(delta) : 0;
  ui.update(delta, player, world, breakAmount);
  heldItem.setBlock(ui.selectedBlock);
  heldItem.update(delta);
  sky.update(delta, camera, [opaqueMaterial, transparentMaterial]);

  renderer.render(scene, camera);
  if (input.pointerLocked) heldItem.render();
  input.endFrame();
};
requestAnimationFrame(frame);
