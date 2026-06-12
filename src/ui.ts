import { BlockId, BLOCKS, HOTBAR_BLOCKS } from "./blocks";
import { CHUNK_SIZE } from "./constants";
import type { Input } from "./input";
import type { Player } from "./player";
import type { TextureAtlas } from "./textures";
import type { World } from "./world";

export class UI {
  selectedSlot = 0;
  hudVisible = true;
  inventoryOpen = false;
  private readonly hotbarBlocks = [...HOTBAR_BLOCKS];
  private readonly game = document.querySelector<HTMLDivElement>("#game")!;
  private readonly hotbar = document.querySelector<HTMLDivElement>("#hotbar")!;
  private readonly debug = document.querySelector<HTMLDivElement>("#debug")!;
  private readonly menu = document.querySelector<HTMLDivElement>("#menu")!;
  private readonly selectedName = document.querySelector<HTMLDivElement>("#selected-name")!;
  private readonly underwaterOverlay =
    document.querySelector<HTMLDivElement>("#underwater-overlay")!;
  private readonly loading = document.querySelector<HTMLDivElement>("#loading")!;
  private readonly inventory = document.querySelector<HTMLDivElement>("#inventory")!;
  private readonly inventoryGrid =
    document.querySelector<HTMLDivElement>("#inventory-grid")!;
  private readonly slotElements: HTMLDivElement[] = [];
  private debugVisible = false;
  private selectedNameTimer = 0;
  private previousSlot = -1;
  private fps = 60;
  private fpsTimer = 0;
  private frameCount = 0;

  constructor(
    private readonly input: Input,
    private readonly atlas: TextureAtlas,
  ) {
    this.buildHotbar();
    this.buildInventory();
    this.debug.classList.add("hidden");
    document.addEventListener("pointerlockchange", this.syncOverlays);
  }

