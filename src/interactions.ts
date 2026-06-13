import * as THREE from "three";
import { BlockId, BLOCKS } from "./blocks";
import { REACH } from "./constants";
import type { Input } from "./input";
import type { Player } from "./player";
import type { BlockParticles } from "./particles";
import { raycastVoxels, type VoxelHit } from "./raycast";
import type { CrackTextures } from "./textures";
import type { World } from "./world";

export interface InteractionSounds {
  readonly hit?: (block: BlockId) => void;
  readonly break?: (block: BlockId) => void;
  readonly place?: (block: BlockId) => void;
}

export class Interactions {
  readonly group = new THREE.Group();
  private readonly outline: THREE.LineSegments;
  private readonly crack: THREE.Mesh;
  private target: VoxelHit | null = null;
  private breakingKey = "";
  private breakElapsed = 0;
  private crackStage = -1;
  private placeCooldown = 0;
  private miningSwingCooldown = 0;
  private readonly direction = new THREE.Vector3();
  private readonly targetCenter = new THREE.Vector3();
  private readonly particleOrigin = new THREE.Vector3();

  constructor(
    private readonly world: World,
    private readonly player: Player,
    private readonly input: Input,
    crackTextures: CrackTextures,
    private readonly particles: BlockParticles,
    private readonly selectedBlock: () => BlockId,
    private readonly onPickBlock: (block: BlockId) => void,
    private readonly onSwing: () => void,
    private readonly sounds: InteractionSounds = {},
  ) {
    const outlineGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    this.outline = new THREE.LineSegments(
      outlineGeometry,
      new THREE.LineBasicMaterial({
        color: 0x080808,
        transparent: true,
        opacity: 0.9,
        depthTest: true,
      }),
    );
    this.outline.visible = false;
    this.group.add(this.outline);

    const crackMaterial = new THREE.MeshBasicMaterial({
      map: crackTextures.stages[0],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.crack = new THREE.Mesh(new THREE.BoxGeometry(1.004, 1.004, 1.004), crackMaterial);
    this.crack.visible = false;
    this.crack.userData.stages = crackTextures.stages;
    this.group.add(this.crack);
  }

  update(delta: number): void {
    this.placeCooldown = Math.max(0, this.placeCooldown - delta);
    this.miningSwingCooldown = Math.max(0, this.miningSwingCooldown - delta);
    this.player.camera.getWorldDirection(this.direction);
    this.target = raycastVoxels(
      this.world,
      this.player.camera.position,
      this.direction,
      REACH,
    );
    if (this.target) {
      this.targetCenter.set(
        this.target.x + 0.5,
        this.target.y + 0.5,
        this.target.z + 0.5,
      );
      this.outline.position.copy(this.targetCenter);
      this.outline.visible = true;
    } else {
      this.outline.visible = false;
    }
    if (this.input.mousePressed.has(1) && this.target) {
      this.onPickBlock(this.target.block);
    }

    if (this.input.mousePressed.has(0)) {
      this.onSwing();
      if (this.target) this.sounds.hit?.(this.target.block);
      this.miningSwingCooldown = 0.25;
    }
    if (this.input.mouseButtons.has(0) && this.target) {
      if (this.miningSwingCooldown === 0) {
        this.onSwing();
        this.sounds.hit?.(this.target.block);
        this.miningSwingCooldown = 0.25;
      }
      this.updateBreaking(delta, this.target);
    } else {
      this.miningSwingCooldown = 0;
      this.resetBreaking();
    }
    if (this.input.mousePressed.has(2) && this.target) {
      if (this.place(this.target)) this.onSwing();
      this.placeCooldown = 0.2;
    } else if (
      this.input.mouseButtons.has(2) &&
      this.target &&
      this.placeCooldown === 0
    ) {
      if (this.place(this.target)) this.onSwing();
      this.placeCooldown = 0.2;
    }
  }

  suspend(): void {
    this.target = null;
    this.outline.visible = false;
    this.resetBreaking();
  }

  private updateBreaking(delta: number, target: VoxelHit): void {
    const key = `${target.x},${target.y},${target.z}`;
    if (key !== this.breakingKey) {
      this.breakingKey = key;
      this.breakElapsed = 0;
    }
    const breakTime = BLOCKS[target.block].breakTime;
    if (!Number.isFinite(breakTime)) {
      this.crack.visible = false;
      return;
    }
    this.breakElapsed += delta;
    const progress = Math.min(0.999, this.breakElapsed / breakTime);
    const stage = Math.floor(progress * 10);
    if (stage !== this.crackStage) {
      this.crackStage = stage;
      const material = this.crack.material as THREE.MeshBasicMaterial;
      material.map = (this.crack.userData.stages as readonly THREE.Texture[])[stage];
      material.needsUpdate = true;
      this.particleOrigin
        .set(target.x + 0.5, target.y + 0.5, target.z + 0.5)
        .addScaledVector(target.normal, 0.51);
      this.particles.spawn(
        target.block,
        this.particleOrigin,
        target.normal,
        2,
      );
    }
    this.crack.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    this.crack.visible = true;
    if (this.breakElapsed >= breakTime) {
      this.particles.spawn(
        target.block,
        new THREE.Vector3(target.x + 0.5, target.y + 0.5, target.z + 0.5),
        target.normal,
        24,
      );
      if (this.world.setBlock(target.x, target.y, target.z, BlockId.Air)) {
        this.sounds.break?.(target.block);
      }
      this.resetBreaking();
    }
  }

  private place(target: VoxelHit): boolean {
    const replaceTarget = BLOCKS[target.block].replaceable;
    const x = replaceTarget ? target.x : target.x + target.normal.x;
    const y = replaceTarget ? target.y : target.y + target.normal.y;
    const z = replaceTarget ? target.z : target.z + target.normal.z;
    if (!BLOCKS[this.world.getBlock(x, y, z)].replaceable) return false;
    if (this.player.intersectsBlock(x, y, z)) return false;
    const block = this.selectedBlock();
    const placed = this.world.setBlock(x, y, z, block);
    if (placed) this.sounds.place?.(block);
    return placed;
  }

  private resetBreaking(): void {
    this.breakingKey = "";
    this.breakElapsed = 0;
    this.crackStage = -1;
    this.crack.visible = false;
  }
}
