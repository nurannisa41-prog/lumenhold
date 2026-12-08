// hud.js — the in-game HUD: crosshair + target block badge, Lantern Fuel
// bar, day/night clock, Beacons 0/5 + compass, score, and the 5-slot hotbar.
// All DOM; updated by the game loop (throttled to ~10 Hz except the badge).

import { BLOCK_NAME } from './world.js';
import { SLOTS } from './inventory.js';

const BLOCK_COLOR = {
  1: '#5fae3f', 2: '#8a5f3c', 3: '#8d8d94', 4: '#6e4a26',
  5: '#ffb347', 6: '#37e6ff', 7: '#ffd27a', 8: '#c9c2b4',
};

export class HUD {
  constructor(doc) {
    this.doc = doc;
    this.el = {};
    for (const id of ['crosshair', 'targetBadge', 'fuelFill', 'fuelText', 'clockIcon', 'clockText',
      'beaconText', 'compassText', 'scoreText', 'hotbar', 'toast', 'sightBadge']) {
      this.el[id] = doc.getElementById(id);
    }
    this.slots = [];
    for (let i = 0; i < 5; i++) {
      const div = doc.createElement('div');
      div.className = 'slot';
      div.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-swatch"></span><span class="slot-name"></span><span class="slot-count"></span>`;
      this.el.hotbar.appendChild(div);
      this.slots.push(div);
    }
    this.toastTimer = null;
  }

  setTarget(block, isSolid, dist) {
    const badge = this.el.targetBadge;
    if (block === null || block === 0) {
      badge.textContent = '';
      badge.className = 'badge';
      return;
    }
    const name = BLOCK_NAME[block] || 'Block';
    badge.textContent = `${name} — ${isSolid ? 'SOLID' : 'PHANTOM'} (${dist.toFixed(1)}m)`;
    badge.className = 'badge ' + (isSolid ? 'solid' : 'phantom');
  }

  setFuel(fuel, lanternOn) {
    const pct = Math.max(0, Math.min(100, fuel));
    this.el.fuelFill.style.width = pct + '%';
    this.el.fuelFill.className = 'fuel-fill' + (pct < 25 ? ' low' : '');
    this.el.fuelText.textContent = lanternOn ? `LANTERN ${Math.round(pct)}%` : 'LANTERN OFF (L)';
  }

  setClock(t, isDay) {
    const hh = Math.floor(((t * 24 + 6) % 24));
    const mm = Math.floor((((t * 24 + 6) % 1) * 60));
    const label = isDay ? '☀ DAY' : '☾ NIGHT';
    this.el.clockIcon.textContent = isDay ? '☀' : '☾';
    this.el.clockText.textContent = `${label} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  setBeacons(lit, total) {
    this.el.beaconText.textContent = `◆ BEACONS ${lit}/${total}`;
  }

  setCompass(yaw) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    // yaw 0 faces -Z (north). Convert to a compass heading.
    let deg = ((-yaw * 180 / Math.PI) % 360 + 360) % 360;
    const idx = Math.round(deg / 45) % 8;
    this.el.compassText.textContent = `${dirs[idx]} ${Math.round(deg)}°`;
  }

  setScore(score) { this.el.scoreText.textContent = `SCORE ${score}`; }

  setHotbar(inv, selected) {
    for (let i = 0; i < 5; i++) {
      const block = SLOTS[i];
      const slot = this.slots[i];
      slot.classList.toggle('selected', i === selected);
      slot.querySelector('.slot-swatch').style.background = BLOCK_COLOR[block] || '#888';
      slot.querySelector('.slot-name').textContent = (BLOCK_NAME[block] || '').replace(' Ore', '').replace('Glow ', '');
      slot.querySelector('.slot-count').textContent = inv.count(block);
    }
  }

  setSight(on) {
    this.el.sightBadge.style.display = on ? 'block' : 'none';
  }

  toast(msg, ms = 2600) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), ms);
  }
}
