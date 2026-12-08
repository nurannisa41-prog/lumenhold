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

// Build both meshes for chunk (cx, cz). Returns { solid, phantom,
// phantomEdges } as THREE.BufferGeometry (or null when a pass is empty).
// phantomEdges: bright cyan outline quads (0.08 wide) along every drawn
// phantom face's perimeter, so individual ghost cubes stay countable at
// a glance — neighbouring blocks' front faces each carry their own
// outline, which is exactly the visible grid (fix5: the translucent
// volume alone dissolved into mist). Bottom faces skipped (ceilings).
const EDGE_ORDER = [0, 1, 3, 2]; // perimeter order for indices 0,1,2/2,1,3
const EDGE_W = 0.08;
const EDGE_COL = [0.5, 1.0, 1.05];

function emitFaceEdges(E, x, y, z, face) {
  const fc = [x + 0.5, y + 0.5, z + 0.5];
  const pts = face.corners.map((c) => [x + c[0], y + c[1], z + c[2]]);
  for (let e = 0; e < 4; e++) {
    const A = pts[EDGE_ORDER[e]];
    const B = pts[EDGE_ORDER[(e + 1) % 4]];
    const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    const inw = [fc[0] - mid[0], fc[1] - mid[1], fc[2] - mid[2]];
    const il = Math.hypot(inw[0], inw[1], inw[2]) || 1;
    const iw = [inw[0] / il * EDGE_W, inw[1] / il * EDGE_W, inw[2] / il * EDGE_W];
    const eb = E.pos.length / 3;
    E.pos.push(A[0], A[1], A[2], B[0], B[1], B[2],
      B[0] + iw[0], B[1] + iw[1], B[2] + iw[2],
      A[0] + iw[0], A[1] + iw[1], A[2] + iw[2]);
    for (let v = 0; v < 4; v++) E.col.push(EDGE_COL[0], EDGE_COL[1], EDGE_COL[2]);
    E.idx.push(eb, eb + 1, eb + 2, eb + 2, eb + 1, eb + 3);
  }
}

export function buildChunkMeshes(THREE, world, solid, cx, cz) {
  const S = { pos: [], norm: [], uv: [], col: [], idx: [] };
  const P = { pos: [], norm: [], uv: [], col: [], idx: [] };
  const E = { pos: [], col: [], idx: [] };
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
          if (!isSolid && face.kind !== 'bottom') emitFaceEdges(E, x, y, z, face);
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
  function toEdgeGeometry(A) {
    if (A.idx.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(A.col, 3));
    g.setIndex(A.idx);
    return g;
  }
  return { solid: toGeometry(S), phantom: toGeometry(P), phantomEdges: toEdgeGeometry(E) };
}
