import * as THREE from "three";
import { DAY_LENGTH_SECONDS, SKY_DAY, SKY_NIGHT } from "./constants";

const makeCloudGeometry = (): THREE.BufferGeometry => {
  const positions: number[] = [];
  const indices: number[] = [];
  let vertex = 0;
  let state = 0x91bca771;
  const random = (): number => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
  for (let cloud = 0; cloud < 55; cloud += 1) {
    const centerX = (random() - 0.5) * 320;
    const centerZ = (random() - 0.5) * 320;
    const width = 12 + Math.floor(random() * 24);
    const depth = 5 + Math.floor(random() * 10);
    const lobes = 2 + Math.floor(random() * 4);
    for (let lobe = 0; lobe < lobes; lobe += 1) {
      const x = centerX + (random() - 0.5) * width;
      const z = centerZ + (random() - 0.5) * depth;
      const lobeWidth = width * (0.45 + random() * 0.35);
      const lobeDepth = depth * (0.55 + random() * 0.45);
      positions.push(
        x - lobeWidth,
        0,
        z - lobeDepth,
        x + lobeWidth,
        0,
        z - lobeDepth,
        x + lobeWidth,
        0,
        z + lobeDepth,
        x - lobeWidth,
        0,
        z + lobeDepth,
      );
      indices.push(vertex, vertex + 1, vertex + 2, vertex, vertex + 2, vertex + 3);
      vertex += 4;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
};

export class Sky {
  readonly group = new THREE.Group();
  private readonly clouds: THREE.Mesh;
  private readonly sun: THREE.Mesh;
  private readonly moon: THREE.Mesh;
  private elapsed = DAY_LENGTH_SECONDS * 0.5;
  private cloudOffset = 0;
  private readonly dayColor = new THREE.Color(SKY_DAY);
  private readonly nightColor = new THREE.Color(SKY_NIGHT);
  private readonly currentColor = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.clouds = new THREE.Mesh(
      makeCloudGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: true,
      }),
    );
    this.clouds.position.y = 116;
    this.clouds.renderOrder = 2;
    this.group.add(this.clouds);

    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({
        color: 0xfff4a8,
        fog: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({
        color: 0xdde8ef,
        fog: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.group.add(this.sun, this.moon);
  }

  update(
    delta: number,
    camera: THREE.Camera,
    materials: readonly THREE.ShaderMaterial[],
  ): void {
    this.elapsed = (this.elapsed + delta) % DAY_LENGTH_SECONDS;
    this.cloudOffset = (this.cloudOffset + delta * 0.55) % 320;
    const phase = this.elapsed / DAY_LENGTH_SECONDS;
    const angle = phase * Math.PI * 2 - Math.PI / 2;
    const sunHeight = Math.sin(angle);
    const daylight = THREE.MathUtils.smoothstep(sunHeight, -0.24, 0.18);
    const skyMix = 0.08 + daylight * 0.92;
    this.currentColor.copy(this.nightColor).lerp(this.dayColor, skyMix);
    this.scene.background = this.currentColor;
    if (this.scene.fog) this.scene.fog.color.copy(this.currentColor);
    this.renderer.setClearColor(this.currentColor);

    const tint = new THREE.Color().setRGB(
      0.34 + daylight * 0.66,
      0.4 + daylight * 0.6,
      0.55 + daylight * 0.45,
    );
    for (const material of materials) {
      (material.uniforms.daylight.value as THREE.Color).copy(tint);
    }
    const cloudMaterial = this.clouds.material as THREE.MeshBasicMaterial;
    cloudMaterial.color.setRGB(
      0.32 + daylight * 0.68,
      0.35 + daylight * 0.65,
      0.42 + daylight * 0.58,
    );

    const center = new THREE.Vector3(camera.position.x, 70, camera.position.z);
    const radius = 185;
    this.sun.position.set(
      center.x + Math.cos(angle) * radius,
      center.y + Math.sin(angle) * radius,
      center.z - 80,
    );
    this.moon.position.set(
      center.x - Math.cos(angle) * radius,
      center.y - Math.sin(angle) * radius,
      center.z - 80,
    );
    this.sun.lookAt(camera.position);
    this.moon.lookAt(camera.position);
    this.clouds.position.x = Math.round(camera.position.x / 32) * 32 + this.cloudOffset;
    this.clouds.position.z = Math.round(camera.position.z / 32) * 32;
  }
}
