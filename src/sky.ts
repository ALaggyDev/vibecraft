import * as THREE from "three";
import { DAY_LENGTH_SECONDS, SKY_DAY, SKY_NIGHT } from "./constants";

const makeCelestialTexture = (moon: boolean): THREE.CanvasTexture => {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, 16, 16);
  context.fillStyle = moon ? "#e4ebef" : "#fff4a8";
  context.fillRect(1, 1, 14, 14);
  context.fillStyle = moon ? "#bcc8cf" : "#fff9ca";
  if (moon) {
    context.fillRect(3, 4, 3, 2);
    context.fillRect(10, 3, 2, 3);
    context.fillRect(6, 9, 4, 3);
    context.fillRect(2, 12, 2, 2);
  } else {
    context.fillRect(3, 3, 10, 10);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
};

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

export const createStarMaterial = (): THREE.PointsMaterial =>
  new THREE.PointsMaterial({
    color: 0xeaf2ff,
    size: 1.15,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });

export class Sky {
  readonly group = new THREE.Group();
  private readonly dome: THREE.Mesh;
  private readonly stars: THREE.Points;
  private readonly clouds = new THREE.Group();
  private readonly cloudMaterial: THREE.MeshBasicMaterial;
  private readonly sun: THREE.Mesh;
  private readonly moon: THREE.Mesh;
  private elapsed = DAY_LENGTH_SECONDS * 0.5;
  private cloudOffset = 0;
  private readonly dayColor = new THREE.Color(SKY_DAY);
  private readonly nightColor = new THREE.Color(SKY_NIGHT);
  private readonly currentColor = new THREE.Color();
  private readonly zenithColor = new THREE.Color();
  private readonly horizonColor = new THREE.Color();
  private readonly zenithDay = new THREE.Color(0x72b9f0);
  private readonly horizonDay = new THREE.Color(0xb7dcf4);
  private readonly underwaterColor = new THREE.Color(0x174f78);
  private readonly center = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(245, 20, 12),
      new THREE.ShaderMaterial({
        uniforms: {
          zenithColor: { value: new THREE.Color(0x72b9f0) },
          horizonColor: { value: new THREE.Color(0xb7dcf4) },
        },
        vertexShader: `
          varying vec3 vDirection;
          void main() {
            vDirection = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 zenithColor;
          uniform vec3 horizonColor;
          varying vec3 vDirection;
          void main() {
            float heightMix = pow(clamp(vDirection.y, 0.0, 1.0), 0.55);
            gl_FragColor = vec4(mix(horizonColor, zenithColor, heightMix), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
      }),
    );
    this.dome.renderOrder = -1000;
    this.group.add(this.dome);

    const starPositions: number[] = [];
    let starState = 0x51a7f00d;
    const starRandom = (): number => {
      starState = Math.imul(starState ^ (starState >>> 15), 1 | starState);
      starState ^= starState + Math.imul(starState ^ (starState >>> 7), 61 | starState);
      return ((starState ^ (starState >>> 14)) >>> 0) / 4294967296;
    };
    for (let index = 0; index < 550; index += 1) {
      const theta = starRandom() * Math.PI * 2;
      const y = 0.08 + starRandom() * 0.92;
      const radius = Math.sqrt(1 - y * y) * 225;
      starPositions.push(
        Math.cos(theta) * radius,
        y * 225,
        Math.sin(theta) * radius,
      );
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(starPositions, 3),
    );
    this.stars = new THREE.Points(
      starGeometry,
      createStarMaterial(),
    );
    this.stars.renderOrder = -900;
    this.group.add(this.stars);

    const cloudGeometry = makeCloudGeometry();
    this.cloudMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    for (let tileZ = -1; tileZ <= 1; tileZ += 1) {
      for (let tileX = -1; tileX <= 1; tileX += 1) {
        const cloudTile = new THREE.Mesh(cloudGeometry, this.cloudMaterial);
        cloudTile.position.set(tileX * 320, 0, tileZ * 320);
        cloudTile.renderOrder = -100;
        this.clouds.add(cloudTile);
      }
    }
    this.clouds.position.y = 116;
    this.group.add(this.clouds);

    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({
        map: makeCelestialTexture(false),
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.01,
        fog: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.sun.renderOrder = -800;
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({
        map: makeCelestialTexture(true),
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.01,
        fog: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.moon.renderOrder = -800;
    this.group.add(this.sun, this.moon);
  }

  update(
    delta: number,
    camera: THREE.Camera,
    materials: readonly THREE.ShaderMaterial[],
    submerged = false,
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
    const environmentColor = submerged ? this.underwaterColor : this.currentColor;
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(environmentColor);
      this.scene.fog.density = submerged ? 0.052 : 0.0065;
    }
    this.renderer.setClearColor(environmentColor);

    this.zenithColor
      .set(0x020712)
      .lerp(this.zenithDay, daylight);
    this.horizonColor
      .set(0x101c31)
      .lerp(this.horizonDay, daylight);
    const domeMaterial = this.dome.material as THREE.ShaderMaterial;
    (domeMaterial.uniforms.zenithColor.value as THREE.Color).copy(this.zenithColor);
    (domeMaterial.uniforms.horizonColor.value as THREE.Color).copy(this.horizonColor);
    (this.stars.material as THREE.PointsMaterial).opacity = (1 - daylight) ** 2;

    this.tint.setRGB(
      submerged ? 0.35 : 0.34 + daylight * 0.66,
      submerged ? 0.58 : 0.4 + daylight * 0.6,
      submerged ? 0.7 : 0.55 + daylight * 0.45,
    );
    for (const material of materials) {
      (material.uniforms.daylight.value as THREE.Color).copy(this.tint);
      (material.uniforms.fogColor.value as THREE.Color).copy(environmentColor);
      material.uniforms.fogDensity.value = submerged ? 0.052 : 0.0065;
      material.uniforms.time.value = this.elapsed;
    }
    this.cloudMaterial.color.setRGB(
      0.32 + daylight * 0.68,
      0.35 + daylight * 0.65,
      0.42 + daylight * 0.58,
    );

    this.center.set(camera.position.x, 70, camera.position.z);
    const radius = 185;
    this.sun.position.set(
      this.center.x + Math.cos(angle) * radius,
      this.center.y + Math.sin(angle) * radius,
      this.center.z,
    );
    this.moon.position.set(
      this.center.x - Math.cos(angle) * radius,
      this.center.y - Math.sin(angle) * radius,
      this.center.z,
    );
    this.sun.lookAt(camera.position);
    this.moon.lookAt(camera.position);
    this.clouds.position.x =
      Math.floor(camera.position.x / 320) * 320 + this.cloudOffset;
    this.clouds.position.z = Math.floor(camera.position.z / 320) * 320;
    this.dome.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    this.dome.visible = !submerged;
    this.stars.visible = !submerged;
    this.clouds.visible = !submerged;
    this.sun.visible = !submerged;
    this.moon.visible = !submerged;
  }
}
