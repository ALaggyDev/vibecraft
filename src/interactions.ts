import * as THREE from "three";
import { BlockId, BLOCKS } from "./blocks";
import { REACH } from "./constants";
import type { Input } from "./input";
import type { Player } from "./player";
import { raycastVoxels, type VoxelHit } from "./raycast";
import type { CrackTextures } from "./textures";
import type { World } from "./world";

export class Interactions {
  readonly group = new THREE.Group();
  private readonly outline: THREE.LineSegments;
  private readonly crack: THREE.Mesh;
  private target: VoxelHit | null = null;
  private breakingKey = "";
  private breakElapsed = 0;
  private crackStage = -1;

  constructor(
    private readonly world: World,
    private readonly player: Player,
    private readonly input: Input,
    crackTextures: CrackTextures,
    private readonly selectedBlock: () => BlockId,
    private readonly onSwing: () => void,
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

  update(delta: number): number {
    const direction = new THREE.Vector3();
    this.player.camera.getWorldDirection(direction);
    this.target = raycastVoxels(
      this.world,
      this.player.camera.position,
      direction,
      REACH,
    );
    if (this.target) {
      const center = new THREE.Vector3(
        this.target.x + 0.5,
        this.target.y + 0.5,
        this.target.z + 0.5,
      );
      this.outline.position.copy(center);
      this.outline.visible = true;
    } else {
      this.outline.visible = false;
    }

    if (this.input.mousePressed.has(0)) this.onSwing();
    if (this.input.mouseButtons.has(0) && this.target) {
      this.updateBreaking(delta, this.target);
    } else {
      this.resetBreaking();
    }
    if (this.input.mousePressed.has(2) && this.target) {
      this.place(this.target);
      this.onSwing();
    }
    const breakTime = this.target ? BLOCKS[this.target.block].breakTime : Infinity;
    return Number.isFinite(breakTime) ? Math.min(1, this.breakElapsed / breakTime) : 0;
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
    }
    this.crack.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    this.crack.visible = true;
    if (this.breakElapsed >= breakTime) {
      this.world.setBlock(target.x, target.y, target.z, BlockId.Air);
      this.resetBreaking();
    }
  }

  private place(target: VoxelHit): void {
    const x = target.x + target.normal.x;
    const y = target.y + target.normal.y;
    const z = target.z + target.normal.z;
    if (this.world.getBlock(x, y, z) !== BlockId.Air) return;
    if (this.player.intersectsBlock(x, y, z)) return;
    this.world.setBlock(x, y, z, this.selectedBlock());
  }

  private resetBreaking(): void {
    this.breakingKey = "";
    this.breakElapsed = 0;
    this.crackStage = -1;
    this.crack.visible = false;
  }
}
