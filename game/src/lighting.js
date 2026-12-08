// lighting.js — the light model behind the twist.
//   L(x,y,z) = max(sunlight, block light, lantern light)
//   L >= 4  -> SOLID   (you can stand on it, mine it, build on it)
//   L < 4   -> PHANTOM (translucent indigo, you pass straight through)
//
// Sunlight: per-column light from above, flood-filled sideways through air
// (and a little way into solid blocks, so cliff faces stay solid by day).
// Block light: BFS flood fill from Glow Torches (13) and lit Beacons (15).
// Lantern light: a 4.8-block sphere around the player, computed on the fly.
// Sun level is quantized into buckets; the game remeshes when the bucket
// changes so solidity flips in waves as day turns to night.

import { AIR, BEACON, H, TORCH, W, D, isTransparent } from './world.js';

export const SOLID_THRESHOLD = 4;
export const LANTERN_RADIUS = 4.8;
export const TORCH_LIGHT = 13;
export const BEACON_LIGHT = 15;

export class Lighting {
  constructor(world) {
    this.world = world;
    this.sun = new Uint8Array(W * H * D);
    this.block = new Uint8Array(W * H * D);
    this.sunLevel = 15; // current sun strength 0..15
    this.time = 0.15;
    this.computeSun(15);
    this.computeBlockLight();
  }

  idx(x, y, z) { return (y * D + z) * W + x; }

  // Sun strength 0..15 for a day fraction t in [0,1). Day runs t in [0,0.55),
  // night t in [0.55,1). Moonlight is a dim 2.
  static sunLevelFor(t) {
    if (t < 0.55) {
      const s = Math.sin(Math.PI * (t / 0.55));
      return Math.round(15 * Math.max(0, s));
    }
    return 2;
  }

  static isDay(t) { return t < 0.55; }

  // Recompute the sunlight array for a given sun strength.
  computeSun(level) {
    this.sunLevel = level;
    const { world } = this;
    this.sun.fill(0);
    const queue = [];
    // Column light from above.
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        let light = level;
        for (let y = H - 1; y >= 0; y--) {
          const i = this.idx(x, y, z);
          const b = world.data[i];
          if (b === AIR) {
            this.sun[i] = light;
            if (light > 1) queue.push(i);
          } else {
            this.sun[i] = light; // top face of the first solid block is lit
            light = 0;
            break; // nothing below this column sees the sun directly
          }
        }
      }
    }
    // Sideways flood through air (decay 1) and a short way into solid
    // blocks (decay 3) so sunlit cliff faces and cave mouths stay solid.
    this.flood(this.sun, queue, 1, 3);
  }

  // Recompute block light from every torch and lit beacon.
  computeBlockLight() {
    const { world } = this;
    this.block.fill(0);
    const queue = [];
    for (let i = 0; i < world.data.length; i++) {
      const b = world.data[i];
      if (b === TORCH) { this.block[i] = TORCH_LIGHT; queue.push(i); }
      else if (b === BEACON) {
        const y = Math.floor(i / (D * W)), rem = i % (D * W);
        const z = Math.floor(rem / W), x = rem % W;
        if (world.beaconAt(x, y, z)?.lit) { this.block[i] = BEACON_LIGHT; queue.push(i); }
      }
    }
    this.flood(this.block, queue, 1, 2);
  }

  // Generic BFS flood fill. airDecay applies stepping into air cells,
  // solidDecay stepping into solid cells. Seeds carry their light value.
  flood(arr, queue, airDecay, solidDecay) {
    const { world } = this;
    let head = 0;
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    while (head < queue.length) {
      const i = queue[head++];
      const v = arr[i];
      if (v <= 1) continue;
      const y = Math.floor(i / (D * W)), rem = i % (D * W);
      const z = Math.floor(rem / W), x = rem % W;
      for (const [dx, dy, dz] of dirs) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        if (nx < 0 || nx >= W || ny < 0 || ny >= H || nz < 0 || nz >= D) continue;
        const ni = this.idx(nx, ny, nz);
        const decay = isTransparent(world.data[ni]) ? airDecay : solidDecay;
        const nv = v - decay;
        if (nv > arr[ni]) { arr[ni] = nv; queue.push(ni); }
      }
    }
  }

  // Lantern light at a block: 9 at the player's feet, fading to 0 at 4.8.
  lanternAt(x, y, z, px, py, pz) {
    if (px === null) return 0;
    const dx = x + 0.5 - px, dy = y + 0.5 - py, dz = z + 0.5 - pz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > LANTERN_RADIUS) return 0;
    return Math.max(0, 9 - Math.floor(d));
  }

  // Total light at a block. Player position may be null (title diorama).
  lightAt(x, y, z, playerPos) {
    const i = this.idx(x, y, z);
    let l = this.sun[i] > this.block[i] ? this.sun[i] : this.block[i];
    if (playerPos) {
      const pl = this.lanternAt(x, y, z, playerPos.x, playerPos.y, playerPos.z);
      if (pl > l) l = pl;
    }
    return l;
  }

  // The twist: is this block solid right now?
  isSolidBlock(x, y, z, playerPos) {
    const b = this.world.get(x, y, z);
    if (b === AIR) return false;
    if (b === TORCH || b === BEACON) return true; // emissive blocks are always solid
    return this.lightAt(x, y, z, playerPos) >= SOLID_THRESHOLD;
  }
}
