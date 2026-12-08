// textures.js — procedural 16x16 pixel-art atlas drawn on a canvas.
// Zero external image assets: every block face is painted in code.
// Atlas layout: 16x16 tiles on a 256x256 canvas. Tile index = row*16 + col.
// Exported: makeAtlas() -> THREE.CanvasTexture, and TILE ids per block/face.

export const TILE = {
  GRASS_TOP: 0, GRASS_SIDE: 1, DIRT: 2, STONE: 3,
  WOOD_SIDE: 4, WOOD_TOP: 5, SUNSTONE: 6, CORE: 7,
  TORCH: 8, BEACON_SIDE: 9, BEACON_TOP: 10, BEDROCK: 11,
};

// Which tile a block shows on a given face ('top' | 'bottom' | 'side').
export function tileFor(block, face) {
  switch (block) {
    case 1: return face === 'top' ? TILE.GRASS_TOP : face === 'bottom' ? TILE.DIRT : TILE.GRASS_SIDE;
    case 2: return TILE.DIRT;
    case 3: return TILE.STONE;
    case 4: return face === 'top' || face === 'bottom' ? TILE.WOOD_TOP : TILE.WOOD_SIDE;
    case 5: return TILE.SUNSTONE;
    case 6: return TILE.CORE;
    case 7: return TILE.TORCH;
    case 8: return face === 'top' ? TILE.BEACON_TOP : TILE.BEACON_SIDE;
    default: return TILE.STONE;
  }
}

