# LUMENHOLD — Light is solid. Shadow is air.

[![make.fun bounty](https://make.fun/badge/make-minecraft-01/jnesarimas-create/make-minecraft.svg)](https://make.fun/bounty/make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/jnesarimas-create/make-minecraft/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/jnesarimas-create/make-minecraft/reward.svg)](https://make.fun/bounty/make-minecraft-01)

A voxel sandbox for the [make.fun](https://make.fun/bounty/make-minecraft-01) **Make Minecraft (with a twist!)** bounty ($1,000, 50 places).

## The twist

One rule of the genre, bent: **a block is only solid while light touches it.**

- Every block carries a light level `L = max(sunlight, torch/beacon light, lantern light)`.
- `L >= 4` → **SOLID**: stand on it, mine it, build on it.
- `L < 4` → **PHANTOM**: translucent indigo ghost-matter you walk and fall straight through.

Daylight holds the world together. At dusk the shadows eat the ground out from under you. Your personal **Lantern** projects a 4.8-block sphere of solidity — but its fuel drains 1.2%/s in the dark, and at 0% in shadow you suffer **Shadow Collapse**. **Glow Torches** permanently solidify a ~7-block sphere. **Radiant Cores** glow cyan through phantom terrain so you can hunt them at night.

## The goal

Mine **Radiant Cores**, raise torches, and ignite all **5 Ancient Beacons** (1 Core or 3 Sunstone each). A lit Beacon refills your Lantern to 100% and lights a 14-block radius. Lose by falling into the Void (below y=-6) or by Shadow Collapse.

**Score:** Beacon +1,000 · Core +500 · Torch placed +100 · Sunstone +50 · Night survived +250 · First mine of a new block +10.

**Crafting:** `C` crafts a Glow Torch from 1 Wood + 1 Sunstone. Mining Sunstone refills +30% Lantern.

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Move |
| Mouse (click to lock, drag works too) | Look |
| Space | Jump |
| Shift | Sneak |
| Left click / J | Mine |
| Right click / K | Place |
| 1–5 / wheel | Hotbar |
| C | Craft Torch |
| E | Ignite Beacon |
| F | Phantom Sight |
| L | Lantern on/off |
| P / Esc | Pause · R restart |

Day/night cycle is 180 seconds, starting in the morning. `?seed=1337&time=0.15` (or `0.48` dusk, `0.72` night) makes runs deterministic; `?shot=title|day|dusk|night&seed=1337` stages the four screenshots.

## How it is built

- **Zero runtime network calls.** Three.js r128 is vendored at `game/vendor/three.min.js`; every texture is a procedural 16×16 canvas atlas painted in code; all sound is synthesized Web Audio. No image or font files anywhere.
- **World:** 80×32×80 voxels in flat `Uint8Array`s, 5×5 chunks of 16×32×16, seeded value-noise terrain with canyons, cliffs, caverns, Sunstone veins, 12 buried Radiant Cores and fallen logs.
- **Lighting:** per-column sunlight flood-filled sideways, BFS block light from torches (13) and lit beacons (15), lantern sphere computed on the fly. Solidity is recomputed whenever the sun bucket, the lantern, or the block light changes; only dirty chunks remesh.
- **Mesher:** chunked, face-culled, ambient occlusion on the solid pass; a second transparent pass renders phantom blocks. Emissive blocks (torch, core, beacon) use bright vertex colours so they glow at night.
- **Files, one job each:** `game/src/` — `random.js` (seeded noise), `textures.js` (atlas), `world.js` (terrain), `lighting.js` (the twist), `mesher.js` (chunk meshes + AO), `physics.js` (AABB, phase-out anti-softlock), `raycast.js` (voxel DDA), `input.js`, `inventory.js`, `audio.js` (synth), `particles.js`, `hud.js`, `screens.js`, `shots.js`, `main.js` (loop, scoring, win/lose).

## Play it

```sh
node serve.ts   # serves game/ on http://localhost:8080
```

## Hand-in

`main.ts` (Node 22, stdlib only) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with the kit's vendored `vendor/makefun-game.ts` (unchanged).

## ⚠️ Build note — Freebuff gate

This bounty takes entries **built only in Freebuff**, with a human present and sealed recordings (`makefun record`). This workspace build was written outside Freebuff (Freebuff is not installed on this machine), so **as it stands it cannot be entered** — the transcript gate would refuse it. The code here is a complete, tested v1.0 so the work is not lost: to enter, rebuild/replay this build inside a recorded Freebuff session with a person present, then submit with the recording id.

## License

MIT — see [LICENSE](LICENSE).
