import * as THREE from "three";
import { BlockId, BLOCKS, textureForFace } from "./blocks";
import { CHUNK_SIZE, WORLD_HEIGHT } from "./constants";
import { ambientOcclusion, smoothSkyLight, type BlockAccess } from "./lighting";
import type { Chunk } from "./chunk";
import type { TextureAtlas } from "./textures";

type Vec3Tuple = readonly [number, number, number];

interface Face {
  readonly normal: Vec3Tuple;
  readonly tangentU: Vec3Tuple;
  readonly tangentV: Vec3Tuple;
  readonly vertices: readonly Vec3Tuple[];
  readonly shade: number;
  readonly textureFace: "top" | "bottom" | "side";
}

const FACES: readonly Face[] = [
  {
    normal: [1, 0, 0],
    tangentU: [0, 0, 1],
    tangentV: [0, 1, 0],
    vertices: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    shade: 0.6,
    textureFace: "side",
  },
  {
    normal: [-1, 0, 0],
    tangentU: [0, 0, 1],
    tangentV: [0, 1, 0],
    vertices: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    shade: 0.6,
    textureFace: "side",
  },
  {
    normal: [0, 1, 0],
    tangentU: [1, 0, 0],
    tangentV: [0, 0, 1],
    vertices: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    shade: 1,
    textureFace: "top",
  },
  {
    normal: [0, -1, 0],
    tangentU: [1, 0, 0],
    tangentV: [0, 0, 1],
    vertices: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    shade: 0.5,
    textureFace: "bottom",
  },
  {
    normal: [0, 0, 1],
    tangentU: [1, 0, 0],
    tangentV: [0, 1, 0],
    vertices: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    shade: 0.8,
    textureFace: "side",
  },
  {
    normal: [0, 0, -1],
    tangentU: [1, 0, 0],
    tangentV: [0, 1, 0],
    vertices: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    shade: 0.8,
    textureFace: "side",
  },
];

const INDICES = [0, 1, 2, 0, 2, 3] as const;
const WHITE_TINT = [1, 1, 1] as const;
const FOREST_GRASS_TINT = [0.82, 0.95, 0.78] as const;
const FOREST_LEAF_TINT = [0.76, 0.9, 0.72] as const;
const COLD_FOLIAGE_TINT = [0.78, 0.88, 0.82] as const;

const foliageTint = (
  id: BlockId,
  textureFace: Face["textureFace"],
  biome: string,
): Vec3Tuple => {
  const tinted =
    (id === BlockId.Grass && textureFace === "top") ||
    id === BlockId.OakLeaves ||
    id === BlockId.TallGrass;
  if (!tinted) return WHITE_TINT;
  if (biome === "Forest") {
    return id === BlockId.OakLeaves ? FOREST_LEAF_TINT : FOREST_GRASS_TINT;
  }
  if (biome === "Snowy Hills") return COLD_FOLIAGE_TINT;
  return WHITE_TINT;
};

interface GeometryData {
  positions: number[];
  uvs: number[];
  colors: number[];
  water: number[];
  indices: number[];
}

const geometryData = (): GeometryData => ({
  positions: [],
  uvs: [],
  colors: [],
  water: [],
  indices: [],
});

const shouldRenderFace = (id: BlockId, neighbor: BlockId): boolean => {
  if (neighbor === BlockId.Air) return true;
  if (id === BlockId.Water) {
    return neighbor !== BlockId.Water && BLOCKS[neighbor].transparent;
  }
  if (id === BlockId.Glass) return neighbor !== BlockId.Glass;
  if (id === BlockId.OakLeaves) return neighbor !== BlockId.OakLeaves;
  return BLOCKS[neighbor].transparent;
};