// UV rect [u0, v0, u1, v1] for a tile. CanvasTexture flipY is true by default.
export function tileUV(tile) {
  const col = tile % 16, row = Math.floor(tile / 16);
  const u0 = col / 16, u1 = (col + 1) / 16;
  const v1 = 1 - row / 16, v0 = 1 - (row + 1) / 16;
  return [u0, v0, u1, v1];
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// Deterministic speckles from a tiny LCG so the atlas is identical every run.
function speckle(ctx, ox, oy, rng, colors, n) {
  for (let i = 0; i < n; i++) {
    const x = Math.floor(rng() * 16), y = Math.floor(rng() * 16);
    px(ctx, ox + x, oy + y, 1, 1, colors[Math.floor(rng() * colors.length)]);
  }
}

export function makeAtlas(THREE) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  let s = 1234567;
  const rng = () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return ((s >>> 0) / 4294967296); };
  const T = (tile) => [(tile % 16) * 16, Math.floor(tile / 16) * 16];

  // Grass top: meadow green with light/dark blades.
  let [ox, oy] = T(TILE.GRASS_TOP);
  px(ctx, ox, oy, 16, 16, '#5fae3f');
  speckle(ctx, ox, oy, rng, ['#6fbf4a', '#4c9a33', '#7cc653', '#3f8a2a'], 70);
  // Grass side: dirt with a green fringe on top.
  [ox, oy] = T(TILE.GRASS_SIDE);
  px(ctx, ox, oy, 16, 16, '#8a5f3c');
  speckle(ctx, ox, oy, rng, ['#7a4f30', '#9c6f47', '#6b4426'], 50);
  px(ctx, ox, oy, 16, 4, '#5fae3f');
  speckle(ctx, ox, oy, rng, ['#6fbf4a', '#4c9a33'], 12);
  for (let x = 0; x < 16; x += 2) px(ctx, ox + x, oy + 4, 1, 2, '#5fae3f');
  // Dirt.
  [ox, oy] = T(TILE.DIRT);
  px(ctx, ox, oy, 16, 16, '#8a5f3c');
  speckle(ctx, ox, oy, rng, ['#7a4f30', '#9c6f47', '#6b4426', '#a87a52'], 60);
  // Stone: grey with cracks.
  [ox, oy] = T(TILE.STONE);
  px(ctx, ox, oy, 16, 16, '#8d8d94');
  speckle(ctx, ox, oy, rng, ['#7c7c83', '#9d9da4', '#6e6e75'], 55);
  px(ctx, ox + 3, oy + 4, 6, 1, '#6e6e75'); px(ctx, ox + 8, oy + 10, 5, 1, '#6e6e75');
  px(ctx, ox + 10, oy + 2, 1, 4, '#7c7c83');
  // Wood side: vertical bark stripes.
  [ox, oy] = T(TILE.WOOD_SIDE);
  px(ctx, ox, oy, 16, 16, '#6e4a26');
  for (let x = 0; x < 16; x++) {
    if (x % 4 === 0) px(ctx, ox + x, oy, 1, 16, '#54371b');
    if (x % 4 === 2) px(ctx, ox + x, oy, 1, 16, '#7d5a32');
  }
  speckle(ctx, ox, oy, rng, ['#54371b', '#7d5a32'], 20);
  // Wood top: rings.
  [ox, oy] = T(TILE.WOOD_TOP);
  px(ctx, ox, oy, 16, 16, '#a87c4a');
  ctx.strokeStyle = '#6e4a26'; ctx.lineWidth = 1;
  for (let r = 7; r > 0; r -= 2) { ctx.strokeRect(ox + 8 - r, oy + 8 - r, r * 2, r * 2); }
  px(ctx, ox + 7, oy + 7, 2, 2, '#54371b');
  // Sunstone ore: stone flecked with amber crystals.
  [ox, oy] = T(TILE.SUNSTONE);
  px(ctx, ox, oy, 16, 16, '#8d8d94');
  speckle(ctx, ox, oy, rng, ['#7c7c83', '#9d9da4'], 30);
  const amber = ['#ffb347', '#ff8c1a', '#ffd27a'];
  [[3, 3], [10, 5], [6, 10], [12, 12], [4, 13]].forEach(([x, y]) => {
    px(ctx, ox + x, oy + y, 2, 2, amber[Math.floor(rng() * 3)]);
    px(ctx, ox + x, oy + y, 1, 1, '#fff3c4');
  });
  // Radiant core: deep violet with a cyan heart that glows.
  [ox, oy] = T(TILE.CORE);
  px(ctx, ox, oy, 16, 16, '#2a1b4d');
  speckle(ctx, ox, oy, rng, ['#3b2568', '#1c1238'], 30);
  px(ctx, ox + 5, oy + 5, 6, 6, '#37e6ff');
  px(ctx, ox + 6, oy + 6, 4, 4, '#aef7ff');
  px(ctx, ox + 7, oy + 7, 2, 2, '#ffffff');
  // Torch: dark post with a bright flame cap.
  [ox, oy] = T(TILE.TORCH);
  px(ctx, ox, oy, 16, 16, '#3a2a1a');
  px(ctx, ox + 7, oy + 4, 2, 12, '#6e4a26');
  px(ctx, ox + 5, oy + 1, 6, 4, '#ffd27a');
  px(ctx, ox + 6, oy + 0, 4, 3, '#fff3c4');
  // Beacon side: pale runestone with a cyan rune column.
  [ox, oy] = T(TILE.BEACON_SIDE);
  px(ctx, ox, oy, 16, 16, '#c9c2b4');
  speckle(ctx, ox, oy, rng, ['#b5ad9d', '#ddd6c6'], 30);
  px(ctx, ox + 7, oy + 2, 2, 12, '#37e6ff');
  px(ctx, ox + 5, oy + 5, 6, 2, '#37e6ff');
  px(ctx, ox + 5, oy + 9, 6, 2, '#37e6ff');
  // Beacon top: concentric rings, cyan centre.
  [ox, oy] = T(TILE.BEACON_TOP);
  px(ctx, ox, oy, 16, 16, '#c9c2b4');
  ctx.strokeStyle = '#37e6ff'; ctx.lineWidth = 1;
  ctx.strokeRect(ox + 2, oy + 2, 12, 12); ctx.strokeRect(ox + 5, oy + 5, 6, 6);
  px(ctx, ox + 7, oy + 7, 2, 2, '#aef7ff');
  // Bedrock-ish dark stone (unused spare tile).
  [ox, oy] = T(TILE.BEDROCK);
  px(ctx, ox, oy, 16, 16, '#3c3c40');
  speckle(ctx, ox, oy, rng, ['#2e2e32', '#4a4a50'], 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}
