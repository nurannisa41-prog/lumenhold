// shots.js — deterministic screenshot staging via ?shot=.
//   ?shot=title&seed=1337  — title screen over the orbiting diorama
//   ?shot=day&seed=1337    — morning, torches placed, a small build staged
//   ?shot=dusk&seed=1337   — dusk (t=0.48): phantom blocks going ghostly
//   ?shot=night&seed=1337  — night (t=0.72): lit beacon rescue scene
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
    // Stage a small torch-lit build near spawn.
    const sx = Math.floor(player.x), sz = Math.floor(player.z);
    const h = world.heightAt(sx, sz);
    game.placeBlockQuiet(sx + 2, h + 1, sz, 3); // stone
    game.placeBlockQuiet(sx + 2, h + 2, sz, 3);
    game.placeBlockQuiet(sx + 2, h + 1, sz + 1, 4); // wood
    game.placeBlockQuiet(sx + 1, h + 1, sz + 2, 7); // torch
    game.placeBlockQuiet(sx + 3, h + 1, sz - 1, 7); // torch
    player.yaw = Math.PI * 0.15;
    player.pitch = -0.08;
  } else if (shot === 'dusk') {
    game.setTime(0.48);
    // Put the player at a canyon rim looking across shadowed ground.
    let bx = 40, bz = 20;
    for (let z = 8; z < 72; z += 4) {
      if (world.heightAt(40, z) <= 7) { bz = z; break; }
    }
    bx = 40;
    player.x = bx + 0.5;
    player.z = bz + 0.5;
    // Vantage above the rim: the camera was buried in a dirt wall at
    // height+2.01 (ray hit Dirt 0.5m). Raise it and pitch down so the
    // frame reads the canyon + phantom blocks instead of a dirt face.
    player.y = world.heightAt(bx, bz) + 8.0;
    player.yaw = Math.PI;
    player.pitch = -0.25;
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
