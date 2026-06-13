import { BlockId, BLOCKS, HOTBAR_BLOCKS } from "./blocks";
import { CHUNK_SIZE } from "./constants";
import type { Input } from "./input";
import type { Player } from "./player";
import type { TextureAtlas } from "./textures";
import type { World } from "./world";

export interface UISounds {
  readonly select?: () => void;
  readonly inventory?: (open: boolean) => void;
}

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
  private readonly inventoryHotbar =
    document.querySelector<HTMLDivElement>("#inventory-hotbar")!;
  private readonly slotElements: HTMLDivElement[] = [];
  private readonly inventoryHotbarSlotElements: HTMLDivElement[] = [];
  private readonly inventorySlotElements = new Map<BlockId, HTMLButtonElement>();
  private hoveredInventoryBlock: BlockId | null = null;
  private pickedInventoryBlock: BlockId | null = null;
  private draggedInventoryBlock: BlockId | null = null;
  private draggedInventoryElement: HTMLButtonElement | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private suppressInventoryClick = false;
  private debugVisible = false;
  private selectedNameTimer = 0;
  private previousSlot = 0;
  private previousBlock = this.hotbarBlocks[0];
  private fps = 60;
  private fpsTimer = 0;
  private frameCount = 0;

  constructor(
    private readonly input: Input,
    private readonly atlas: TextureAtlas,
    private readonly sounds: UISounds = {},
  ) {
    this.buildHotbar();
    this.buildInventory();
    this.buildInventoryHotbar();
    this.debug.classList.add("hidden");
    document.addEventListener("pointerlockchange", this.syncOverlays);
    window.addEventListener("pointermove", this.onInventoryPointerMove);
    window.addEventListener("pointerup", this.onInventoryPointerUp);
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
      if (!this.input.wasPressed(`Digit${slot + 1}`)) continue;
      const inventoryBlock =
        this.hoveredInventoryBlock ?? this.pickedInventoryBlock;
      if (this.inventoryOpen && inventoryBlock !== null) {
        this.setHotbarBlock(slot, inventoryBlock);
      }
      this.selectedSlot = slot;
    }
    if (this.input.wheel !== 0) {
      this.selectedSlot =
        (this.selectedSlot + Math.sign(this.input.wheel) + this.hotbarBlocks.length) %
        this.hotbarBlocks.length;
    }
    this.slotElements.forEach((element, index) => {
      element.classList.toggle("selected", index === this.selectedSlot);
      this.inventoryHotbarSlotElements[index]?.classList.toggle(
        "selected",
        index === this.selectedSlot,
      );
    });
    if (
      this.selectedSlot !== this.previousSlot ||
      this.selectedBlock !== this.previousBlock
    ) {
      this.sounds.select?.();
      this.previousSlot = this.selectedSlot;
      this.previousBlock = this.selectedBlock;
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
      this.setHotbarBlock(this.selectedSlot, block);
    }
  }

  showMessage(message: string): void {
    this.selectedName.textContent = message;
    this.selectedNameTimer = 2.2;
  }

  refreshTextures(): void {
    this.hotbarBlocks.forEach((_block, index) => this.refreshSlot(index));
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
    this.inventorySlotElements.clear();
    for (const block of BLOCKS) {
      if (block.id === BlockId.Air) continue;
      const button = document.createElement("button");
      button.className = "inventory-slot";
      button.classList.toggle("picked", this.pickedInventoryBlock === block.id);
      button.type = "button";
      button.title = block.name;
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const label = document.createElement("span");
      label.textContent = block.name;
      button.append(canvas, label);
      button.addEventListener("click", () => {
        if (this.suppressInventoryClick) {
          this.suppressInventoryClick = false;
          return;
        }
        this.pickInventoryBlock(block.id);
      });
      button.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        this.draggedInventoryBlock = block.id;
        this.draggedInventoryElement = button;
        this.dragStartX = event.clientX;
        this.dragStartY = event.clientY;
        this.dragMoved = false;
      });
      button.addEventListener("pointerenter", () => {
        this.hoveredInventoryBlock = block.id;
      });
      button.addEventListener("pointerleave", () => {
        if (this.hoveredInventoryBlock === block.id) {
          this.hoveredInventoryBlock = null;
        }
      });
      this.inventoryGrid.append(button);
      this.inventorySlotElements.set(block.id, button);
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

  private buildInventoryHotbar(): void {
    this.inventoryHotbar.replaceChildren();
    this.inventoryHotbarSlotElements.length = 0;
    this.hotbarBlocks.forEach((_block, index) => {
      const slot = document.createElement("div");
      slot.className = `hotbar-slot inventory-hotbar-slot${
        index === this.selectedSlot ? " selected" : ""
      }`;
      const canvas = document.createElement("canvas");
      canvas.width = 32;
      canvas.height = 32;
      const number = document.createElement("span");
      number.className = "slot-number";
      number.textContent = `${index + 1}`;
      slot.append(canvas, number);
      slot.dataset.slot = `${index}`;
      slot.addEventListener("click", () => {
        if (this.pickedInventoryBlock !== null) {
          this.setHotbarBlock(index, this.pickedInventoryBlock);
        }
        this.selectedSlot = index;
      });
      this.inventoryHotbar.append(slot);
      this.inventoryHotbarSlotElements.push(slot);
    });
    this.hotbarBlocks.forEach((_block, index) => this.refreshSlot(index));
  }

  private readonly onInventoryPointerMove = (event: PointerEvent): void => {
    if (this.draggedInventoryBlock === null || this.dragMoved) return;
    if (
      Math.hypot(
        event.clientX - this.dragStartX,
        event.clientY - this.dragStartY,
      ) < 5
    ) {
      return;
    }
    this.dragMoved = true;
    this.draggedInventoryElement?.classList.add("dragging");
    this.inventory.classList.add("dragging-item");
  };

  private readonly onInventoryPointerUp = (event: PointerEvent): void => {
    if (this.draggedInventoryBlock === null) return;
    const block = this.draggedInventoryBlock;
    if (this.dragMoved) {
      const target = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>(".inventory-hotbar-slot");
      const slot = Number(target?.dataset.slot);
      if (target && Number.isInteger(slot) && slot >= 0 && slot < 9) {
        this.setHotbarBlock(slot, block);
        this.selectedSlot = slot;
      }
      this.suppressInventoryClick = true;
      window.setTimeout(() => {
        this.suppressInventoryClick = false;
      }, 0);
    }
    this.draggedInventoryElement?.classList.remove("dragging");
    this.inventory.classList.remove("dragging-item");
    this.draggedInventoryBlock = null;
    this.draggedInventoryElement = null;
    this.dragMoved = false;
  };

  private refreshSlot(index: number): void {
    const block = BLOCKS[this.hotbarBlocks[index]];
    for (const element of [
      this.slotElements[index],
      this.inventoryHotbarSlotElements[index],
    ]) {
      if (!element) continue;
      element.dataset.blockId = `${block.id}`;
      element.title = `${index + 1}: ${block.name}`;
      const canvas = element.querySelector("canvas")!;
      const context = canvas.getContext("2d")!;
      this.drawBlockIcon(
        context,
        this.atlas.tile(block.textures.top),
        this.atlas.tile(block.textures.side),
      );
    }
  }

  private setHotbarBlock(slot: number, block: BlockId): void {
    this.hotbarBlocks[slot] = block;
    this.refreshSlot(slot);
    this.previousSlot = -1;
    this.showMessage(BLOCKS[block].name);
  }

  private pickInventoryBlock(block: BlockId): void {
    this.pickedInventoryBlock = block;
    this.sounds.select?.();
    for (const [id, element] of this.inventorySlotElements) {
      element.classList.toggle("picked", id === block);
    }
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
    this.sounds.inventory?.(open);
    this.game.classList.toggle("inventory-open", open);
    this.inventory.classList.toggle("hidden", !open);
    if (open) {
      document.exitPointerLock();
    } else {
      this.hoveredInventoryBlock = null;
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
