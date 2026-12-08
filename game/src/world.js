// world.js — the voxel world: 80x32x80 blocks in flat Uint8Arrays.
// Deterministic terrain from a seed: rolling hills, carved canyons, cliffs,
// underground caverns, Sunstone veins, 12 buried Radiant Cores, fallen logs,
// and 5 Ancient Beacons on stone platforms.
//
// Block ids: 0 AIR, 1 GRASS, 2 DIRT, 3 STONE, 4 WOOD, 5 SUNSTONE_ORE,
// 6 RADIANT_CORE, 7 TORCH, 8 BEACON.

import { fbm2, hash2, hash3, mulberry32, valueNoise3 } from './random.js';

export const W = 80, H = 32, D = 80;
export const AIR = 0, GRASS = 1, DIRT = 2, STONE = 3, WOOD = 4;
export const SUNSTONE = 5, CORE = 6, TORCH = 7, BEACON = 8;

export const BLOCK_NAME = {
  0: 'Air', 1: 'Grass', 2: 'Dirt', 3: 'Stone', 4: 'Wood',
  5: 'Sunstone Ore', 6: 'Radiant Core', 7: 'Glow Torch', 8: 'Ancient Beacon',
};

// A block lets light pass (for the flood fill) if it is air or a torch.
export function isTransparent(b) { return b === AIR || b === TORCH; }

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.data = new Uint8Array(W * H * D);
    this.beacons = []; // {x,y,z,lit}
    this.corePositions = [];
    this.generate();
  }

  idx(x, y, z) { return (y * D + z) * W + x; }
  inBounds(x, y, z) { return x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D; }
  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.data[this.idx(x, y, z)];
  }
  set(x, y, z, b) {
    if (!this.inBounds(x, y, z)) return false;
    this.data[this.idx(x, y, z)] = b;
    return true;
  }

  heightAt(x, z) {
    const s = this.seed;
    const n = fbm2(s, x * 0.045, z * 0.045);
    const ridge = Math.abs(fbm2(s + 77, x * 0.03, z * 0.03) - 0.5) * 2;
    let h = 12 + Math.round((n - 0.5) * 9 + ridge * 3);
    // Canyons: a winding band carved 7 blocks down.
    const canyon = fbm2(s + 913, x * 0.02, z * 0.02);
    if (canyon > 0.60) h -= 7;
    // Cliffs: a second band pushed up.
    const cliff = fbm2(s + 411, x * 0.025 + 40, z * 0.025 + 40);
    if (cliff > 0.66) h += 4;
    return Math.max(4, Math.min(21, h));
  }

  generate() {
    const s = this.seed;
    // Terrain fill.
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const h = this.heightAt(x, z);
        for (let y = 0; y <= h; y++) {
          let b = STONE;
          if (y === h) b = GRASS;
          else if (y > h - 4) b = DIRT;
          this.data[this.idx(x, y, z)] = b;
        }
      }
    }
    // Caverns: 3D noise pockets below the surface.
    for (let z = 1; z < D - 1; z++) {
      for (let x = 1; x < W - 1; x++) {
        const h = this.heightAt(x, z);
        for (let y = 3; y < h - 3; y++) {
          if (valueNoise3(s + 55, x * 0.09, y * 0.13, z * 0.09) > 0.66) {
            this.data[this.idx(x, y, z)] = AIR;
          }
        }
      }
    }
    // Sunstone veins in deep stone.
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        for (let y = 2; y <= 10; y++) {
          if (this.get(x, y, z) === STONE && hash3(s + 31, x, y, z) < 0.022) {
            this.data[this.idx(x, y, z)] = SUNSTONE;
          }
        }
      }
    }
    // 12 Radiant Cores buried in deep stone / cavern walls.
    const rng = mulberry32(s ^ 0xC0E);
    let placed = 0, guard = 0;
    while (placed < 12 && guard++ < 4000) {
      const x = 4 + Math.floor(rng() * (W - 8));
      const z = 4 + Math.floor(rng() * (D - 8));
      const y = 3 + Math.floor(rng() * 7);
      if (this.get(x, y, z) === STONE) {
        this.data[this.idx(x, y, z)] = CORE;
        this.corePositions.push([x, y, z]);
        placed++;
      }
    }
    // Fallen logs: mineable wood lying on the surface.
    let logs = 0; guard = 0;
    while (logs < 10 && guard++ < 2000) {
      const x = 3 + Math.floor(rng() * (W - 6));
      const z = 3 + Math.floor(rng() * (D - 6));
      const h = this.heightAt(x, z);
      if (this.get(x, h + 1, z) === AIR && hash2(s + 7, x, z) < 0.5) {
        this.data[this.idx(x, h + 1, z)] = WOOD;
        logs++;
      }
    }
    // 5 Ancient Beacons on stone platforms, spread across the map.
    const spots = [[12, 12], [67, 12], [12, 67], [67, 67], [40, 40]];
    for (const [bx, bz] of spots) {
      const h = this.heightAt(bx, bz);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          this.set(bx + dx, h, bz + dz, STONE);
        }
      }
      this.set(bx, h + 1, bz, BEACON);
      this.beacons.push({ x: bx, y: h + 1, z: bz, lit: false });
    }
    // Spawn: centre of the map, clear of the middle beacon.
    const sx = 40, sz = 45;
    this.spawn = { x: sx + 0.5, y: this.heightAt(sx, sz) + 2.01, z: sz + 0.5, yaw: Math.PI * 0.75 };
  }

  beaconAt(x, y, z) {
    return this.beacons.find((b) => b.x === x && b.y === y && b.z === z) || null;
  }
  litBeaconCount() { return this.beacons.filter((b) => b.lit).length; }

  // Nearest lit beacon within radius r of (x,y,z), or null.
  nearestLitBeacon(x, y, z, r) {
    let best = null, bd = r * r;
    for (const b of this.beacons) {
      if (!b.lit) continue;
      const d = (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
}
