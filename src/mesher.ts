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

interface GeometryData {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

const geometryData = (): GeometryData => ({
  positions: [],
  normals: [],
  uvs: [],
  colors: [],
  indices: [],
});

const isTranslucentMesh = (id: BlockId): boolean =>
  id === BlockId.Water || id === BlockId.Glass;

const shouldRenderFace = (id: BlockId, neighbor: BlockId): boolean => {
  if (neighbor === BlockId.Air) return true;
  if (id === BlockId.Water) return neighbor !== BlockId.Water;
  if (id === BlockId.Glass) return neighbor !== BlockId.Glass;
  if (id === BlockId.OakLeaves) return neighbor !== BlockId.OakLeaves;
  return BLOCKS[neighbor].transparent;
};

const buildGeometry = (data: GeometryData): THREE.BufferGeometry | null => {
  if (data.positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(data.normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(data.uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(data.colors, 3));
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
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform vec3 daylight;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vec4 texel = texture2D(atlas, vUv);
        if (texel.a < 0.08) discard;
        gl_FragColor = vec4(texel.rgb * vColor * daylight, texel.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    vertexColors: true,
    transparent,
    depthWrite: !transparent,
    alphaTest: transparent ? 0 : 0.08,
    side: THREE.FrontSide,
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
    const transparent = geometryData();
    const originX = chunk.x * CHUNK_SIZE;
    const originZ = chunk.z * CHUNK_SIZE;
    for (let y = 0; y < WORLD_HEIGHT; y += 1) {
      for (let z = 0; z < CHUNK_SIZE; z += 1) {
        for (let x = 0; x < CHUNK_SIZE; x += 1) {
          const id = chunk.get(x, y, z);
          if (id === BlockId.Air) continue;
          const worldX = originX + x;
          const worldZ = originZ + z;
          for (const face of FACES) {
            const neighbor = this.world.getBlock(
              worldX + face.normal[0],
              y + face.normal[1],
              worldZ + face.normal[2],
            ) as BlockId;
            if (!shouldRenderFace(id, neighbor)) continue;
            const target = isTranslucentMesh(id) ? transparent : opaque;
            this.addFace(target, id, x, y, z, worldX, worldZ, face);
          }
        }
      }
    }

    const opaqueGeometry = buildGeometry(opaque);
    const transparentGeometry = buildGeometry(transparent);
    const opaqueMesh = opaqueGeometry
      ? new THREE.Mesh(opaqueGeometry, this.opaqueMaterial)
      : null;
    const transparentMesh = transparentGeometry
      ? new THREE.Mesh(transparentGeometry, this.transparentMaterial)
      : null;
    if (transparentMesh) {
      transparentMesh.renderOrder = 1;
    }
    chunk.replaceMeshes(opaqueMesh, transparentMesh);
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
    const skyLight = smoothSkyLight(
      this.world,
      worldX + face.normal[0],
      y + face.normal[1],
      worldZ + face.normal[2],
    );
    face.vertices.forEach((vertex, vertexIndex) => {
      data.positions.push(x + vertex[0], y + vertex[1], z + vertex[2]);
      data.normals.push(...face.normal);
      data.uvs.push(...faceUvs[vertexIndex]);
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
      data.colors.push(brightness, brightness, brightness);
    });
    for (const index of INDICES) {
      data.indices.push(baseIndex + index);
    }
  }
}
