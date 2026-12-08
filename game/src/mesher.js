// mesher.js — turns the voxel world into chunk meshes.
// Two passes per chunk: SOLID (opaque, Lambert-lit, ambient occlusion) and
// PHANTOM (translucent indigo/cyan, unlit, depthWrite off) — the visible
// form of the twist. A face is drawn when its neighbour is air, or when a
// solid face meets a phantom neighbour (and vice versa); faces between two
// blocks of the same state are culled.
//
// Face table: corner order and indices follow the standard voxel-meshing
// layout (outward winding, indices 0,1,2 / 2,1,3).

import { AIR, BEACON, H, TORCH, W, D } from './world.js';
import { tileFor, tileUV } from './textures.js';

export const CHUNK = 16;
export const CHUNKS_X = W / CHUNK; // 5
export const CHUNKS_Z = D / CHUNK; // 5

const FACES = [
  { dir: [-1, 0, 0], kind: 'side', corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]], shade: 0.8 },
  { dir: [1, 0, 0], kind: 'side', corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]], shade: 0.8 },
  { dir: [0, -1, 0], kind: 'bottom', corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]], shade: 0.5 },
  { dir: [0, 1, 0], kind: 'top', corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]], shade: 1.0 },
  { dir: [0, 0, -1], kind: 'side', corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]], shade: 0.65 },
  { dir: [0, 0, 1], kind: 'side', corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], shade: 0.65 },
];

// UV orientation per corner index (matches the corner table above).
const CORNER_UV = [[0, 1], [0, 0], [1, 1], [1, 0]];
const AO_SHADE = [0.5, 0.68, 0.84, 1.0];

// Phantom tint per block type (RGB multipliers over the atlas texture).
const PHANTOM_TINT = {
  1: [0.42, 0.62, 1.0], // grass
  2: [0.55, 0.48, 1.0], // dirt
  3: [0.52, 0.58, 1.0], // stone
  4: [0.6, 0.52, 1.0], // wood
  5: [1.0, 0.72, 0.4], // sunstone
  6: [0.35, 0.95, 1.0], // radiant core — cyan, easy to spot through phantom
};

// Recompute the whole-world solidity map for a player position.
// solid[i] = 1 when block i is solid right now (light >= 4, or emissive).
export function buildSolidity(world, lighting, playerPos) {
  const solid = new Uint8Array(W * H * D);
  const { data } = world;
  for (let i = 0; i < data.length; i++) {
    const b = data[i];
    if (b === AIR) continue;
    if (b === TORCH || b === BEACON) { solid[i] = 1; continue; }
    const y = Math.floor(i / (D * W)), rem = i % (D * W);
    const z = Math.floor(rem / W), x = rem % W;
    if (lighting.lightAt(x, y, z, playerPos) >= 4) solid[i] = 1;
  }
  return solid;
}

function solidAt(world, solid, x, y, z) {
  if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return false;
  return solid[(y * D + z) * W + x] === 1;
}

// Ambient occlusion for one vertex of a face: counts solid neighbours in
// the plane just outside the face.
function vertexAO(world, solid, x, y, z, face, corner) {
  const [dx, dy, dz] = face.dir;
  // The two axes of the face plane.
  const axes = [];
  if (dx === 0) axes.push(0);
  if (dy === 0) axes.push(1);
  if (dz === 0) axes.push(2);
  const [a1, a2] = axes;
  const p = [x, y, z];
  const n = [x + dx, y + dy, z + dz];
  const o1 = corner[a1] === 1 ? 1 : -1;
  const o2 = corner[a2] === 1 ? 1 : -1;
  const s1 = [...n]; s1[a1] += o1;
  const s2 = [...n]; s2[a2] += o2;
  const cc = [...n]; cc[a1] += o1; cc[a2] += o2;
  const b1 = solidAt(world, solid, s1[0], s1[1], s1[2]) ? 1 : 0;
  const b2 = solidAt(world, solid, s2[0], s2[1], s2[2]) ? 1 : 0;
  const bc = solidAt(world, solid, cc[0], cc[1], cc[2]) ? 1 : 0;
  if (b1 && b2) return 0;
  return 3 - (b1 + b2 + bc);
}

// Build both meshes for chunk (cx, cz). Returns { solid, phantom } as
// THREE.BufferGeometry (or null when a pass is empty).
export function buildChunkMeshes(THREE, world, solid, cx, cz) {
  const S = { pos: [], norm: [], uv: [], col: [], idx: [] };
  const P = { pos: [], norm: [], uv: [], col: [], idx: [] };
  const x0 = cx * CHUNK, z0 = cz * CHUNK;

  for (let y = 0; y < H; y++) {
    for (let z = z0; z < z0 + CHUNK; z++) {
      for (let x = x0; x < x0 + CHUNK; x++) {
        const i = (y * D + z) * W + x;
        const b = world.data[i];
        if (b === AIR) continue;
        const isSolid = solid[i] === 1;
        const out = isSolid ? S : P;
        for (const face of FACES) {
          const nx = x + face.dir[0], ny = y + face.dir[1], nz = z + face.dir[2];
          const ni = (ny >= 0 && ny < H && nx >= 0 && nx < W && nz >= 0 && nz < D)
            ? (ny * D + nz) * W + nx : -1;
          const nb = ni === -1 ? AIR : world.data[ni];
          const nSolid = ni === -1 ? false : solid[ni] === 1;
          // Cull faces between two blocks of the same state.
          if (nb !== AIR && nSolid === isSolid) continue;
          const faceKind = face.kind;
          const tile = tileFor(b, faceKind);
          const [u0, v0, u1, v1] = tileUV(tile);
          const ndx = out.idx.length === 0 ? 0 : out.pos.length / 3;
          const base = out.pos.length / 3;
          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            out.pos.push(x + corner[0], y + corner[1], z + corner[2]);
            out.norm.push(face.dir[0], face.dir[1], face.dir[2]);
            const [cu, cv] = CORNER_UV[c];
            out.uv.push(u0 + (u1 - u0) * cu, v0 + (v1 - v0) * cv);
            if (isSolid) {
              if (b === TORCH || b === BEACON || b === 6) {
                // Emissive blocks glow in the dark: bright flat vertex colour.
                const s = 1.35 * face.shade + 0.35;
                out.col.push(s, s, s);
              } else {
                const ao = vertexAO(world, solid, x, y, z, face, corner);
                const s = AO_SHADE[ao] * face.shade;
                out.col.push(s, s, s);
              }
            } else {
              const tint = PHANTOM_TINT[b] || [0.5, 0.55, 1.0];
              const s = face.shade * 0.9 + 0.1;
              out.col.push(tint[0] * s, tint[1] * s, tint[2] * s);
            }
          }
          out.idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
          void ndx;
        }
      }
    }
  }

  function toGeometry(A) {
    if (A.idx.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(A.norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(A.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(A.col, 3));
    g.setIndex(A.idx);
    return g;
  }
  return { solid: toGeometry(S), phantom: toGeometry(P) };
}
