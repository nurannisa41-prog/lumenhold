// physics.js — AABB player movement with voxel collision.
// Only SOLID blocks collide: phantom blocks are walked and fallen through,
// which is the whole twist. Player: 0.6 wide, 1.8 tall, eye at 1.62.

import { AIR } from './world.js';

export const PLAYER_HALF = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;
export const GRAVITY = 24;
export const JUMP_VEL = 8.8;
export const WALK_SPEED = 4.6;
export const SNEAK_SPEED = 2.2;

export class Player {
  constructor(spawn) {
    this.reset(spawn);
  }
  reset(spawn) {
    this.x = spawn.x; this.y = spawn.y; this.z = spawn.z;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.yaw = spawn.yaw; this.pitch = 0;
    this.onGround = false;
    this.flying = false;
  }
  get pos() { return { x: this.x, y: this.y, z: this.z }; }
  // Block coordinates of the player's feet.
  get blockPos() {
    return {
      x: Math.floor(this.x), y: Math.floor(this.y), z: Math.floor(this.z),
    };
  }
}

// Does an AABB at (x,y,z) intersect any solid block? isSolid(x,y,z)->bool.
function collides(isSolid, x, y, z) {
  const x0 = Math.floor(x - PLAYER_HALF), x1 = Math.floor(x + PLAYER_HALF);
  const y0 = Math.floor(y), y1 = Math.floor(y + PLAYER_HEIGHT - 0.001);
  const z0 = Math.floor(z - PLAYER_HALF), z1 = Math.floor(z + PLAYER_HALF);
  for (let by = y0; by <= y1; by++) {
    for (let bz = z0; bz <= z1; bz++) {
      for (let bx = x0; bx <= x1; bx++) {
        if (isSolid(bx, by, bz)) return true;
      }
    }
  }
  return false;
}

// Move one axis at a time so the player slides along walls.
function moveAxis(isSolid, p, axis, delta) {
  if (delta === 0) return;
  const nx = axis === 'x' ? p.x + delta : p.x;
  const ny = axis === 'y' ? p.y + delta : p.y;
  const nz = axis === 'z' ? p.z + delta : p.z;
  if (!collides(isSolid, nx, ny, nz)) {
    p.x = nx; p.y = ny; p.z = nz;
    return;
  }
  // Binary-search the largest safe step (up to 1/16 block precision).
  let lo = 0, hi = delta;
  for (let i = 0; i < 5; i++) {
    const mid = (lo + hi) / 2;
    const tx = axis === 'x' ? p.x + mid : p.x;
    const ty = axis === 'y' ? p.y + mid : p.y;
    const tz = axis === 'z' ? p.z + mid : p.z;
    if (!collides(isSolid, tx, ty, tz)) lo = mid; else hi = mid;
  }
  if (axis === 'x') p.x += lo;
  if (axis === 'y') p.y += lo;
  if (axis === 'z') p.z += lo;
  if (axis === 'y') {
    if (delta < 0) p.onGround = true;
    p.vy = 0;
  }
}

// Step the player one frame. move = {f: -1..1 forward, s: -1..1 strafe},
// jump = bool, dt seconds. Returns nothing; mutates p.
export function stepPlayer(isSolid, p, move, jump, sneak, dt) {
  const speed = (sneak ? SNEAK_SPEED : WALK_SPEED);
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  // Forward is -Z rotated by yaw; right is +X rotated by yaw.
  const fx = -sin, fz = -cos;
  const rx = cos, rz = -sin;
  const mx = (fx * move.f + rx * move.s) * speed;
  const mz = (fz * move.f + rz * move.s) * speed;
  p.vx = mx; p.vz = mz;
  p.vy -= GRAVITY * dt;
  if (p.vy < -32) p.vy = -32;
  if (jump && p.onGround) {
    p.vy = JUMP_VEL;
    p.onGround = false;
  }
  p.onGround = false;
  moveAxis(isSolid, p, 'x', p.vx * dt);
  moveAxis(isSolid, p, 'z', p.vz * dt);
  moveAxis(isSolid, p, 'y', p.vy * dt);
}

// If a block solidified overlapping the player (light flipped under them),
// push the player straight up to the first free space — the anti-softlock
// "phase-out". Returns true if the player had to be moved.
export function phaseOut(isSolid, p) {
  if (!collides(isSolid, p.x, p.y, p.z)) return false;
  for (let dy = 1; dy <= 4; dy++) {
    if (!collides(isSolid, p.x, p.y + dy, p.z)) {
      p.y += dy; p.vy = 0;
      return true;
    }
  }
  return false;
}
