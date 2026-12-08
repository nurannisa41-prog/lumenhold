// main.js — LUMENHOLD: the game controller.
// Wires world + lighting + mesher + physics + input + HUD + audio into one
// loop. Owns the twist's runtime: solidity recomputation, remesh scheduling,
// Lantern Fuel, day/night, scoring, win/lose, and screenshot staging.
//
// LUMENHOLD — "Light is solid. Shadow is air."
// Only illuminated blocks (light >= 4) are solid. Everything in shadow is
// Phantom Matter: translucent, and you fall straight through it.

import { World, W, H, D, AIR, GRASS, DIRT, STONE, WOOD, SUNSTONE, CORE, TORCH, BEACON, BLOCK_NAME } from './world.js';
import { Lighting, SOLID_THRESHOLD, LANTERN_RADIUS } from './lighting.js';
import { buildSolidity, buildChunkMeshes, CHUNK, CHUNKS_X, CHUNKS_Z } from './mesher.js';
import { makeAtlas } from './textures.js';
import { Player, stepPlayer, phaseOut, EYE_HEIGHT, PLAYER_HALF } from './physics.js';
import { raycastVoxel, lookDir } from './raycast.js';
import { Input } from './input.js';
import { Inventory, SLOTS } from './inventory.js';
import { AudioSys } from './audio.js';
import { Particles } from './particles.js';
import { HUD } from './hud.js';
import { Screens } from './screens.js';
import { parseParams, stageShot } from './shots.js';

const DAY_LENGTH = 180; // seconds per full day/night cycle
const REACH = 6;

const BLOCK_COLOR_HEX = {
  1: 0x5fae3f, 2: 0x8a5f3c, 3: 0x8d8d94, 4: 0x6e4a26,
  5: 0xffb347, 6: 0x37e6ff, 7: 0xffd27a, 8: 0xc9c2b4,
};

