import * as THREE from "three";
import { BLOCKS, type BlockId } from "./blocks";
import type { TextureAtlas } from "./textures";

export class HeldItemRenderer {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  private readonly root = new THREE.Group();
  private readonly block: THREE.Mesh;
  private readonly arm: THREE.Mesh;
  private selected: BlockId;
  private swingTime = 0;
  private textures: THREE.CanvasTexture[] = [];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly atlas: TextureAtlas,
    initialBlock: BlockId,
  ) {
    this.selected = initialBlock;
    this.camera.position.z = 3;
    this.block = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.52, 0.52));
    this.block.rotation.set(-0.35, -0.65, 0.12);
    this.arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.85, 0.3),
      new THREE.MeshBasicMaterial({ color: 0xc88c64 }),
    );
    this.arm.position.set(0.22, -0.46, -0.08);
    this.arm.rotation.z = -0.22;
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
    this.root.position.set(aspect - 0.48, -0.53, 0);
  }

  update(delta: number): void {
    this.swingTime = Math.max(0, this.swingTime - delta);
    const progress = 1 - this.swingTime / 0.34;
    const swing = this.swingTime > 0 ? Math.sin(progress * Math.PI) : 0;
    this.root.rotation.z = -swing * 0.7;
    this.root.position.y = -0.53 - swing * 0.18;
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
    this.block.material = this.textures.map(
      (map) =>
        new THREE.MeshBasicMaterial({
          map,
          transparent: true,
          alphaTest: 0.08,
        }),
    );
  }
}
