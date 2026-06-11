import { BlockId, BLOCKS, HOTBAR_BLOCKS } from "./blocks";
import { CHUNK_SIZE } from "./constants";
import type { Input } from "./input";
import type { Player } from "./player";
import type { TextureAtlas } from "./textures";
import type { World } from "./world";

export class UI {
  selectedSlot = 0;
  private readonly hotbar = document.querySelector<HTMLDivElement>("#hotbar")!;
  private readonly debug = document.querySelector<HTMLDivElement>("#debug")!;
  private readonly menu = document.querySelector<HTMLDivElement>("#menu")!;
  private readonly breakProgress = document.querySelector<HTMLDivElement>("#break-progress")!;
  private readonly slotElements: HTMLDivElement[] = [];
  private fps = 60;
  private fpsTimer = 0;
  private frameCount = 0;

  constructor(
    private readonly input: Input,
    private readonly atlas: TextureAtlas,
  ) {
    this.buildHotbar();
    document.addEventListener("pointerlockchange", () => {
      this.menu.classList.toggle("hidden", document.pointerLockElement !== null);
    });
  }

  update(delta: number, player: Player, world: World, breakAmount: number): void {
    for (let slot = 0; slot < 9; slot += 1) {
      if (this.input.wasPressed(`Digit${slot + 1}`)) this.selectedSlot = slot;
    }
    if (this.input.wheel !== 0) {
      this.selectedSlot =
        (this.selectedSlot + Math.sign(this.input.wheel) + HOTBAR_BLOCKS.length) %
        HOTBAR_BLOCKS.length;
    }
    this.slotElements.forEach((element, index) => {
      element.classList.toggle("selected", index === this.selectedSlot);
    });
    this.breakProgress.style.width = `${breakAmount * 48}px`;

    this.frameCount += 1;
    this.fpsTimer += delta;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }
    const chunkX = Math.floor(player.position.x / CHUNK_SIZE);
    const chunkZ = Math.floor(player.position.z / CHUNK_SIZE);
    this.debug.textContent = [
      `Voxel Sandbox  |  ${this.fps} fps`,
      `XYZ: ${player.position.x.toFixed(2)} / ${player.position.y.toFixed(2)} / ${player.position.z.toFixed(2)}`,
      `Facing: ${player.facingName()}`,
      `Chunk: ${chunkX} ${chunkZ}  |  Loaded: ${world.loadedChunkCount}`,
      `${player.flying ? "Flying" : player.grounded ? "On ground" : "Airborne"}${player.sprinting ? "  Sprinting" : ""}${player.sneaking ? "  Sneaking" : ""}`,
      `Selected: ${BLOCKS[this.selectedBlock].name}`,
    ].join("\n");
  }

  get selectedBlock(): BlockId {
    return HOTBAR_BLOCKS[this.selectedSlot];
  }

  refreshTextures(): void {
    this.slotElements.forEach((element, index) => {
      const canvas = element.querySelector("canvas")!;
      const context = canvas.getContext("2d")!;
      const block = BLOCKS[HOTBAR_BLOCKS[index]];
      context.clearRect(0, 0, 16, 16);
      context.imageSmoothingEnabled = false;
      context.drawImage(this.atlas.tile(block.textures.side), 0, 0);
    });
  }

  private buildHotbar(): void {
    this.hotbar.replaceChildren();
    HOTBAR_BLOCKS.forEach((_blockId, index) => {
      const slot = document.createElement("div");
      slot.className = `hotbar-slot${index === 0 ? " selected" : ""}`;
      const canvas = document.createElement("canvas");
      canvas.width = 16;
      canvas.height = 16;
      const number = document.createElement("span");
      number.className = "slot-number";
      number.textContent = `${index + 1}`;
      slot.append(canvas, number);
      this.hotbar.append(slot);
      this.slotElements.push(slot);
    });
    this.refreshTextures();
  }
}