export class Game {
  constructor() {
    const params = parseParams();
    this.params = params;
    this.seed = params.seed;
    this.world = new World(this.seed);
    this.lighting = new Lighting(this.world);
    this.time = params.time !== null ? params.time : 0.15;
    this.lighting.time = this.time;
    this.sunBucket = Lighting.sunLevelFor(this.time);
    this.lighting.computeSun(this.sunBucket);

    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87b5e0);
    this.scene.fog = new THREE.Fog(0x87b5e0, 34, 95);
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 220);

    this.sunLight = new THREE.DirectionalLight(0xfff2cc, 1.0);
    this.sunLight.position.set(40, 80, 20);
    this.scene.add(this.sunLight);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.45);
    this.scene.add(this.ambient);
    this.stars = this.makeStars();
    this.stars.visible = false;
    this.scene.add(this.stars);

    this.atlas = makeAtlas(THREE);
    this.solidMat = new THREE.MeshLambertMaterial({ map: this.atlas, vertexColors: true });
    this.phantomMat = new THREE.MeshBasicMaterial({
      map: this.atlas, vertexColors: true, transparent: true, opacity: 0.24, depthWrite: false,
    });
    // Phantom wireframe edges (fix5): crisp cyan outlines so ghost cubes
    // stay countable instead of dissolving into one misty volume.
    this.edgeMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    // Emissive point lights (fix5): torches and lit beacons throw a real
    // visible light pool, so "light makes it solid" reads causally — the
    // warm-lit half of a structure is the solid half. Pool of 10 assigned
    // to the nearest emissive blocks.
    this.emissiveLights = [];
    for (let i = 0; i < 6; i++) {
      const pl = new THREE.PointLight(0xffa640, 0, 13, 1.6);
      this.scene.add(pl);
      this.emissiveLights.push(pl);
    }
    this.chunkGroup = new THREE.Group();
    this.scene.add(this.chunkGroup);
    this.chunkMeshes = new Map(); // "cx,cz" -> {solid, phantom}
    this.dirtyChunks = new Set();

    this.player = new Player(this.world.spawn);
    this.input = new Input(this.canvas);
    this.input.onFirstGesture = () => this.audio.ensure();
    this.inv = new Inventory();
    this.audio = new AudioSys();
    this.particles = new Particles(THREE, this.scene);
    this.hud = new HUD(document);
    this.screens = new Screens(document);

    this.state = 'title';
    this.score = 0;
    this.fuel = 100;
    this.lanternOn = true;
    this.sightOn = false;
    this.nightsSurvived = 0;
    this.wasNight = false;
    this.playSeconds = 0;
    this.minedUnique = new Set();
    this.fps = 0;
    this._fpsAcc = 0; this._fpsN = 0;
    this.framesRendered = 0;
    this.shotReady = false;
    this.lastPlayerBlock = null;
    this.hudTimer = 0;

    // Solidity map for the current light + lantern state.
    this.solid = buildSolidity(this.world, this.lighting, this.player.pos);
    this.remeshAll();

    this.bindUI();
    this.screens.showTitle();
    this.hudVisible(false);
    if (params.shot) stageShot(this, params.shot);
    this.updateEmissiveLights();

    window.__game = this;
    window.__shotReady = false;

    window.addEventListener('resize', () => this.onResize());
    this.lastT = performance.now();
    const loop = (t) => { this.frame(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ---------- setup helpers ----------

  makeStars() {
    const n = 320;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI * 0.5 + 0.08;
      const r = 150;
      pos[i * 3] = 40 + Math.cos(a) * Math.cos(e) * r;
      pos[i * 3 + 1] = Math.sin(e) * r;
      pos[i * 3 + 2] = 40 + Math.sin(a) * Math.cos(e) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.9 });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    return pts;
  }

  bindUI() {
    document.getElementById('play-btn').addEventListener('click', () => this.startPlaying());
    document.getElementById('resume-btn').addEventListener('click', () => this.resume());
    document.getElementById('restart-btn').addEventListener('click', () => this.restart());
    document.getElementById('over-restart-btn').addEventListener('click', () => this.restart());
    document.getElementById('win-restart-btn').addEventListener('click', () => this.restart());
    document.getElementById('mute-btn').addEventListener('click', () => {
      this.audio.ensure();
      const m = this.audio.toggleMute();
      document.getElementById('mute-btn').textContent = m ? '🔇' : '🔊';
    });
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing') this.input.requestLock();
    });
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  hudVisible(v) {
    document.getElementById('hud').style.display = v ? 'block' : 'none';
  }

  // ---------- state transitions ----------

  startPlaying() {
    this.audio.ensure();
    this.state = 'playing';
    this.screens.hideAll();
    this.hudVisible(true);
    this.input.requestLock();
  }

  resume() {
    this.state = 'playing';
    this.screens.hideAll();
    this.input.requestLock();
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.screens.showPause();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  die(reason) {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.audio.hurt();
    if (document.pointerLockElement) document.exitPointerLock();
    this.screens.showGameOver(reason, this.score);
    this.hudVisible(false);
  }

  win() {
    if (this.state !== 'playing') return;
    this.state = 'win';
    this.audio.win();
    if (document.pointerLockElement) document.exitPointerLock();
    const mins = Math.floor(this.playSeconds / 60);
    const secs = Math.floor(this.playSeconds % 60);
    this.screens.showVictory(this.score,
      `All 5 Ancient Beacons burn again. The hold is lit. Time ${mins}:${String(secs).padStart(2, '0')} · Nights survived ${this.nightsSurvived}`);
    this.hudVisible(false);
  }

  restart() {
    this.world = new World(this.seed);
    this.lighting = new Lighting(this.world);
    this.time = 0.15;
    this.sunBucket = Lighting.sunLevelFor(this.time);
    this.lighting.computeSun(this.sunBucket);
    this.player.reset(this.world.spawn);
    this.inv = new Inventory();
    this.score = 0; this.fuel = 100; this.lanternOn = true; this.sightOn = false;
    this.nightsSurvived = 0; this.wasNight = false; this.playSeconds = 0;
    this.minedUnique.clear();
    this.solid = buildSolidity(this.world, this.lighting, this.player.pos);
    this.remeshAll();
    this.state = 'playing';
    this.screens.hideAll();
    this.hudVisible(true);
    this.input.requestLock();
    this.hud.toast('A new dawn. Light the beacons.');
  }

  // ---------- time, light, remeshing ----------

  setTime(t) {
    this.time = t;
    const bucket = Lighting.sunLevelFor(t);
    if (bucket !== this.sunBucket) {
      this.sunBucket = bucket;
      this.lighting.computeSun(bucket);
      this.refreshSolidity();
      this.remeshAll();
    }
    this.updateSky();
  }

  // Recompute solidity for the current light + lantern state, then make sure
  // the player is not stuck inside a block that just solidified.
  refreshSolidity() {
    const pp = this.lanternOn ? this.player.pos : null;
    this.solid = buildSolidity(this.world, this.lighting, pp);
    const isSolid = (x, y, z) => this.isSolidAt(x, y, z);
    if (phaseOut(isSolid, this.player)) {
      this.hud.toast('The dark solidified under you — phased out!');
    }
  }

  isSolidAt(x, y, z) {
    if (x < 0 || x >= W || y < 0 || y >= H || z < 0 || z >= D) return false;
    return this.solid[(y * D + z) * W + x] === 1;
  }

  chunkKey(cx, cz) { return cx + ',' + cz; }

  markDirtyAround(x, z, radiusChunks) {
    const ccx = Math.floor(x / CHUNK), ccz = Math.floor(z / CHUNK);
    for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
      for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
        const cx = ccx + dx, cz = ccz + dz;
        if (cx >= 0 && cx < CHUNKS_X && cz >= 0 && cz < CHUNKS_Z) {
          this.dirtyChunks.add(this.chunkKey(cx, cz));
        }
      }
    }
  }

  remeshAll() {
    for (let cx = 0; cx < CHUNKS_X; cx++) {
      for (let cz = 0; cz < CHUNKS_Z; cz++) this.dirtyChunks.add(this.chunkKey(cx, cz));
    }
  }

  rebuildDirty(maxChunks = 3) {
    let done = 0;
    for (const key of this.dirtyChunks) {
      if (done >= maxChunks) break;
      this.dirtyChunks.delete(key);
      const [cx, cz] = key.split(',').map(Number);
      this.rebuildChunk(cx, cz);
      done++;
    }
  }

  rebuildChunk(cx, cz) {
    const key = this.chunkKey(cx, cz);
    const old = this.chunkMeshes.get(key);
    if (old) {
      if (old.solid) { this.chunkGroup.remove(old.solid); old.solid.geometry.dispose(); }
      if (old.phantom) { this.chunkGroup.remove(old.phantom); old.phantom.geometry.dispose(); }
      if (old.edges) { this.chunkGroup.remove(old.edges); old.edges.geometry.dispose(); }
    }
    const { solid, phantom, phantomEdges } = buildChunkMeshes(THREE, this.world, this.solid, cx, cz);
    const entry = { solid: null, phantom: null, edges: null };
    if (solid) {
      entry.solid = new THREE.Mesh(solid, this.solidMat);
      entry.solid.matrixAutoUpdate = false;
      this.chunkGroup.add(entry.solid);
    }
    if (phantom) {
      entry.phantom = new THREE.Mesh(phantom, this.phantomMat);
      entry.phantom.matrixAutoUpdate = false;
      entry.phantom.renderOrder = 2;
      this.chunkGroup.add(entry.phantom);
    }
    if (phantomEdges) {
      entry.edges = new THREE.Mesh(phantomEdges, this.edgeMat);
      entry.edges.matrixAutoUpdate = false;
      entry.edges.renderOrder = 3;
      this.chunkGroup.add(entry.edges);
    }
    this.chunkMeshes.set(key, entry);
  }

  // Assign the point-light pool to the nearest torches / lit beacons.
  updateEmissiveLights() {
    const spots = [];
    const { data } = this.world;
    for (let i = 0; i < data.length; i++) {
      const b = data[i];
      if (b !== TORCH && b !== BEACON) continue;
      const y = Math.floor(i / (D * W)), rem = i % (D * W);
      const z = Math.floor(rem / W), x = rem % W;
      if (b === BEACON && !this.world.beaconAt(x, y, z)?.lit) continue;
      spots.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5, beacon: b === BEACON });
    }
    const p = this.player.pos;
    spots.sort((a, b2) => ((a.x - p.x) ** 2 + (a.z - p.z) ** 2) - ((b2.x - p.x) ** 2 + (b2.z - p.z) ** 2));
    this.emissiveLights.forEach((pl, i) => {
      const s = spots[i];
      if (!s) { pl.intensity = 0; return; }
      pl.position.set(s.x, s.y, s.z);
      if (s.beacon) { pl.color.setHex(0x37e6ff); pl.intensity = 35; pl.distance = 26; pl.decay = 1.6; }
      else { pl.color.setHex(0xffa640); pl.intensity = 12; pl.distance = 16; pl.decay = 1.8; }
    });
  }

  // ---------- block edits ----------

  // Direct placement used by screenshot staging (no inventory, no score).
  placeBlockQuiet(x, y, z, block) {
    if (!this.world.set(x, y, z, block)) return;
    if (block === TORCH) this.lighting.computeBlockLight();
    this.refreshSolidity();
    this.markDirtyAround(x, z, 1);
  }

  breakBlock(hit) {
    const { x, y, z, block } = hit;
    if (block === BEACON) { this.hud.toast('The Ancient Beacon cannot be broken.'); this.audio.deny(); return; }
    if (!this.isSolidAt(x, y, z)) {
      this.hud.toast('Phantom matter slips through your hands — light it first.');
      return;
    }
    this.world.set(x, y, z, AIR);
    this.particles.burst(x + 0.5, y + 0.5, z + 0.5, BLOCK_COLOR_HEX[block] || 0x888888, 22);
    this.audio.breakBlock();
    if (block === CORE) {
      this.inv.cores++;
      this.score += 500;
      this.hud.toast('✦ Radiant Core secured! +500');
      this.audio.corePickup();
    } else if (block === SUNSTONE) {
      this.inv.add(SUNSTONE, 1);
      this.fuel = Math.min(100, this.fuel + 30);
      this.score += 50;
      this.hud.toast('Sunstone mined — Lantern +30% · +50');
      this.audio.pickup();
    } else if (block === TORCH) {
      this.inv.add(TORCH, 1);
      this.lighting.computeBlockLight();
      this.audio.pickup();
    } else {
      this.inv.add(block, 1);
      this.audio.pickup();
    }
    if (!this.minedUnique.has(block)) {
      this.minedUnique.add(block);
      this.score += 10;
    }
    this.refreshSolidity();
    this.markDirtyAround(x, z, 1);
  }

  placeBlock(hit) {
    const tx = hit.x + hit.nx, ty = hit.y + hit.ny, tz = hit.z + hit.nz;
    if (!this.world.inBounds(tx, ty, tz)) return;
    const existing = this.world.get(tx, ty, tz);
    const block = SLOTS[this.input.hotbar];
    const targetIsPhantom = existing !== AIR && !this.isSolidAt(tx, ty, tz);
    // Torches may be driven into phantom matter (that is how you reclaim
    // the dark); other blocks need a genuinely empty cell.
    if (existing !== AIR && !(block === TORCH && targetIsPhantom)) return;
    // Never place inside the player's own body.
    const p = this.player;
    if (tx + 1 > p.x - PLAYER_HALF && tx < p.x + PLAYER_HALF &&
      tz + 1 > p.z - PLAYER_HALF && tz < p.z + PLAYER_HALF &&
      ty + 1 > p.y && ty < p.y + 1.8) return;
    if (!this.inv.take(block, 1)) {
      this.hud.toast(`No ${BLOCK_NAME[block]} left — mine or craft more.`);
      this.audio.deny();
      return;
    }
    this.world.set(tx, ty, tz, block);
    this.particles.burst(tx + 0.5, ty + 0.5, tz + 0.5, BLOCK_COLOR_HEX[block] || 0x888888, 10, 1.6);
    this.audio.placeBlock();
    if (block === TORCH) {
      this.score += 100;
      this.lighting.computeBlockLight();
      this.hud.toast('Torch placed — the dark turns solid. +100');
    }
    this.refreshSolidity();
    this.markDirtyAround(tx, tz, 1);
  }

  craftTorch() {
    if (this.inv.craftTorch()) {
      this.score += 0;
      this.audio.craft();
      this.hud.toast('Crafted a Glow Torch (1 Wood + 1 Sunstone).');
    } else {
      this.hud.toast('Need 1 Wood + 1 Sunstone to craft a Torch.');
      this.audio.deny();
    }
  }

  igniteBeacon() {
    const p = this.player;
    let best = null, bd = 3.5 * 3.5;
    for (const b of this.world.beacons) {
      if (b.lit) continue;
      const d = (b.x + 0.5 - p.x) ** 2 + (b.y + 0.5 - p.y) ** 2 + (b.z + 0.5 - p.z) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    if (!best) {
      this.hud.toast('No unlit Beacon within reach — find one (◆ on the compass).');
      return;
    }
    if (this.inv.cores >= 1) {
      this.inv.cores--;
    } else if (this.inv.count(SUNSTONE) >= 3) {
      this.inv.take(SUNSTONE, 3);
    } else {
      this.hud.toast('Igniting needs 1 Radiant Core or 3 Sunstone.');
      this.audio.deny();
      return;
    }
    best.lit = true;
    this.lighting.computeBlockLight();
    this.fuel = 100;
    this.score += 1000;
    this.audio.ignite();
    this.particles.burst(best.x + 0.5, best.y + 1.5, best.z + 0.5, 0x37e6ff, 60, 5);
    this.refreshSolidity();
    this.markDirtyAround(best.x, best.z, 1);
    const lit = this.world.litBeaconCount();
    this.hud.toast(`◆ BEACON ${lit}/5 LIT! +1000 — Lantern refilled.`);
    if (lit >= 5) this.win();
  }

  // ---------- per-frame ----------

  eyePos() {
    return { x: this.player.x, y: this.player.y + EYE_HEIGHT, z: this.player.z };
  }

  targetBlock() {
    const eye = this.eyePos();
    const d = lookDir(this.player.yaw, this.player.pitch);
    return raycastVoxel(
      (x, y, z) => this.world.get(x, y, z),
      eye.x, eye.y, eye.z, d.x, d.y, d.z, REACH,
    );
  }

  updateSky() {
    const t = this.time;
    const day = Lighting.isDay(t);
    const sunF = day ? Math.sin(Math.PI * (t / 0.55)) : 0;
    const duskF = day ? Math.max(0, 1 - Math.abs(t - 0.5) * 14) : 0;
    // Sky colour: dawn amber -> noon blue -> dusk violet -> night indigo.
    const c = new THREE.Color();
    if (!day) c.setHex(0x0b1026);
    else if (duskF > 0) c.setHex(0x2a1b4d).lerp(new THREE.Color(0x87b5e0), 1 - duskF);
    else c.setHex(0x87b5e0).lerp(new THREE.Color(0x3d6fb4), 1 - Math.min(1, sunF));
    this.scene.background = c;
    this.scene.fog.color.copy(c);
    this.sunLight.intensity = 0.25 + sunF * 0.9;
    this.ambient.intensity = day ? 0.35 + sunF * 0.25 : 0.16;
    const ang = Math.PI * (t / 0.55);
    this.sunLight.position.set(40 + Math.cos(ang) * 60, 20 + Math.sin(ang) * 70, 40 + Math.sin(ang) * 20);
    this.stars.visible = !day;
    this.stars.material.opacity = day ? 0 : 0.9;
  }

  frame(now) {
    const dtMs = now - this.lastT;
    this.lastT = now;
    const dt = Math.min(0.05, Math.max(0.001, dtMs / 1000));
    this._fpsAcc += 1 / Math.max(dt, 0.001); this._fpsN++;
    if (this._fpsN >= 30) { this.fps = Math.round(this._fpsAcc / this._fpsN); this._fpsAcc = 0; this._fpsN = 0; }

    const input = this.input;
    const look = input.drainLook();
    const actions = input.drainActions();

    if (this.state === 'playing') {
      this.playSeconds += dt;
      // Day/night clock. Shot staging may hold the clock (fix4 shadow
      // proof pins dusk 17:33 / sun bucket 6 for a deterministic frame).
      const prevT = this.time;
      if (!this.freezeClock) this.time += dt / DAY_LENGTH;
      if (this.time >= 1) {
        this.time -= 1;
        if (this.wasNight) {
          this.nightsSurvived++;
          this.score += 250;
          this.hud.toast('☀ You survived the night! +250');
          this.wasNight = false;
        }
      }
      if (!Lighting.isDay(this.time)) this.wasNight = true;
      const bucket = Lighting.sunLevelFor(this.time);
      if (bucket !== this.sunBucket) {
        this.sunBucket = bucket;
        this.lighting.computeSun(bucket);
        this.refreshSolidity();
        this.remeshAll();
      }
      this.updateSky();

      // Look + move.
      this.player.yaw += look.yaw;
      this.player.pitch = Math.max(-1.55, Math.min(1.55, this.player.pitch + look.pitch));
      const jump = actions.jump || input.jumpHeld;
      stepPlayer((x, y, z) => this.isSolidAt(x, y, z), this.player, input.move, jump, input.sneak, dt);
      // Stay inside the world.
      this.player.x = Math.max(0.4, Math.min(W - 0.4, this.player.x));
      this.player.z = Math.max(0.4, Math.min(D - 0.4, this.player.z));

      // Lantern movement changes solidity around the player.
      const bp = this.player.blockPos;
      if (!this.lastPlayerBlock || this.lastPlayerBlock.x !== bp.x || this.lastPlayerBlock.y !== bp.y || this.lastPlayerBlock.z !== bp.z) {
        this.lastPlayerBlock = bp;
        this.refreshSolidity();
        this.markDirtyAround(this.player.x, this.player.z, 1);
      }

      // Lantern fuel.
      const pb = this.player.blockPos;
      const sunHere = this.lighting.sun[this.lighting.idx(pb.x, Math.max(0, Math.min(H - 1, pb.y)), pb.z)] || 0;
      const nearBeacon = this.world.nearestLitBeacon(this.player.x, this.player.y, this.player.z, 14);
      const inShadow = sunHere < SOLID_THRESHOLD && !nearBeacon;
      if (nearBeacon) this.fuel = 100;
      if (this.lanternOn && inShadow) {
        this.fuel -= 1.2 * dt;
        if (this.fuel <= 0) {
          this.fuel = 0;
          this.die('Shadow Collapse — your Lantern ran dry in the dark.');
        }
      }

      // Void.
      if (this.player.y < -6) this.die('You fell into the Void below the world.');

      // One-shot actions.
      if (actions.mine) {
        const hit = this.targetBlock();
        if (hit) this.breakBlock(hit);
      }
      if (actions.place) {
        const hit = this.targetBlock();
        if (hit) this.placeBlock(hit);
      }
      if (actions.craft) this.craftTorch();
      if (actions.ignite) this.igniteBeacon();
      if (actions.sight) {
        this.sightOn = !this.sightOn;
        this.phantomMat.opacity = this.sightOn ? 0.45 : 0.24;
        this.hud.setSight(this.sightOn);
        this.hud.toast(this.sightOn ? 'Phantom Sight — the ghost-matter flares.' : 'Phantom Sight off.');
      }
      if (actions.lantern) {
        this.lanternOn = !this.lanternOn;
        this.refreshSolidity();
        this.markDirtyAround(this.player.x, this.player.z, 1);
        this.hud.toast(this.lanternOn ? 'Lantern lit.' : 'Lantern off — the dark is hungry.');
      }
      if (actions.pause) this.pause();
      if (actions.restart) this.restart();

      // HUD (10 Hz).
      this.hudTimer += dt;
      if (this.hudTimer > 0.1) {
        this.hudTimer = 0;
        const hit = this.targetBlock();
        if (hit) {
          this.hud.setTarget(hit.block, this.isSolidAt(hit.x, hit.y, hit.z), hit.dist);
        } else {
          this.hud.setTarget(null, false, 0);
        }
        this.hud.setFuel(this.fuel, this.lanternOn);
        this.hud.setClock(this.time, Lighting.isDay(this.time));
        this.hud.setBeacons(this.world.litBeaconCount(), 5);
        this.hud.setCompass(this.player.yaw);
        this.hud.setScore(this.score);
        this.hud.setHotbar(this.inv, this.input.hotbar);
        this.updateEmissiveLights();
      }

      this.camera.position.set(this.player.x, this.player.y + EYE_HEIGHT, this.player.z);
      this.camera.rotation.order = 'YXZ';
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
    } else if (this.state === 'title') {
      // Orbiting diorama behind the title screen.
      const a = now * 0.00012;
      this.camera.position.set(40 + Math.cos(a) * 34, 26 + Math.sin(a * 0.7) * 4, 40 + Math.sin(a) * 34);
      this.camera.lookAt(40, 12, 40);
      this.updateSky();
      if (actions.restart || actions.pause) this.startPlaying();
    } else {
      // Paused / over / win: keep the last camera, still render.
      if (actions.restart) this.restart();
      if (actions.pause && this.state === 'paused') this.resume();
    }

    this.rebuildDirty((this.params.shot && !this.shotReady) ? 100 : 2);
    this.particles.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.framesRendered++;
    if (!this.shotReady && this.framesRendered >= 3 && this.dirtyChunks.size === 0) {
      this.shotReady = true;
      window.__shotReady = true;
    }
  }
}

// Boot.
window.addEventListener('DOMContentLoaded', () => {
  try {
    new Game();
  } catch (err) {
    console.error('LUMENHOLD failed to start:', err);
    document.getElementById('fatal').textContent = 'Failed to start: ' + err.message;
    document.getElementById('fatal').classList.remove('hidden');
    window.__fatal = String(err && err.stack || err);
  }
});
