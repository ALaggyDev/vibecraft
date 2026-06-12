import * as THREE from "three";
import { BLOCKS, type BlockId, type TextureName } from "./blocks";
import type { TextureAtlas } from "./textures";

interface Particle {
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly color: THREE.Color;
  age: number;
  readonly lifetime: number;
  readonly size: number;
}

const MAX_PARTICLES = 256;

export class BlockParticles {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly averageColors = new Map<string, THREE.Color>();
  private atlasVersion = -1;

  constructor(private readonly atlas: TextureAtlas) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }),
      MAX_PARTICLES,
    );
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.mesh);
  }

  spawn(
    block: BlockId,
    center: THREE.Vector3,
    normal: THREE.Vector3,
    count: number,
  ): void {
    const texture = BLOCKS[block].textures.side;
    const baseColor = this.averageTextureColor(texture);
    for (let index = 0; index < count; index += 1) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const spread = count > 4 ? 0.82 : 0.34;
      const position = center.clone().add(
        new THREE.Vector3(
          (Math.random() - 0.5) * spread,
          (Math.random() - 0.5) * spread,
          (Math.random() - 0.5) * spread,
        ),
      );
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 2.8,
        1.4 + Math.random() * 2.7,
        (Math.random() - 0.5) * 2.8,
      ).addScaledVector(normal, 0.8 + Math.random() * 1.5);
      const color = baseColor
        .clone()
        .multiplyScalar(0.78 + Math.random() * 0.28);
      this.particles.push({
        position,
        velocity,
        color,
        age: 0,
        lifetime: 0.45 + Math.random() * 0.5,
        size: 0.055 + Math.random() * 0.075,
      });
    }
  }

  update(delta: number): void {
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.age += delta;
      if (particle.age >= particle.lifetime) {
        this.particles.splice(index, 1);
        continue;
      }
      particle.velocity.y -= 12 * delta;
      particle.velocity.multiplyScalar(Math.exp(-delta * 1.8));
      particle.position.addScaledVector(particle.velocity, delta);
    }

    this.mesh.count = this.particles.length;
    this.particles.forEach((particle, index) => {
      const fade = Math.max(0.25, 1 - particle.age / particle.lifetime);
      this.scale.setScalar(particle.size * fade);
      this.matrix.compose(particle.position, this.rotation, this.scale);
      this.mesh.setMatrixAt(index, this.matrix);
      this.mesh.setColorAt(index, particle.color);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private averageTextureColor(textureName: TextureName): THREE.Color {
    if (this.atlasVersion !== this.atlas.version) {
      this.atlasVersion = this.atlas.version;
      this.averageColors.clear();
    }
    const cached = this.averageColors.get(textureName);
    if (cached) return cached;
    const canvas = this.atlas.tile(textureName);
    const pixels = canvas
      .getContext("2d", { willReadFrequently: true })!
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index + 3] < 64) continue;
      red += pixels[index];
      green += pixels[index + 1];
      blue += pixels[index + 2];
      count += 1;
    }
    const color = new THREE.Color().setRGB(
      red / Math.max(1, count) / 255,
      green / Math.max(1, count) / 255,
      blue / Math.max(1, count) / 255,
      THREE.SRGBColorSpace,
    );
    this.averageColors.set(textureName, color);
    return color;
  }
}
