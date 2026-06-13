import * as THREE from "three";
import "./style.css";
import { GameAudio } from "./audio";
import { HOTBAR_BLOCKS } from "./blocks";
import { BASE_FOV, RENDER_DISTANCE } from "./constants";
import { HeldItemRenderer } from "./held-item";
import { Input } from "./input";
import { Interactions } from "./interactions";
import { ChunkMesher, createVoxelMaterial } from "./mesher";
import { DEFAULT_MOUSE_SENSITIVITY, Player } from "./player";
import { BlockParticles } from "./particles";
import { Sky } from "./sky";
import { CrackTextures, TextureAtlas } from "./textures";
import { UI } from "./ui";
import { World } from "./world";

const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas")!;
const menu = document.querySelector<HTMLDivElement>("#menu")!;
const packInput = document.querySelector<HTMLInputElement>("#pack-input")!;
const packStatus = document.querySelector<HTMLDivElement>("#pack-status")!;
const captureButton =
  document.querySelector<HTMLButtonElement>("#capture-button")!;
const sensitivitySlider =
  document.querySelector<HTMLInputElement>("#sensitivity-slider")!;
const sensitivityLabel =
  document.querySelector<HTMLSpanElement>("#sensitivity-label")!;
const soundSlider =
  document.querySelector<HTMLInputElement>("#sound-slider")!;
const soundLabel =
  document.querySelector<HTMLSpanElement>("#sound-label")!;
const previewMode = new URLSearchParams(window.location.search).has("preview");
const sensitivityStorageKey = "voxel-sandbox.mouse-sensitivity";
const soundStorageKey = "voxel-sandbox.sound-volume";

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  alpha: false,
  powerPreference: "high-performance",
  preserveDrawingBuffer: previewMode,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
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
const audio = new GameAudio();
const loadPercentage = (key: string, fallback: number): number => {
  try {
    const storedValue = window.localStorage.getItem(key);
    if (storedValue === null) return fallback;
    const stored = Number(storedValue);
    return Number.isFinite(stored) && stored >= 0 && stored <= 200
      ? stored
      : fallback;
  } catch {
    return fallback;
  }
};
const applySensitivity = (percentage: number, persist: boolean): void => {
  const clamped = Math.round(THREE.MathUtils.clamp(percentage, 0, 200));
  sensitivitySlider.value = `${clamped}`;
  sensitivityLabel.textContent = `Sensitivity: ${clamped}%`;
  player.mouseSensitivity = DEFAULT_MOUSE_SENSITIVITY * (clamped / 100);
  if (!persist) return;
  try {
    window.localStorage.setItem(sensitivityStorageKey, `${clamped}`);
  } catch {
    // The setting still works for this session when storage is unavailable.
  }
};
const applySoundVolume = (percentage: number, persist: boolean): void => {
  const clamped = Math.round(THREE.MathUtils.clamp(percentage, 0, 100));
  soundSlider.value = `${clamped}`;
  soundLabel.textContent = `Sound: ${clamped}%`;
  audio.setVolume(clamped / 100);
  if (!persist) return;
  try {
    window.localStorage.setItem(soundStorageKey, `${clamped}`);
  } catch {
    // The setting still works for this session when storage is unavailable.
  }
};
applySensitivity(loadPercentage(sensitivityStorageKey, 100), false);
applySoundVolume(loadPercentage(soundStorageKey, 65), false);
sensitivitySlider.addEventListener("input", () => {
  applySensitivity(Number(sensitivitySlider.value), true);
});
soundSlider.addEventListener("input", () => {
  applySoundVolume(Number(soundSlider.value), true);
});
if (previewMode) {
  player.yaw = -0.35;
  player.pitch = -0.12;
  camera.rotation.set(player.pitch, player.yaw, 0);
  menu.classList.add("hidden");
  document.querySelector("#game")?.classList.add("playing");
}
const ui = new UI(input, atlas, {
  select: () => audio.playUiSelect(),
  inventory: (open) => audio.playInventory(open),
});
const heldItem = new HeldItemRenderer(renderer, atlas, HOTBAR_BLOCKS[0]);
const particles = new BlockParticles(atlas);
scene.add(particles.group);
const cracks = new CrackTextures();
const interactions = new Interactions(
  world,
  player,
  input,
  cracks,
  particles,
  () => ui.selectedBlock,
  (block) => ui.pickBlock(block),
  () => heldItem.swing(),
  {
    hit: (block) => audio.playBlockHit(block),
    break: (block) => audio.playBlockBreak(block),
    place: (block) => audio.playBlockPlace(block),
  },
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
  if (target.closest(".pack-button, .menu-action, .menu-setting")) return;
  input.requestPointerLock();
});

captureButton.addEventListener("click", async () => {
  captureButton.textContent = "Capturing...";
  const captured = await input.requestFullscreenCapture();
  captureButton.textContent = captured
    ? "Fullscreen input captured"
    : "Fullscreen capture unavailable";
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

const saveScreenshot = (): void => {
  canvas.toBlob((blob) => {
    if (!blob) {
      ui.showMessage("Screenshot failed");
      return;
    }
    const timestamp = new Date().toISOString().replaceAll(":", "-").replace(/\.\d{3}Z$/, "");
    const link = document.createElement("a");
    link.download = `voxel-sandbox-${timestamp}.png`;
    link.href = URL.createObjectURL(blob);
    const objectUrl = link.href;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    ui.showMessage("Screenshot saved");
  }, "image/png");
};

let previousTime = performance.now();
let previewCaptured = false;
const frame = (time: number): void => {
  requestAnimationFrame(frame);
  const delta = Math.min(0.05, (time - previousTime) / 1000);
  previousTime = time;

  world.update(player.position.x, player.position.z);
  const worldReady = world.isReadyAt(player.position.x, player.position.z);
  if (input.pointerLocked && worldReady) {
    player.update(delta);
  } else if (!input.pointerLocked) {
    camera.position.set(
      player.position.x,
      player.position.y + 1.62,
      player.position.z,
    );
  }
  if (input.pointerLocked && worldReady) {
    interactions.update(delta);
  } else {
    interactions.suspend();
  }
  audio.updatePlayer(delta, player, world);
  ui.update(delta, player, world);
  heldItem.setBlock(ui.selectedBlock);
  heldItem.update(delta, player);
  particles.update(delta);
  sky.update(delta, camera, [opaqueMaterial, transparentMaterial], player.submerged);

  renderer.render(scene, camera);
  if (input.pointerLocked && ui.hudVisible) heldItem.render();
  if (input.wasPressed("F2")) saveScreenshot();
  if (
    previewMode &&
    !previewCaptured &&
    world.loadedChunkCount >= 225
  ) {
    previewCaptured = true;
    const capture = document.createElement("img");
    capture.id = "preview-capture";
    capture.alt = "Voxel Sandbox framebuffer capture";
    capture.src = canvas.toDataURL("image/png");
    capture.style.position = "fixed";
    capture.style.width = "1px";
    capture.style.height = "1px";
    capture.style.opacity = "0";
    capture.style.pointerEvents = "none";
    document.body.append(capture);
  }
  input.endFrame();
};
requestAnimationFrame(frame);