  update(delta: number, player: Player, world: World): void {
    if (this.input.wasPressed("KeyE")) {
      this.setInventoryOpen(!this.inventoryOpen);
    }
    if (this.input.wasPressed("F1")) {
      this.hudVisible = !this.hudVisible;
      this.game.classList.toggle("hud-hidden", !this.hudVisible);
    }
    if (this.input.wasPressed("F3")) {
      this.debugVisible = !this.debugVisible;
      this.debug.classList.toggle("hidden", !this.debugVisible);
    }
    for (let slot = 0; slot < 9; slot += 1) {
      if (this.input.wasPressed(`Digit${slot + 1}`)) this.selectedSlot = slot;
    }
    if (this.input.wheel !== 0) {
      this.selectedSlot =
        (this.selectedSlot + Math.sign(this.input.wheel) + this.hotbarBlocks.length) %
        this.hotbarBlocks.length;
    }
    this.slotElements.forEach((element, index) => {
      element.classList.toggle("selected", index === this.selectedSlot);
    });
    if (this.selectedSlot !== this.previousSlot) {
      this.previousSlot = this.selectedSlot;
      this.selectedName.textContent = BLOCKS[this.selectedBlock].name;
      this.selectedNameTimer = 1.6;
    }
    this.selectedNameTimer = Math.max(0, this.selectedNameTimer - delta);
    this.selectedName.classList.toggle("visible", this.selectedNameTimer > 0);
    this.underwaterOverlay.classList.toggle("active", player.submerged);
    const loadProgress = Math.min(1, world.loadedChunkCount / 25);
    this.loading.textContent = `Generating world... ${Math.round(loadProgress * 100)}%`;
    this.loading.classList.toggle("hidden", loadProgress >= 1);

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
      `Biome: ${world.getBiome(Math.floor(player.position.x), Math.floor(player.position.z))}`,
      `Chunk: ${chunkX} ${chunkZ}  |  Meshed: ${world.loadedChunkCount}  |  Queued: ${world.queuedChunkCount}`,
      `${player.noclip ? "Flying (noclip)" : player.flying ? "Flying" : player.inWater ? "Swimming" : player.grounded ? "On ground" : "Airborne"}${player.sprinting ? "  Sprinting" : ""}${player.sneaking ? "  Sneaking" : ""}`,
      `Selected: ${BLOCKS[this.selectedBlock].name}`,
    ].join("\n");
  }

  get selectedBlock(): BlockId {
    return this.hotbarBlocks[this.selectedSlot];
  }

  pickBlock(block: BlockId): void {
    if (block === BlockId.Air) return;
    const existingSlot = this.hotbarBlocks.indexOf(block);
    if (existingSlot >= 0) {
      this.selectedSlot = existingSlot;
    } else {
      this.hotbarBlocks[this.selectedSlot] = block;
      this.refreshSlot(this.selectedSlot);
    }
    this.previousSlot = -1;
  }

  showMessage(message: string): void {
    this.selectedName.textContent = message;
    this.selectedNameTimer = 2.2;
  }

  refreshTextures(): void {
    this.slotElements.forEach((_element, index) => this.refreshSlot(index));
    this.buildInventory();
  }

  private buildHotbar(): void {
    this.hotbar.replaceChildren();
    this.hotbarBlocks.forEach((_blockId, index) => {
      const slot = document.createElement("div");
      slot.className = `hotbar-slot${index === 0 ? " selected" : ""}`;
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const number = document.createElement("span");
      number.className = "slot-number";
      number.textContent = `${index + 1}`;
      slot.append(canvas, number);
      this.hotbar.append(slot);
      this.slotElements.push(slot);
    });
    this.slotElements.forEach((_element, index) => this.refreshSlot(index));
  }

  private buildInventory(): void {
    this.inventoryGrid.replaceChildren();
    for (const block of BLOCKS) {
      if (block.id === BlockId.Air) continue;
      const button = document.createElement("button");
      button.className = "inventory-slot";
      button.type = "button";
      button.title = block.name;
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const label = document.createElement("span");
      label.textContent = block.name;
      button.append(canvas, label);
      button.addEventListener("click", () => {
        this.hotbarBlocks[this.selectedSlot] = block.id;
        this.refreshSlot(this.selectedSlot);
        this.previousSlot = -1;
        this.showMessage(block.name);
      });
      this.inventoryGrid.append(button);
      const context = canvas.getContext("2d")!;
      if (block.model === "cross") {
        context.imageSmoothingEnabled = false;
        context.drawImage(this.atlas.tile(block.textures.side), 8, 1, 16, 30);
      } else {
        this.drawBlockIcon(
          context,
          this.atlas.tile(block.textures.top),
          this.atlas.tile(block.textures.side),
        );
      }
    }
  }

  private refreshSlot(index: number): void {
    const canvas = this.slotElements[index].querySelector("canvas")!;
    const context = canvas.getContext("2d")!;
    const block = BLOCKS[this.hotbarBlocks[index]];
    this.drawBlockIcon(
      context,
      this.atlas.tile(block.textures.top),
      this.atlas.tile(block.textures.side),
    );
  }

  private drawBlockIcon(
    context: CanvasRenderingContext2D,
    top: HTMLCanvasElement,
    side: HTMLCanvasElement,
  ): void {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, 32, 32);
    context.imageSmoothingEnabled = false;

    context.save();
    context.setTransform(0.75, 0.375, -0.75, 0.375, 16, 2);
    context.drawImage(top, 0, 0);
    context.restore();

    context.save();
    context.setTransform(0.75, 0.375, 0, 1, 4, 8);
    context.drawImage(side, 0, 0);
    context.fillStyle = "rgb(0 0 0 / 28%)";
    context.fillRect(0, 0, 16, 16);
    context.restore();

    context.save();
    context.setTransform(0.75, -0.375, 0, 1, 16, 14);
    context.drawImage(side, 0, 0);
    context.fillStyle = "rgb(0 0 0 / 14%)";
    context.fillRect(0, 0, 16, 16);
    context.restore();
    context.setTransform(1, 0, 0, 1, 0, 0);
  }

  private setInventoryOpen(open: boolean): void {
    this.inventoryOpen = open;
    this.inventory.classList.toggle("hidden", !open);
    if (open) {
      document.exitPointerLock();
    } else {
      this.input.requestPointerLock();
    }
    this.syncOverlays();
  }

  private readonly syncOverlays = (): void => {
    const playing = document.pointerLockElement !== null;
    this.menu.classList.toggle("hidden", playing || this.inventoryOpen);
    this.inventory.classList.toggle("hidden", !this.inventoryOpen);
    this.game.classList.toggle("playing", playing);
  };
}
