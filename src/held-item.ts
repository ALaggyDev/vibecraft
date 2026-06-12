import * as THREE from "three";
import { BLOCKS, type BlockId } from "./blocks";
import type { Player } from "./player";
import type { TextureAtlas } from "./textures";

export class HeldItemRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  private readonly root = new THREE.Group();
  private readonly block: THREE.Mesh;
  private readonly arm: THREE.Mesh;
  private readonly sleeve: THREE.Mesh;
  private selected: BlockId;
  private swingTime = 0;
  private time = 0;
  private walkPhase = 0;
  private baseX = 0.8;
  private readonly baseY = -0.56;
  private textures: THREE.CanvasTexture[] = [];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly atlas: TextureAtlas,
    initialBlock: BlockId,
  ) {
    this.selected = initialBlock;
    this.camera.position.z = 3;
    this.block = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5));
    this.block.position.set(-0.07, 0.14, 0);
    this.block.rotation.set(-0.42, -0.68, 0.1);
    this.arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.27, 0.72, 0.29),
      new THREE.MeshBasicMaterial({ color: 0xc98f6b }),
    );
    this.arm.position.set(0.22, -0.34, 0.02);
    this.arm.rotation.z = -0.2;
    this.sleeve = new THREE.Mesh(
      new THREE.BoxGeometry(0.292, 0.38, 0.312),
      new THREE.MeshBasicMaterial({ color: 0x4b78a8 }),
    );
    this.sleeve.position.set(0, 0.2, 0);
    this.arm.add(this.sleeve);
    this.root.add(this.arm, this.block);
    this.scene.add(this.root);
    this.refresh();
  }

  swing(): void {
    this.swingTime = 0.34;
  }

  setBlock(block: BlockId): void {
    if (block === this.selected) return;
    this.selected = block;
    this.refresh();
  }

  resize(width: number, height: number): void {
    const aspect = width / height;
    this.camera.left = -aspect;
    this.camera.right = aspect;
    this.camera.top = 1;
    this.camera.bottom = -1;
    this.camera.updateProjectionMatrix();
    this.baseX = aspect - 0.48;
    this.root.position.set(this.baseX, this.baseY, 0);
  }

  update(delta: number, player: Player): void {
    this.time += delta;
    this.swingTime = Math.max(0, this.swingTime - delta);
    const progress = 1 - this.swingTime / 0.34;
    const swing =
      this.swingTime > 0 ? Math.sin(Math.sqrt(progress) * Math.PI) : 0;
    const horizontalSpeed = Math.hypot(player.velocity.x, player.velocity.z);
    const moving = player.grounded
      ? Math.min(1, horizontalSpeed / 4.317)
      : 0;
    this.walkPhase += horizontalSpeed * delta * 1.7;
    const idleX = Math.sin(this.time * 1.2) * 0.006;
    const idleY = Math.cos(this.time * 1.45) * 0.006;
    const walkX = Math.sin(this.walkPhase) * 0.025 * moving;
    const walkY = -Math.abs(Math.cos(this.walkPhase)) * 0.035 * moving;
    this.root.position.set(
      this.baseX + idleX + walkX - swing * 0.22,
      this.baseY + idleY + walkY - swing * 0.16,
      0,
    );
    this.root.rotation.set(
      swing * 0.24,
      -swing * 0.2,
      -swing * 0.72 + Math.sin(this.walkPhase) * 0.018 * moving,
    );
  }

  render(): void {
    const autoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    try {
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);
    } finally {
      this.renderer.autoClear = autoClear;
    }
  }

  refresh(): void {
    for (const texture of this.textures) texture.dispose();
    const oldMaterials = Array.isArray(this.block.material)
      ? this.block.material
      : [this.block.material];
    for (const material of oldMaterials) material.dispose();
    const definition = BLOCKS[this.selected];
    const names = [
      definition.textures.side,
      definition.textures.side,
      definition.textures.top,
      definition.textures.bottom,
      definition.textures.side,
      definition.textures.side,
    ] as const;
    this.textures = names.map((name) => {
      const texture = new THREE.CanvasTexture(this.atlas.tile(name));
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      return texture;
    });
    const shades = [0.6, 0.6, 1, 0.5, 0.8, 0.8];
    this.block.material = this.textures.map(
      (map, index) =>
        new THREE.MeshBasicMaterial({
          map,
          color: new THREE.Color().setRGB(
            shades[index],
            shades[index],
            shades[index],
          ),
          transparent: true,
          alphaTest: 0.08,
        }),
    );
  }
}
