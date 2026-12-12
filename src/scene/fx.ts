import * as THREE from 'three';
import { GlslVfx, pulseShield } from './glslVfx';

// V6: все «светящиеся» эффекты идут через процедурный GLSL-движок (glslVfx.ts):
// искры, дым, вспышки, огненные шары, ударные волны, лужи/ожоги, ледяные шипы, лучи и молнии.
// Здесь остаются освещённые инстанс-пулы (обломки, кристаллы, монеты, гильзы, снаряды) и игровое API.
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _at = new THREE.Vector3();

interface Debris { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; life: number; size: number; color: THREE.Color; shard?: boolean; }
export type DeathEl = '' | 'kinetic' | 'explosive' | 'pyro' | 'cryo' | 'volt' | 'plasma' | 'void' | 'solar' | 'acid';
interface Coin { p: THREE.Vector3; v: THREE.Vector3; r: number; life: number; phase: number; }

export class FX {
  scene: THREE.Scene;
  vfx: GlslVfx;
  debris: Debris[] = []; dMesh: THREE.InstancedMesh; D_CAP = 200;
  coins: Coin[] = []; cMesh: THREE.InstancedMesh; C_CAP = 220;
  oMesh: THREE.InstancedMesh; O_CAP = 400; oCount = 0;
  trauma = 0;
  casings: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Vector3; w: THREE.Vector3; life: number; floor: number }[] = []; kMesh!: THREE.InstancedMesh; K_CAP = 96;
  shMesh!: THREE.InstancedMesh; SH_CAP = 200;
  peak = { particles: 0, debris: 0, smoke: 0, billows: 0, shards: 0, explosions: 0, deaths: 0, novas: 0, orbitals: 0, puddles: 0 };
  coinTarget = new THREE.Vector3(0, 2, 3);
  onCoinCollected: () => void = () => {};
  textLayer: HTMLElement;
  camera: THREE.Camera;
  /** совместимость с отладочной панелью */
  get particles() { return { length: this.vfx.sparks.n }; }

  constructor(scene: THREE.Scene, camera: THREE.Camera, textLayer: HTMLElement) {
    this.scene = scene; this.camera = camera; this.textLayer = textLayer;
    this.vfx = new GlslVfx(scene);
    this.dMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1, flatShading: true }), this.D_CAP);
    this.dMesh.castShadow = true; this.dMesh.frustumCulled = false; this.dMesh.count = 0; this.dMesh.setColorAt(0, _c.set(0xffffff));
    scene.add(this.dMesh);
    this.cMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 1, roughness: 0.22, emissive: 0x6a4000, emissiveIntensity: 0.6 }), this.C_CAP);
    this.cMesh.frustumCulled = false; this.cMesh.count = 0;
    scene.add(this.cMesh);
    this.oMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), this.O_CAP);
    this.oMesh.frustumCulled = false; this.oMesh.count = 0; this.oMesh.setColorAt(0, _c.set(0xffffff));
    scene.add(this.oMesh);
    const cg = new THREE.CylinderGeometry(0.035, 0.035, 0.13, 8); cg.rotateX(Math.PI / 2);
    this.kMesh = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: 0xd8a84a, metalness: 0.95, roughness: 0.28, emissive: 0x3a2400, emissiveIntensity: 0.5 }), this.K_CAP);
    this.kMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.kMesh.frustumCulled = false; this.kMesh.count = 0;
    scene.add(this.kMesh);
    this.shMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, metalness: 0.2, emissive: 0x222222, flatShading: true }), this.SH_CAP);
    this.shMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.shMesh.frustumCulled = false; this.shMesh.count = 0; this.shMesh.setColorAt(0, _c.set(0xffffff));
    scene.add(this.shMesh);
  }

  // ---------- вспышки (оптическая звезда на GLSL) и ожоги ----------
  flash(pos: THREE.Vector3, color: number, size = 0.9, life = 0.09) { this.vfx.flare(pos.x, pos.y, pos.z, color, size * 1.15, life * 1.25); }
  decal(pos: THREE.Vector3, radius: number) { this.vfx.puddle(pos.x, pos.z, radius, 0x000000, 2.6, 0); }
  /** Светящаяся лужа: 1 — кислота, 2 — магма, 3 — энергия. */
  puddle(pos: THREE.Vector3, radius: number, color: number, life: number, type = 1) { this.peak.puddles++; this.vfx.puddle(pos.x, pos.z, radius, color, life, type); }

  // ---------- дым / гильзы / дульный выхлоп ----------
  smoke(pos: THREE.Vector3, vel: THREE.Vector3, size: number, life: number, color = 0xcfd4dc) {
    this.vfx.puff(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, life, size, color, 0, 0.5);
  }
  casing(pos: THREE.Vector3, side: number, floor: number) {
    if (this.casings.length >= this.K_CAP) this.casings.shift();
    this.casings.push({ p: pos.clone(), v: new THREE.Vector3(side * (1.6 + Math.random()), 2.6 + Math.random() * 1.4, 0.6 + Math.random() * 0.8), r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0), w: new THREE.Vector3(14 + Math.random() * 10, 8, 0), life: 1.6, floor });
  }
  /** Выстрел: звёздная оптическая вспышка, газ из дульного тормоза вбок, искры вперёд. */
  muzzleBlast(pos: THREE.Vector3, dir: THREE.Vector3, color: number, power = 1, brake = true) {
    this.flash(pos, color, 0.9 * power + 0.4, 0.07);
    this.flash(_p.copy(pos).addScaledVector(dir, 0.25 * power), 0xffffff, 0.45 * power, 0.05);
    const sx = -dir.z, sz = dir.x;
    const n = Math.round(1 + power * 1.5);
    for (let i = 0; i < n; i++) {
      for (const s of brake ? [-1, 1] : [0]) {
        const sp = 1.2 + Math.random() * 1.6;
        this.vfx.puff(pos.x, pos.y, pos.z, (sx * s + dir.x * 0.6) * sp, 0.3 + Math.random() * 0.6, (sz * s + dir.z * 0.6) * sp, 0.55 + Math.random() * 0.3, 0.07 + 0.05 * power, 0xcfd4dc, 0, 0.5);
      }
    }
    for (let i = 0; i < 2 + power * 2; i++) this.vfx.spark(pos.x, pos.y, pos.z, dir.x * 7 + (Math.random() - 0.5) * 2.5, dir.y * 7 + Math.random() * 1.5, dir.z * 7 + (Math.random() - 0.5) * 2.5, 0.16, 0.035, -6, 2, color);
  }
  /** Разрыв на земле: кольцо пыли и столб дыма. */
  impactDust(pos: THREE.Vector3, r: number, color = 0xb8ac98) {
    const k = Math.min(8, 3 + Math.round(r * 2));
    for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2 + Math.random() * 0.4, sp = 1.5 + r; this.vfx.puff(pos.x + Math.cos(a) * r * 0.3, 0.2, pos.z + Math.sin(a) * r * 0.3, Math.cos(a) * sp, 0.6 + Math.random(), Math.sin(a) * sp, 0.9, 0.16 + r * 0.06, color, 0, 0.5); }
    this.vfx.puff(pos.x, 0.4, pos.z, 0, 2.2, 0, 1.1, 0.25 + r * 0.08, 0x8a8478, 0, 0.5);
  }

  // ---------- частицы (батч-искры с растяжением по скорости) ----------
  burst(pos: THREE.Vector3, color: number, n: number, speed = 4, size = 0.12, life = 0.6, grav = -6, up = 0.5) {
    for (let i = 0; i < n; i++) {
      _p.set(Math.random() - 0.5, Math.random() * up + (1 - up) * (Math.random() - 0.5), Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.vfx.spark(pos.x, pos.y, pos.z, _p.x, _p.y, _p.z, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), grav, 1.5, color);
    }
  }
  spark(pos: THREE.Vector3, vel: THREE.Vector3, color: number, size: number, life: number, grav = 0) {
    this.vfx.spark(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, life, size, grav, 2, color);
  }

  // ---------- обломки и монеты ----------
  shatter(pos: THREE.Vector3, colors: number[], n: number, force: number, size = 0.22) {
    for (let i = 0; i < n; i++) {
      if (this.debris.length >= this.D_CAP) this.debris.shift();
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * force * (0.4 + Math.random()), force * (0.8 + Math.random() * 1.1), Math.sin(a) * force * (0.4 + Math.random()) - force * 0.3);
      this.debris.push({ p: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.5, (Math.random() - 0.5) * 0.4)), v, r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, 0), w: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18), life: 1.6 + Math.random() * 0.8, size: size * (0.6 + Math.random() * 0.8), color: _c.set(colors[i % colors.length]).clone() });
    }
  }
  coinBurst(pos: THREE.Vector3, n: number) {
    for (let i = 0; i < n; i++) {
      if (this.coins.length >= this.C_CAP) this.coins.shift();
      const a = Math.random() * Math.PI * 2, f = 2 + Math.random() * 2.5;
      this.coins.push({ p: pos.clone().add(new THREE.Vector3(0, 0.5, 0)), v: new THREE.Vector3(Math.cos(a) * f, 5 + Math.random() * 4, Math.sin(a) * f), r: Math.random() * 6, life: 0, phase: 0 });
    }
  }

  // ---------- снаряды (рисуются раз в кадр) ----------
  beginOrbs() { this.oCount = 0; }
  orb(p: THREE.Vector3, size: number, color: number) {
    if (this.oCount >= this.O_CAP) return;
    _m.makeScale(size, size, size).setPosition(p);
    this.oMesh.setMatrixAt(this.oCount, _m);
    this.oMesh.setColorAt(this.oCount, _c.set(color));
    this.oCount++;
  }
  endOrbs() {
    this.oMesh.count = this.oCount;
    this.oMesh.instanceMatrix.needsUpdate = true;
    if (this.oMesh.instanceColor) this.oMesh.instanceColor.needsUpdate = true;
  }

  // ---------- лучи / молнии (бегущий шум + френель) ----------
  beam(a: THREE.Vector3, b: THREE.Vector3, color: number, width = 0.08, life = 0.18, type = 0) {
    this.vfx.beam(a, b, color, width * 1.25, life, type);
  }
  /** Ломаная цепная молния: треск-мерцание в шейдере, белое ядро и боковые ответвления. */
  lightning(a: THREE.Vector3, b: THREE.Vector3, color = 0x9fe0ff, width = 0.06) {
    const segs = 7, dist = a.distanceTo(b), jit = Math.min(1.1, 0.25 + dist * 0.08);
    const prev = new THREE.Vector3().copy(a), next = new THREE.Vector3(), br = new THREE.Vector3();
    for (let i = 1; i <= segs; i++) {
      next.copy(a).lerp(b, i / segs);
      if (i < segs) next.set(next.x + (Math.random() - 0.5) * jit, next.y + (Math.random() - 0.5) * jit, next.z + (Math.random() - 0.5) * jit);
      this.vfx.beam(prev, next, color, width * 2.4, 0.18, 1);
      this.vfx.beam(prev, next, 0xffffff, width * 0.7, 0.14, 1);
      if (i > 1 && i < segs && Math.random() < 0.35) { br.set(next.x + (Math.random() - 0.5) * 1.4, next.y + (Math.random() - 0.3) * 1.0, next.z + (Math.random() - 0.5) * 1.4); this.vfx.beam(next, br, color, width * 1.2, 0.12, 1); }
      prev.copy(next);
    }
    this.vfx.flare(b.x, b.y, b.z, color, 1.1, 0.12);
    if (Math.random() < 0.5) this.vfx.spark(b.x, b.y, b.z, (Math.random() - 0.5) * 4, 2 + Math.random() * 2, (Math.random() - 0.5) * 4, 0.3, 0.06, -8, 2, 0xffffff);
  }
  /** Ударная волна на земле (GLSL-кольцо с хроматической кромкой). */
  ring(pos: THREE.Vector3, color: number, radius: number, life = 0.5, type = 0) {
    this.vfx.shock(pos.x, pos.z, color, radius, life, type, radius > 6 ? 0.035 : 0.07);
  }

  shake(a: number) { this.trauma = Math.min(1, this.trauma + a); }

  // ---------- всплывающий текст ----------
  private _v = new THREE.Vector3();
  text(pos: THREE.Vector3, txt: string, cls = '') {
    // V7: не больше 12 всплывающих цифр одновременно — FPS не проседает
    while (this.textLayer.childElementCount >= 12) this.textLayer.firstElementChild?.remove();
    this._v.copy(pos).project(this.camera);
    if (this._v.z > 1) return;
    const el = document.createElement('div');
    el.className = 'ftxt ' + cls;
    el.textContent = txt;
    el.style.left = ((this._v.x * 0.5 + 0.5) * 100).toFixed(2) + '%';
    el.style.top = ((-this._v.y * 0.5 + 0.5) * 100).toFixed(2) + '%';
    el.style.setProperty('--dx', ((Math.random() - 0.5) * 40).toFixed(0) + 'px');
    this.textLayer.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  update(dt: number) {
    this.vfx.update(dt);
    // обломки
    let n = 0;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) { this.debris.splice(i, 1); continue; }
      d.v.y -= 22 * dt;
      d.p.addScaledVector(d.v, dt);
      d.r.addScaledVector(d.w, dt);
      const half = d.size * 0.5;
      if (d.p.y < half) { d.p.y = half; d.v.y = Math.abs(d.v.y) * 0.38; d.v.x *= 0.7; d.v.z *= 0.7; d.w.multiplyScalar(0.6); }
    }
    let ns = 0;
    for (const d of this.debris) {
      const s = d.size * Math.min(1, d.life * 2.5);
      _q.setFromEuler(_e.set(d.r.x, d.r.y, d.r.z));
      if (d.shard) { if (ns >= this.SH_CAP) continue; _m.compose(d.p, _q, _s.set(s * 0.55, s * 1.1, s * 0.55)); this.shMesh.setMatrixAt(ns, _m); this.shMesh.setColorAt(ns, d.color); ns++; }
      else { _m.compose(d.p, _q, _s.set(s, s * 0.8, s * 1.1)); this.dMesh.setMatrixAt(n, _m); this.dMesh.setColorAt(n, d.color); n++; }
    }
    this.shMesh.count = ns; this.shMesh.instanceMatrix.needsUpdate = true; if (this.shMesh.instanceColor) this.shMesh.instanceColor.needsUpdate = true;
    this.dMesh.count = n; this.dMesh.instanceMatrix.needsUpdate = true; if (this.dMesh.instanceColor) this.dMesh.instanceColor.needsUpdate = true;

    // монеты: разлёт с отскоком, потом полёт к бастиону
    n = 0;
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.life += dt; c.r += dt * 10;
      if (c.phase === 0) {
        c.v.y -= 20 * dt; c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.1) { c.p.y = 0.1; c.v.y = Math.abs(c.v.y) * 0.45; c.v.x *= 0.6; c.v.z *= 0.6; }
        if (c.life > 0.75 + Math.random() * 0.2) c.phase = 1;
      } else {
        _p.subVectors(this.coinTarget, c.p);
        const dist = _p.length();
        c.v.lerp(_p.normalize().multiplyScalar(18 + c.life * 10), Math.min(1, dt * 6));
        c.p.addScaledVector(c.v, dt);
        if (dist < 0.6) { this.coins.splice(i, 1); this.onCoinCollected(); continue; }
      }
    }
    for (const c of this.coins) {
      _q.setFromEuler(_e.set(Math.PI / 2, c.r, 0));
      _m.compose(c.p, _q, _s.set(1, 1, 1));
      this.cMesh.setMatrixAt(n++, _m);
    }
    this.cMesh.count = n; this.cMesh.instanceMatrix.needsUpdate = true;
    // гильзы
    n = 0;
    for (let i = this.casings.length - 1; i >= 0; i--) { const c = this.casings[i]; c.life -= dt; if (c.life <= 0) { this.casings.splice(i, 1); continue; } c.v.y -= 16 * dt; c.p.addScaledVector(c.v, dt); c.r.addScaledVector(c.w, dt); if (c.p.y < c.floor) { c.p.y = c.floor; c.v.y = Math.abs(c.v.y) * 0.35; c.v.x *= 0.5; c.v.z *= 0.5; c.w.multiplyScalar(0.5); } }
    for (const c of this.casings) { _q.setFromEuler(_e.set(c.r.x, c.r.y, 0)); const sc = Math.min(1, c.life * 3); _m.compose(c.p, _q, _s.set(sc, sc, sc)); this.kMesh.setMatrixAt(n++, _m); }
    this.kMesh.count = n; this.kMesh.instanceMatrix.needsUpdate = true;
    const pk = this.peak, v = this.vfx;
    pk.particles = Math.max(pk.particles, v.sparks.n); pk.debris = Math.max(pk.debris, this.debris.length); pk.smoke = Math.max(pk.smoke, v.smoke.n); pk.billows = pk.smoke; pk.shards = Math.max(pk.shards, ns);
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
  }

  // ================= слоистые эффекты =================
  billow(pos: THREE.Vector3, size: number, color: number, life = 1.3, vel?: THREE.Vector3, grow = 1.6) {
    const l = life * (0.8 + Math.random() * 0.4);
    if (vel) this.vfx.puff(pos.x, pos.y, pos.z, vel.x, vel.y, vel.z, l, size, color, 1, 0.85, grow);
    else this.vfx.puff(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 0.8, l, size, color, 1, 0.85, grow);
  }
  /** Клубящийся гриб дыма: кольцо у земли + поднимающаяся колонна. */
  smokeCloud(pos: THREE.Vector3, r: number, color = 0x6a6460, n = 7) {
    const x = pos.x, z = pos.z;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.random(); const d = r * (0.3 + Math.random() * 0.5); this.vfx.puff(x + Math.cos(a) * d, 0.25 + Math.random() * 0.3, z + Math.sin(a) * d, Math.cos(a) * r * 1.2, 0.4 + Math.random() * 0.6, Math.sin(a) * r * 1.2, (1.1 + Math.random() * 0.6) * (0.8 + Math.random() * 0.4), 0.28 + r * 0.16, color, 1, 0.85); }
    for (let i = 0; i < Math.ceil(n / 2); i++) this.vfx.puff(x + (Math.random() - 0.5) * 0.4, 0.5 + i * 0.35, z + (Math.random() - 0.5) * 0.4, 0, 1.6 + i * 0.5, 0, 1.5 + i * 0.2, 0.3 + r * 0.14, i === 0 ? 0x3a3434 : color, 1, 0.85);
  }
  /** Многослойный взрыв: оптическая вспышка → GLSL огненные шары с эрозией → ударная волна → искры/камни → клубы → ожог. */
  explosion(pos: THREE.Vector3, c1: number, c2 = 0xffffff, scale = 1, smokeColor = 0x5e5856) {
    this.peak.explosions++;
    const x = pos.x, y = Math.max(0.35, pos.y), z = pos.z, at = _at.set(x, y, z);
    this.vfx.flare(x, y, z, 0xffffff, 1.9 * scale, 0.1);
    this.vfx.flare(x, y, z, c1, 3.4 * scale, 0.22 + 0.05 * scale);
    this.vfx.fireball(x, y, z, 1.5 * scale, c1, c2, 0.5 + 0.12 * scale, 1.0 + scale * 0.4);
    if (scale >= 0.9) for (let i = 0; i < Math.min(3, Math.round(scale * 1.5)); i++) { const a = Math.random() * 6.28, d = 0.35 * scale; this.vfx.fireball(x + Math.cos(a) * d, y + 0.2 + Math.random() * 0.4 * scale, z + Math.sin(a) * d, (0.8 + Math.random() * 0.5) * scale, c1, c2, 0.55 + 0.15 * scale, 1.6 + scale * 0.5); }
    this.burst(at, c1, Math.round(12 * scale), 7 * scale, 0.09, 0.55, -9, 0.7);
    this.vfx.shock(x, z, c1, 1.6 * scale + 0.6, 0.35 + 0.08 * scale, 0, 0.08);
    if (scale >= 1) this.vfx.shock(x, z, 0xffffff, 2.4 * scale, 0.5, 0, 0.05);
    this.shatter(at, [0x5a4a3a, 0x7a6a58, c1], Math.round(3 * scale), 4 + 2 * scale, 0.14);
    this.smokeCloud(at, 0.6 * scale, smokeColor, Math.min(8, Math.round(2 + 3 * scale)));
    if (scale >= 0.9) this.decal(at, 0.75 * scale);
    if (scale >= 1.5) this.shake(Math.min(0.35, 0.06 * scale));
  }
  /** Морозная нова: кольцо с кристаллами, ледяные шипы из земли, иней и пар. */
  frostNova(pos: THREE.Vector3, r: number, color = 0x9fe8ff, spikes = 10) {
    this.peak.novas++;
    this.vfx.shock(pos.x, pos.z, color, r * 1.25, 0.7, 1, 0.06);
    this.vfx.shock(pos.x, pos.z, 0xffffff, r * 0.8, 0.45, 0, 0.05);
    this.iceSpikes(pos, r, spikes, color);
    this.vfx.flare(pos.x, 0.6, pos.z, 0xdff8ff, 2.2, 0.16);
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, sp = 2 + Math.random() * 3; this.vfx.spark(pos.x, 0.4, pos.z, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp, 0.6, 0.07, -3, 1.5, i % 2 ? 0xffffff : color); }
    for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; this.vfx.puff(pos.x + Math.cos(a) * r * 0.5, 0.25, pos.z + Math.sin(a) * r * 0.5, Math.cos(a) * 0.8, 0.5, Math.sin(a) * 0.8, 1.0, 0.3 + r * 0.08, 0xeaf8ff, 1, 0.6); }
  }
  /** Гранёные ледяные шипы, вырывающиеся из земли (центр + кольцо). */
  iceSpikes(pos: THREE.Vector3, r: number, n = 10, color = 0x9fe8ff) {
    this.vfx.spike(pos.x, pos.z, 1.1 + r * 0.25, 0.22, 0.08, 1.4, 0xdff8ff);
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + Math.random() * 0.5, d = r * (0.35 + Math.random() * 0.6); this.vfx.spike(pos.x + Math.cos(a) * d, pos.z + Math.sin(a) * d, 0.45 + Math.random() * 0.7 + r * 0.1, 0.1 + Math.random() * 0.1, 0.25 + Math.random() * 0.35, 1.0 + Math.random() * 0.6, color); }
  }
  /** Орбитальный удар: спиральный столб, ядро на земле, огненный шар и ударные волны. */
  orbital(from: THREE.Vector3, at: THREE.Vector3, c1: number, c2: number, scale = 1, frost = false) {
    this.peak.orbitals++;
    this.vfx.beam(from, at, c1, 1.0 * scale, 0.45, 2);
    this.vfx.beam(from, at, 0xffffff, 0.35 * scale, 0.36, 2);
    this.vfx.beam(from, at, c2, 0.6 * scale, 0.32, 0);
    this.vfx.shock(at.x, at.z, c1, 2.6 * scale, 0.6, 2, 0.06);
    this.vfx.flare(at.x, 0.8, at.z, c2, 4 * scale, 0.25);
    if (frost) this.frostNova(at, 1.6 * scale, c1, 8);
    else this.explosion(_s.set(at.x, 0.4, at.z), c1, c2, 1.2 * scale, 0x5a504c);
  }
  /** Стихийная кульминация смерти монстра: 5–8 крупных 3D-осколков + брызги + клуб дыма. */
  deathShatter(pos: THREE.Vector3, body: number[], el: DeathEl, size = 0.3, boss = false) {
    this.peak.deaths++;
    const n = boss ? 22 : 5 + Math.floor(Math.random() * 4);
    let cols = body, shard = false, smoke = 0x6e6a66, spark = body[0];
    switch (el) {
      case 'cryo': cols = [0xbff4ff, 0x7ad8ff, 0xffffff]; shard = true; smoke = 0xdff6ff; spark = 0xbff4ff; break;
      case 'pyro': cols = [0x2a1a14, 0x4a2a1a, 0xff6a1a]; smoke = 0x3a3030; spark = 0xff8a2a; break;
      case 'acid': cols = [0x5aff6a, 0x2ab84a, body[0]]; smoke = 0x6aa86a; spark = 0x8aff5a; break;
      case 'void': cols = [0x6a2aff, 0xc08aff, 0x1a0a3a]; shard = true; smoke = 0x4a2a6a; spark = 0xc08aff; break;
      case 'volt': cols = [body[0], 0x7ad0ff, 0x2a2a3a]; spark = 0xbff4ff; break;
      case 'plasma': cols = [0xff6bff, body[0], 0x3a1a4a]; shard = true; spark = 0xff9aff; break;
      case 'solar': cols = [0xffe27a, body[0], 0xffffff]; spark = 0xfff0a0; break;
    }
    for (let i = 0; i < n; i++) {
      if (this.debris.length >= this.D_CAP) this.debris.shift();
      const a = Math.random() * Math.PI * 2, f = (boss ? 7 : 4.5) * (0.5 + Math.random());
      this.debris.push({ p: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.6, (Math.random() - 0.5) * 0.5)), v: new THREE.Vector3(Math.cos(a) * f, 4 + Math.random() * 5, Math.sin(a) * f - 1.5), r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: new THREE.Vector3((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20), life: 1.4 + Math.random() * 0.9, size: size * (boss ? 2 : 1) * (0.7 + Math.random() * 0.8), color: _c.set(cols[i % cols.length]).clone(), shard: shard || (i % 3 === 0 && el !== '') });
    }
    if (el === 'acid') { for (let i = 0; i < 10; i++) this.vfx.spark(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 6, 3 + Math.random() * 4, (Math.random() - 0.5) * 6, 0.7, 0.13, -14, 2, 0x7aff4a); this.vfx.puddle(pos.x, pos.z, boss ? 2.2 : 0.8, 0x6aff3a, 2.2, 1); }
    if (el === 'pyro') { for (let i = 0; i < 10; i++) this.vfx.spark(pos.x, pos.y, pos.z, (Math.random() - 0.5) * 3, 2 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.9, 0.08, 1, 2, 0xff8a2a); this.vfx.fireball(pos.x, Math.max(0.5, pos.y), pos.z, boss ? 2.6 : 0.9, 0xff6a1a, 0xffd27a, 0.55, 1.4); }
    if (el === 'cryo') this.iceSpikes(pos, boss ? 2 : 0.6, boss ? 8 : 4, 0xbff4ff);
    if (el === 'volt') this.vfx.shock(pos.x, pos.z, 0x9fe0ff, boss ? 4 : 1.4, 0.35, 0, 0.06);
    this.burst(pos, spark, boss ? 40 : 12, boss ? 8 : 4.5, 0.11, 0.5, -6, 0.7);
    this.flash(pos, spark, boss ? 4 : 1.4, 0.12);
    this.smokeCloud(_s.copy(pos).setY(0.3), boss ? 1.6 : 0.45, smoke, boss ? 8 : 3);
  }
  /** Огненный/морозный конус из ствола. */
  cone(from: THREE.Vector3, dir: THREE.Vector3, c1: number, c2: number, len = 5, n = 18) {
    for (let i = 0; i < n; i++) {
      const sp = len * (1.4 + Math.random() * 1.2);
      _p.set(dir.x + (Math.random() - 0.5) * 0.45, dir.y + (Math.random() - 0.2) * 0.3, dir.z + (Math.random() - 0.5) * 0.45).normalize().multiplyScalar(sp);
      this.vfx.spark(from.x, from.y, from.z, _p.x, _p.y, _p.z, 0.35 + Math.random() * 0.2, 0.1 + Math.random() * 0.14, 1.5, 2, i % 3 === 0 ? c2 : c1);
    }
    const hot = c1 === 0xff7a1a || c1 === 0xff5a1a;
    if (hot) this.vfx.fireball(from.x + dir.x * 1.6, from.y + dir.y * 1.6, from.z + dir.z * 1.6, 0.7, c1, c2, 0.35, 0.8);
    for (let i = 0; i < 3; i++) { const d = 1 + i * 1.2; this.vfx.puff(from.x + dir.x * d, from.y + dir.y * d, from.z + dir.z * d, dir.x * 3, 0.8, dir.z * 3, 0.6 * (0.8 + Math.random() * 0.4), 0.18 + i * 0.06, hot ? 0x5a4a44 : 0xe6f6ff, 1, 0.75, 1.2); }
  }
  /** Сингулярность: частицы стягиваются к центру. */
  implode(pos: THREE.Vector3, color: number, r = 2.5, n = 26) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, d = r * (0.6 + Math.random() * 0.6); const py = 0.3 + Math.random() * 1.6; this.vfx.spark(pos.x + Math.cos(a) * d, py, pos.z + Math.sin(a) * d, -Math.cos(a) * d * 2.4, (0.9 - py) * 2, -Math.sin(a) * d * 2.4, 0.4, 0.09, 0, 2, color); }
    this.ring(pos, color, r * 1.2, 0.5);
  }
  /** Вспышка рождения гибрида: столб света, двойная волна, спираль частиц. */
  fusionBurst(pos: THREE.Vector3, c1: number, c2: number, legendary = false) {
    const k = legendary ? 1.6 : 1;
    const base = new THREE.Vector3(pos.x, 0, pos.z), top = new THREE.Vector3(pos.x, 9 * k, pos.z);
    this.vfx.beam(base, top, c1, 0.7 * k, 0.6, 2);
    this.vfx.beam(base, top, 0xffffff, 0.25 * k, 0.5, 0);
    this.vfx.flare(pos.x, 1.4, pos.z, 0xffffff, 4.5 * k, 0.3);
    this.vfx.flare(pos.x, 1.4, pos.z, c1, 6.5 * k, 0.45);
    this.ring(pos, c1, 4 * k, 0.6); this.ring(pos, c2, 2.6 * k, 0.5); this.ring(pos, 0xffffff, 6 * k, 0.8, 2);
    for (let i = 0; i < 36 * k; i++) { const a = i * 0.5, h = i * 0.06; this.vfx.spark(pos.x + Math.cos(a) * 0.9, 0.6 + h, pos.z + Math.sin(a) * 0.9, Math.cos(a + 1.6) * 3, 2.5, Math.sin(a + 1.6) * 3, 0.8, 0.12, -1, 2, i % 2 ? c1 : c2); }
    this.burst(new THREE.Vector3(pos.x, 1.4, pos.z), c2, Math.round(40 * k), 7, 0.15, 0.9, -4, 0.9);
    this.shake(legendary ? 0.45 : 0.25);
  }
  /** Волна по энергощиту при попадании. */
  shieldHit(obj: THREE.Object3D | undefined) { pulseShield(obj); }
}
