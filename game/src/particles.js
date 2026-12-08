// particles.js — small block-break / pickup bursts as THREE.Points.
// One Points cloud, recycled; no per-burst allocations after warm-up.

export class Particles {
  constructor(THREE, scene) {
    this.THREE = THREE;
    this.max = 600;
    this.positions = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 3);
    this.vel = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.alive = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.14, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  burst(x, y, z, colorHex, n = 24, speed = 3.2) {
    const c = new this.THREE.Color(colorHex);
    for (let k = 0; k < n; k++) {
      if (this.alive >= this.max) return;
      const i = this.alive++;
      this.positions[i * 3] = x; this.positions[i * 3 + 1] = y; this.positions[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI - Math.PI / 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.vel[i * 3] = Math.cos(a) * Math.cos(e) * s;
      this.vel[i * 3 + 1] = Math.abs(Math.sin(e)) * s + 1.2;
      this.vel[i * 3 + 2] = Math.sin(a) * Math.cos(e) * s;
      this.colors[i * 3] = c.r; this.colors[i * 3 + 1] = c.g; this.colors[i * 3 + 2] = c.b;
      this.life[i] = 0.5 + Math.random() * 0.4;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update(dt) {
    let i = 0;
    while (i < this.alive) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // Swap-remove with the last alive particle.
        const last = --this.alive;
        for (let c = 0; c < 3; c++) {
          this.positions[i * 3 + c] = this.positions[last * 3 + c];
          this.vel[i * 3 + c] = this.vel[last * 3 + c];
          this.colors[i * 3 + c] = this.colors[last * 3 + c];
        }
        this.life[i] = this.life[last];
        continue;
      }
      this.vel[i * 3 + 1] -= 12 * dt;
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      i++;
    }
    // Hide dead tail below the world.
    for (let j = this.alive; j < this.max; j++) {
      this.positions[j * 3 + 1] = -100;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.max);
  }
}
