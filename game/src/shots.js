// shots.js — deterministic screenshot staging via ?shot=.
//   ?shot=title&seed=1337    — title screen over the orbiting diorama
//   ?shot=day&seed=1337      — morning build with the middle Ancient
//                               Beacon as background landmark
//   ?shot=dusk&seed=1337     — dusk split-light proof: one stone wall,
//                               torch-lit SOLID half -> PHANTOM half
//   ?shot=shadow&seed=1337   — alias of dusk
//   ?shot=progress&seed=1337 — night mid-run: core mined, beacon ignited
//                               (real game APIs), lantern partly drained
//   ?shot=night&seed=1337    — night (t=0.72): lit beacon rescue scene
// The game sets window.__shotReady = true once the staged scene has
// rendered a couple of frames, so a screenshot script can wait on it.

export function parseParams() {
  const q = new URLSearchParams(window.location.search);
  const seed = Number(q.get('seed') || '1337') >>> 0;
  const time = q.has('time') ? Number(q.get('time')) : null;
  const shot = q.get('shot') || null;
  return { seed, time, shot };
}

// Stage a scene. game is the Game instance (see main.js). Called once,
// before the first rendered frame of a shot run.
export function stageShot(game, shot) {
  const { world, lighting, player } = game;
  if (shot === 'title') {
    game.state = 'title';
    return;
  }
  // All play shots skip the title and drop the player straight in.
  game.state = 'playing';
  game.screens.hideAll();
  game.hudVisible(true);
  if (shot === 'day') {
    game.setTime(0.15);
    // fix5: reframe onto a landmark. The middle Ancient Beacon (40,40)
    // sits 5 blocks north of spawn; stage the torch build in the
    // midground between camera and beacon so the day frame reads
    // build -> beacon instead of a 2-block stone stub.
    const put = (x, z, b, dy = 1) => game.placeBlockQuiet(x, world.heightAt(x, z) + dy, z, b);
    put(41, 44, 3); put(41, 44, 3, 2); // stone column, 2 high
    put(42, 44, 4); // wood
    put(39, 43, 7); // torch (clear of the badge ray to the column)
    put(43, 43, 7); // torch
    // Shrine frame around the real middle beacon so the landmark reads
    // at 256: two stone pillars with torches flanking the platform.
    const hb = world.heightAt(40, 40);
    for (const px of [38, 42]) {
      game.placeBlockQuiet(px, hb + 1, 40, 3);
      game.placeBlockQuiet(px, hb + 2, 40, 3);
      game.placeBlockQuiet(px, hb + 3, 40, 7); // torch atop pillar
    }
    // Camera south-west of the build, aimed at the stone column (badge
    // registers); the beacon sits ~18 degrees off-axis, upper frame.
    player.x = 38.5;
    player.z = 49.5;
    player.y = world.heightAt(38, 49) + 1.0;
    const tx = 41.5, ty = world.heightAt(41, 44) + 1.5, tz = 44.5;
    const dx = tx - player.x, dz = tz - player.z;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = Math.atan2(ty - (player.y + 1.62), Math.hypot(dx, dz));
    game.refreshSolidity();
  } else if (shot === 'progress') {
    // Mid-run progression proof (fix5): mine a Radiant Core (+510 with
    // the first-of-kind bonus), ignite the middle beacon (+1000) — both
    // through the real game APIs — then stand 15 blocks south (outside
    // the beacon's 14-block lantern refill radius) with the lantern
    // partly drained, facing the lit beacon over a placed stone block.
    game.setTime(0.72);
    const b = world.beacons.find((bb) => bb.x === 40 && bb.z === 40) || world.beacons[0];
    const gy = world.heightAt(40, 55);
    // Mine a core by the player's feet (lantern-lit, so solid).
    player.x = 40.5; player.z = 55.5; player.y = gy + 1.0;
    const cy = world.heightAt(41, 53) + 1;
    game.placeBlockQuiet(41, cy, 53, 6); // Radiant Core
    game.refreshSolidity();
    game.breakBlock({ x: 41, y: cy, z: 53, block: 6 });
    // Step into ignite range and ignite for real.
    player.z = b.z + 3.5;
    player.y = world.heightAt(40, b.z + 3) + 1.0;
    game.igniteBeacon();
    // Back out to the viewing spot; stage foreground stone + torch.
    player.x = 40.5; player.z = 55.5; player.y = gy + 1.0;
    game.placeBlockQuiet(40, gy + 1, 52, 3); // stone (badge target)
    game.placeBlockQuiet(41, gy + 1, 53, 7); // torch (lights the stone's front face)
    game.refreshSolidity();
    game.fuel = 64.4; // partly drained; drains ~1.2/s in shadow -> ~64 at capture
    game.freezeClock = true;
    game.particles.alive = 0; // staging bursts are random; keep the frame clean
    // Aim at the stone block; the lit beacon sits centred above it.
    const dx = 40.5 - player.x, dz = 52.5 - player.z;
    player.yaw = Math.atan2(-dx, -dz);
    player.pitch = Math.atan2((gy + 1.5) - (player.y + 1.62), Math.hypot(dx, dz));
  } else if (shot === 'dusk' || shot === 'shadow') {
    // Split-illumination proof (fix5): dusk 17:33, sun bucket 6. One
    // continuous 13-wide stone wall under a roof. The roof starves the
    // wall face of sun (flood decays to L=3 in the face air, <4), so
    // the wall is PHANTOM by sun alone; a torch on a post at the left
    // end floods block light (13, decay 1 air / 2 solid) that holds
    // the left half SOLID. The torch's point light throws the matching
    // warm pool, so the solid/phantom boundary reads as light-caused
    // at a glance. Phantom Sight on so the ghost half flares.
    // Trap 1: build BEFORE setTime — placeBlockQuiet does not recompute
    // sunlight, so the roof must exist when setTime recomputes the sun.
    // Trap 2: refreshSolidity AFTER the camera move — solidity follows
    // the lantern, which follows the player. (Player stands 6.5m from
    // the wall face, outside the 4.8 lantern radius, so the lantern
    // cannot contaminate the boundary.)
    const sx = Math.floor(player.x), sz = Math.floor(player.z);
    const h = world.heightAt(sx, sz);
    // Flatten the stage.
    for (let x = sx - 2; x <= sx + 11; x++) {
      for (let z = sz - 8; z <= sz + 8; z++) {
        game.placeBlockQuiet(x, h - 1, z, 3); // floor footing
        game.placeBlockQuiet(x, h, z, 3); // floor
        for (let y = h + 1; y <= h + 7; y++) game.placeBlockQuiet(x, y, z, 0); // clear
      }
    }
    // The wall: one continuous stone structure, 13 wide x 3 high.
    for (let z = sz - 6; z <= sz + 6; z++) {
      for (let y = h + 1; y <= h + 3; y++) game.placeBlockQuiet(sx + 7, y, z, 3);
    }
    // Roof slab + side/back walls (open front for the camera).
    for (let x = sx + 4; x <= sx + 9; x++) {
      for (let z = sz - 7; z <= sz + 7; z++) game.placeBlockQuiet(x, h + 4, z, 3);
    }
    for (const z of [sz - 7, sz + 7]) {
      for (let x = sx + 4; x <= sx + 9; x++) {
        for (let y = h + 1; y <= h + 3; y++) game.placeBlockQuiet(x, y, z, 3);
      }
    }
    for (let z = sz - 7; z <= sz + 7; z++) {
      for (let y = h + 1; y <= h + 3; y++) game.placeBlockQuiet(sx + 9, y, z, 3);
    }
    // Torch on a wood post, left end of the wall face.
    game.placeBlockQuiet(sx + 6, h + 1, sz - 5, 4); // wood post
    game.placeBlockQuiet(sx + 6, h + 2, sz - 5, 7); // torch
    // Camera: 5.0m from the wall face (inside the 6m raycast reach so
    // the badge registers, still outside the 4.8 lantern radius),
    // crosshair on a phantom block right of the light boundary.
    // y = exact rest height (floor top) so the physics settle cannot
    // vary with frame timing.
    player.x = sx + 2.0;
    player.z = sz + 0.5;
    player.y = h + 1.0;
    const adx = (sx + 7.5) - player.x, adz = (sz + 3.5) - player.z;
    player.yaw = Math.atan2(-adx, -adz);
    player.pitch = Math.atan2((h + 2.5) - (player.y + 1.62), Math.hypot(adx, adz));
    // Dusk 17:33 -> sun bucket 6; recomputes sun with the roof present.
    game.setTime(0.4813);
    game.freezeClock = true; // shot determinism: hold 17:33 / bucket 6
    game.refreshSolidity();
    // Phantom Sight on: ghost half flares + pill visible.
    game.sightOn = true;
    game.phantomMat.opacity = 0.45;
    game.hud.setSight(true);
  } else if (shot === 'night') {
    game.setTime(0.72);
    // Light the nearest beacon for the shot (staging only) and stand by it.
    const b = world.beacons[0];
    b.lit = true;
    lighting.computeBlockLight();
    player.x = b.x + 3.5;
    player.z = b.z + 3.5;
    player.y = world.heightAt(Math.floor(player.x), Math.floor(player.z)) + 2.01;
    // Face the beacon: it sits NW of the player (dx,dz = -3.5,-3.5), so
    // yaw = PI/4. The old PI*0.75 faced away (SW) and the beacon read
    // as a faint glow on the horizon instead of the rescue scene.
    player.yaw = Math.PI * 0.25;
    player.pitch = -0.06;
    // (No torch placed here: the old staging put one directly between
    // the camera and the beacon, and it filled the frame — the beacon
    // is lit and lights the scene itself.)
  }
  game.remeshAll();
}