const buildGeometry = (data: GeometryData): THREE.BufferGeometry | null => {
  if (data.positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(data.uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(data.colors, 3));
  geometry.setAttribute("water", new THREE.Float32BufferAttribute(data.water, 1));
  geometry.setIndex(data.indices);
  geometry.computeBoundingSphere();
  return geometry;
};

export const createVoxelMaterial = (
  atlas: TextureAtlas,
  transparent: boolean,
): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    uniforms: {
      atlas: { value: atlas.texture },
      daylight: { value: new THREE.Color(1, 1, 1) },
      fogColor: { value: new THREE.Color(0x78b6e7) },
      fogDensity: { value: 0.0065 },
      time: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vFogDepth;
      varying float vWater;
      varying vec3 vWorldPosition;
      attribute float water;
      void main() {
        vUv = uv;
        vColor = color;
        vWater = water;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vec4 viewPosition = viewMatrix * worldPosition;
        vWorldPosition = worldPosition.xyz;
        vFogDepth = -viewPosition.z;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform vec3 daylight;
      uniform vec3 fogColor;
      uniform float fogDensity;
      uniform float time;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vFogDepth;
      varying float vWater;
      varying vec3 vWorldPosition;
      void main() {
        vec4 texel = texture2D(atlas, vUv);
        if (texel.a < 0.08) discard;
        float waterShimmer = 1.0;
        if (vWater > 0.5) {
          waterShimmer += sin(
            vWorldPosition.x * 0.7 +
            vWorldPosition.z * 0.55 +
            time * 1.4
          ) * 0.035;
          texel.rgb *= vec3(0.72, 0.9, 1.08);
          texel.a = max(texel.a, 0.8);
        }
        gl_FragColor = vec4(texel.rgb * vColor * daylight * waterShimmer, texel.a);
        float fogFactor = 1.0 - exp(
          -fogDensity * fogDensity * vFogDepth * vFogDepth
        );
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(fogFactor, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    vertexColors: true,
    transparent,
    depthWrite: !transparent,
    alphaTest: transparent ? 0 : 0.08,
    side: transparent ? THREE.DoubleSide : THREE.FrontSide,
  });

export class ChunkMesher {
  constructor(
    private readonly world: BlockAccess,
    private readonly atlas: TextureAtlas,
    readonly opaqueMaterial: THREE.ShaderMaterial,
    readonly transparentMaterial: THREE.ShaderMaterial,
  ) {}

  mesh(chunk: Chunk): void {
    const opaque = geometryData();
    const water = geometryData();
    const glass = geometryData();
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    for (let y = 0; y <= Math.min(chunk.maxY, WORLD_HEIGHT - 1); y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          const id = chunk.get(x, y, z);
          if (id === BlockId.Air) continue;
          const worldX = originX + x;
          const worldZ = originZ + z;
          if (BLOCKS[id].model === "cross") {
            this.addCross(opaque, id, x, y, z, worldX, worldZ);
            continue;
          }
          for (const face of FACES) {
            const neighbor = this.world.getBlock(
              worldX + face.normal[0],
              y + face.normal[1],
              worldZ + face.normal[2],
            ) as BlockId;
            if (!shouldRenderFace(id, neighbor)) continue;
            const target =
              id === BlockId.Water
                ? water
                : id === BlockId.Glass
                  ? glass
                  : opaque;
            this.addFace(target, id, x, y, z, worldX, worldZ, face);
          }
        }
      }
    }

    const opaqueGeometry = buildGeometry(opaque);
    const waterGeometry = buildGeometry(water);
    const glassGeometry = buildGeometry(glass);
    const opaqueMesh = opaqueGeometry
      ? new THREE.Mesh(opaqueGeometry, this.opaqueMaterial)
      : null;
    const waterMesh = waterGeometry
      ? new THREE.Mesh(waterGeometry, this.transparentMaterial)
      : null;
    const glassMesh = glassGeometry
      ? new THREE.Mesh(glassGeometry, this.transparentMaterial)
      : null;
    if (waterMesh) waterMesh.renderOrder = 1;
    if (glassMesh) glassMesh.renderOrder = 2;
    chunk.replaceMeshes(opaqueMesh, waterMesh, glassMesh);
  }

  private addCross(
    data: GeometryData,
    id: BlockId,
    x: number,
    y: number,
    z: number,
    worldX: number,
    worldZ: number,
  ): void {
    const [u0, v0, u1, v1] = this.atlas.uv(textureForFace(id, "side"));
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ] as const;
    const brightness = smoothSkyLight(this.world, worldX, y + 1, worldZ);
    const tint = foliageTint(
      id,
      "side",
      this.world.getBiome?.(worldX, worldZ) ?? "Plains",
    );
    const planes = [
      [
        [0.12, 0, 0.12],
        [0.88, 0, 0.88],
        [0.88, 1, 0.88],
        [0.12, 1, 0.12],
      ],
      [
        [0.88, 0, 0.88],
        [0.12, 0, 0.12],
        [0.12, 1, 0.12],
        [0.88, 1, 0.88],
      ],
      [
        [0.88, 0, 0.12],
        [0.12, 0, 0.88],
        [0.12, 1, 0.88],
        [0.88, 1, 0.12],
      ],
      [
        [0.12, 0, 0.88],
        [0.88, 0, 0.12],
        [0.88, 1, 0.12],
        [0.12, 1, 0.88],
      ],
    ] as const;
    for (const plane of planes) {
      const baseIndex = data.positions.length / 3;
      plane.forEach((vertex, index) => {
        data.positions.push(x + vertex[0], y + vertex[1], z + vertex[2]);
        data.uvs.push(...uvs[index]);
        data.colors.push(
          brightness * tint[0],
          brightness * tint[1],
          brightness * tint[2],
        );
        data.water.push(0);
      });
      for (const index of INDICES) data.indices.push(baseIndex + index);
    }
  }

  private addFace(
    data: GeometryData,
    id: BlockId,
    x: number,
    y: number,
    z: number,
    worldX: number,
    worldZ: number,
    face: Face,
  ): void {
    const baseIndex = data.positions.length / 3;
    const [u0, v0, u1, v1] = this.atlas.uv(textureForFace(id, face.textureFace));
    const faceUvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ] as const;
    const brightnesses: number[] = [];
    const skyLight = smoothSkyLight(
      this.world,
      worldX + face.normal[0],
      y + face.normal[1],
      worldZ + face.normal[2],
    );
    const tint = foliageTint(
      id,
      face.textureFace,
      this.world.getBiome?.(worldX, worldZ) ?? "Plains",
    );
    face.vertices.forEach((vertex, vertexIndex) => {
      const waterTopOffset =
        id === BlockId.Water && vertex[1] === 1 ? 0.125 : 0;
      data.positions.push(
        x + vertex[0],
        y + vertex[1] - waterTopOffset,
        z + vertex[2],
      );
      data.uvs.push(...faceUvs[vertexIndex]);
      data.water.push(id === BlockId.Water ? 1 : 0);
      const signU =
        face.tangentU[0] !== 0
          ? vertex[0] === 0
            ? -1
            : 1
          : face.tangentU[1] !== 0
            ? vertex[1] === 0
              ? -1
              : 1
            : vertex[2] === 0
              ? -1
              : 1;
      const signV =
        face.tangentV[0] !== 0
          ? vertex[0] === 0
            ? -1
            : 1
          : face.tangentV[1] !== 0
            ? vertex[1] === 0
              ? -1
              : 1
            : vertex[2] === 0
              ? -1
              : 1;
      const ao = ambientOcclusion(
        this.world,
        worldX,
        y,
        worldZ,
        face.normal,
        face.tangentU,
        face.tangentV,
        signU,
        signV,
      );
      const brightness = face.shade * ao * skyLight;
      brightnesses.push(brightness);
      data.colors.push(
        brightness * tint[0],
        brightness * tint[1],
        brightness * tint[2],
      );
    });
    const indices =
      brightnesses[0] + brightnesses[2] >
      brightnesses[1] + brightnesses[3]
        ? ([0, 1, 3, 1, 2, 3] as const)
        : INDICES;
    for (const index of indices) {
      data.indices.push(baseIndex + index);
    }
  }
}
