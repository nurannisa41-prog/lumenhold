// inventory.js — the 5-slot hotbar and the counts behind it.
// Start: 16 Dirt, 12 Stone, 8 Wood, 6 Torches, 0 Sunstone.
// Cores are a quest item (not placeable); Sunstone is both a block and the
// crafting ingredient for torches.

import { DIRT, STONE, WOOD, SUNSTONE, TORCH } from './world.js';

// Slot -> block id. Slot order is the hotbar order.
export const SLOTS = [DIRT, STONE, WOOD, TORCH, SUNSTONE];

export class Inventory {
  constructor() {
    this.counts = new Map([
      [DIRT, 16], [STONE, 12], [WOOD, 8], [TORCH, 6], [SUNSTONE, 0],
    ]);
    this.cores = 0;
    this.minedTypes = new Set(); // for the +10 "first of its kind" bonus
  }
  count(block) { return this.counts.get(block) || 0; }
  add(block, n = 1) {
    this.counts.set(block, this.count(block) + n);
  }
  take(block, n = 1) {
    if (this.count(block) < n) return false;
    this.counts.set(block, this.count(block) - n);
    return true;
  }
  // Craft a Glow Torch: 1 Wood + 1 Sunstone -> 1 Torch.
  craftTorch() {
    if (this.count(WOOD) >= 1 && this.count(SUNSTONE) >= 1) {
      this.take(WOOD, 1); this.take(SUNSTONE, 1); this.add(TORCH, 1);
      return true;
    }
    return false;
  }
}
