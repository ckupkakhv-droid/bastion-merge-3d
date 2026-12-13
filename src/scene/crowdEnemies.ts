import * as THREE from 'three';
import type { MonsterKind } from '../config';
import type { MonsterVisual } from './models';

/**
 * V7: процедурная «толпа» врагов — по мотивам crowd-режима threejs-procedural-animals.
 * Каждый архетип — ОДНА слитая геометрия с вершинными цветами и атрибутом aLimb
 * (тип конечности, фаза, высота «бедра», маска окраски). Анимация (бег паучьих лап,
 * шаги зверя, качание мантии, пульс плеч титана, взмахи крыльев) считается в вершинном
 * шейдере → 1 draw call на архетип, сколько бы врагов ни было на экране.
 * Игра продолжает двигать «прокси»-объекты (root/body), а мы копируем их матрицы в InstancedMesh.
 */
import { rankIndex, RANK_COLOR, RANK_EYE, eyeIntensity, STAGES } from '../enemies';
type Arch = 'spider' | 'beast' | 'guard' | 'golem' | 'berserk' | 'shaman' | 'titan' | 'bat' | 'goblin' | 'matryoshka' | 'beetle' | 'brood' | 'bomber' | 'blinker' | 'runecaster' | 'wyvern';
const ARCH_OF: Partial<Record<MonsterKind, Arch>> = { slime: 'spider', brute: 'beast', shield: 'guard', golem: 'golem', berserk: 'berserk', shaman: 'shaman', titan: 'titan', flyer: 'bat', goblin: 'goblin', matryoshka: 'matryoshka', shellshed: 'beetle', brood: 'brood', mite: 'spider', bomber: 'bomber', blinker: 'blinker', caster: 'runecaster', raider: 'wyvern' };
const MAX = 96;
export const CROWD_TIME = { value: 0 };

// ---------- конструктор геометрии ----------
const L_STATIC = 0, L_LEG = 1, L_ROBE = 2, L_PULSE = 3, L_FLOAT = 4, L_WING = 5, L_SHIELD = 6, L_SHELL = 7;
interface PartOpt { p?: [number, number, number]; s?: [number, number, number]; r?: [number, number, number]; glow?: number; mask?: number; limb?: number; ph?: number; hip?: number; eye?: number }
class GB {
  parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  add(src: THREE.BufferGeometry, col: number, o: PartOpt = {}) {
    let g = src.index ? src.toNonIndexed() : src.clone();
    for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a);
    const [x, y, z] = o.p || [0, 0, 0]; let [sx, sy, sz] = o.s || [1, 1, 1]; if (o.eye === 1) { sx *= 1.3; sy *= 1.3; sz *= 1.3; } const [rx, ry, rz] = o.r || [0, 0, 0];
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this.m);
    const n = g.attributes.position.count; const c = new THREE.Color(col);
    const ca = new Float32Array(n * 3), la = new Float32Array(n * 4), ga = new Float32Array(n), ea = new Float32Array(n);
    for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; la[i * 4] = o.limb || 0; la[i * 4 + 1] = o.ph || 0; la[i * 4 + 2] = o.hip ?? 1; la[i * 4 + 3] = o.mask || 0; ga[i] = (o.glow || 0) + (o.eye || 0) * 10; ea[i] = o.eye || 0; }
    g.setAttribute('color', new THREE.BufferAttribute(ca, 3)); g.setAttribute('aLimb', new THREE.BufferAttribute(la, 4)); g.setAttribute('aGlow', new THREE.BufferAttribute(ga, 1)); g.setAttribute('aEye', new THREE.BufferAttribute(ea, 1));
    this.parts.push(g); return this;
  }
  /** Цилиндр-сегмент между двумя точками (конечности). */
  seg(a: [number, number, number], b: [number, number, number], r: number, col: number, o: PartOpt = {}, sides = 6) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b); const len = va.distanceTo(vb);
    let g: THREE.BufferGeometry = new THREE.CylinderGeometry(r * 0.75, r, len, sides);
    const mid = va.clone().add(vb).multiplyScalar(0.5); const dir = vb.clone().sub(va).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
    this.add(g, col, { ...o, p: undefined, s: undefined, r: undefined }); return this;
  }
  /** V19: скруглённая деталь вместо бруска — капсула вдоль самой длинной оси. */
  rb(col: number, o: PartOpt = {}) { const [x, y, z] = (o.s || [1, 1, 1]).map(Math.abs); return this.add(PILL[x >= y && x >= z ? 'x' : z >= y ? 'z' : 'y'], col, o); }
  build(): THREE.BufferGeometry {
    const out = new THREE.BufferGeometry(); let n = 0; for (const g of this.parts) n += g.attributes.position.count;
    for (const [name, size] of [['position', 3], ['color', 3], ['aLimb', 4], ['aGlow', 1], ['aEye', 1]] as const) {
      const arr = new Float32Array(n * size); let off = 0;
      for (const g of this.parts) { const a = g.attributes[name].array as Float32Array; arr.set(a, off); off += a.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    out.computeVertexNormals(); out.computeBoundingSphere(); return out;
  }
}
const SPH = new THREE.IcosahedronGeometry(1, 1), SPH2 = new THREE.IcosahedronGeometry(1, 2);
// V19: никаких кубов — скруглённые капсулы по длинной оси (габарит 1×1×1) и точёные торсы
function pill(axis: 'x' | 'y' | 'z'): THREE.BufferGeometry { const g = new THREE.CapsuleGeometry(0.5, 0.5, 2, 8); g.scale(1, 1 / 1.5, 1); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); return g; }
const PILL = { x: pill('x'), y: pill('y'), z: pill('z') };
const lathe = (pts: [number, number][], seg = 10) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
const BARREL = lathe([[0, -0.5], [0.36, -0.48], [0.5, -0.22], [0.5, 0.14], [0.42, 0.4], [0.22, 0.5], [0, 0.5]]);
const TORSO = lathe([[0, -0.5], [0.3, -0.48], [0.34, -0.22], [0.47, 0.14], [0.5, 0.34], [0.36, 0.48], [0, 0.5]]);
const CYL12 = new THREE.CylinderGeometry(1, 1, 1, 12);
const CONE = new THREE.ConeGeometry(1, 1, 6), CONE4 = new THREE.ConeGeometry(1, 1, 4), OCT = new THREE.OctahedronGeometry(1, 0), DOD = new THREE.DodecahedronGeometry(1, 0);
const CYL6 = new THREE.CylinderGeometry(1, 1, 1, 6);

// ---------- архетипы ----------
function spider(): THREE.BufferGeometry { // Гигантский паук
  const b = new GB(); const shell = 0xd8d8d8, dark = 0x2a2226, leg = 0x3a3036;
  b.add(SPH2, shell, { p: [0, 0.62, 0.32], s: [0.5, 0.42, 0.6], mask: 1 });
  b.add(SPH, dark, { p: [0, 0.82, 0.42], s: [0.3, 0.12, 0.38] });
  for (let i = 0; i < 3; i++) b.add(OCT, 0xffe08a, { p: [0, 0.98 - i * 0.02, 0.18 + i * 0.2], s: [0.05, 0.1, 0.05], glow: 0.5 });
  b.add(SPH, shell, { p: [0, 0.55, -0.22], s: [0.32, 0.27, 0.34], mask: 1 });
  for (const [x, y, s] of [[-0.1, 0.66, 0.07], [0.1, 0.66, 0.07], [-0.2, 0.6, 0.045], [0.2, 0.6, 0.045], [-0.05, 0.74, 0.04], [0.05, 0.74, 0.04]] as const) b.add(SPH, 0xff3a2a, { p: [x, y, -0.5], s: [s, s, s], glow: 1.4, eye: 1 });
  for (const sx of [-1, 1]) b.add(CONE, 0xf0e8d0, { p: [sx * 0.09, 0.36, -0.5], s: [0.04, 0.2, 0.04], r: [Math.PI, 0, sx * 0.3] });
  for (const sx of [-1, 1]) for (let j = 0; j < 4; j++) {
    const z = -0.32 + j * 0.24; const ph = ((j + (sx > 0 ? 1 : 0)) % 2) * Math.PI + j * 0.4;
    const hip: [number, number, number] = [sx * 0.24, 0.6, z], knee: [number, number, number] = [sx * 0.7, 0.95, z * 1.35], foot: [number, number, number] = [sx * 1.0, 0.0, z * 1.8];
    b.seg(hip, knee, 0.06, leg, { limb: L_LEG, ph, hip: 1.0 }); b.seg(knee, foot, 0.05, leg, { limb: L_LEG, ph, hip: 1.0 });
    b.add(SPH, 0xc8b070, { p: knee, s: [0.07, 0.07, 0.07], limb: L_LEG, ph, hip: 1.0 });
  }
  for (const sx of [-1, 1]) {
    b.seg([sx * 0.08, 0.5, -0.5], [sx * 0.17, 0.32, -0.64], 0.04, 0xf2ead2);
    b.seg([sx * 0.17, 0.32, -0.64], [sx * 0.07, 0.2, -0.6], 0.028, 0xf2ead2);
    b.add(SPH, 0xd8201e, { p: [sx * 0.2, 0.86, 0.28], s: [0.075, 0.05, 0.075] });
    b.add(SPH, 0xd8201e, { p: [sx * 0.24, 0.74, 0.52], s: [0.06, 0.05, 0.06] });
    for (let j = 0; j < 4; j++) {
      const z = -0.32 + j * 0.24; const ph = ((j + (sx > 0 ? 1 : 0)) % 2) * Math.PI + j * 0.4;
      b.add(CONE4, 0x1a1418, { p: [sx * 1.0, 0.07, z * 1.8], s: [0.04, 0.16, 0.04], limb: L_LEG, ph, hip: 1.0 });
    }
  }
  b.add(OCT, 0xd8201e, { p: [0, 1.03, 0.2], s: [0.1, 0.045, 0.16] });
  b.add(OCT, 0xd8201e, { p: [0, 1.02, 0.5], s: [0.08, 0.045, 0.13] });
  return b.build();
}
function beast(): THREE.BufferGeometry { // Рогатый хищный зверь
  const b = new GB(); const fur = 0xe0d8d0, dark = 0x3a2a20, horn = 0xf4ead2;
  b.add(SPH2, fur, { p: [0, 1.0, 0.1], s: [0.55, 0.5, 0.8], mask: 1 });
  b.add(SPH, fur, { p: [0, 1.15, -0.45], s: [0.5, 0.52, 0.45], mask: 1 });
  b.add(SPH2, fur, { p: [0, 1.25, -0.9], s: [0.24, 0.22, 0.25], mask: 1 });
  b.rb(dark, { p: [0, 1.12, -1.15], s: [0.3, 0.22, 0.25] });
  for (const sx of [-1, 1]) {
    b.add(CONE, horn, { p: [sx * 0.24, 1.6, -0.82], s: [0.08, 0.45, 0.08], r: [-0.4, 0, -sx * 0.55] });
    b.add(CONE, horn, { p: [sx * 0.38, 1.85, -0.72], s: [0.05, 0.22, 0.05], r: [-0.9, 0, -sx * 1.0] });
    b.add(SPH, 0xffd23a, { p: [sx * 0.13, 1.33, -1.1], s: [0.06, 0.05, 0.03], glow: 1.6, eye: 1 });
    b.add(CONE4, 0xffffff, { p: [sx * 0.08, 0.98, -1.25], s: [0.03, 0.1, 0.03], r: [Math.PI, 0, 0] });
    b.add(SPH, 0x5a5f6a, { p: [sx * 0.42, 1.28, -0.35], s: [0.22, 0.16, 0.24] });
  }
  for (let i = 0; i < 5; i++) b.add(CONE4, 0x5a2a20, { p: [0, 1.52 - i * 0.03, -0.4 + i * 0.22], s: [0.06, 0.22 - i * 0.02, 0.06], r: [0.3, 0, 0] });
  for (const [sx, sz, ph] of [[-1, -0.45, 0], [1, -0.45, Math.PI], [-1, 0.55, Math.PI], [1, 0.55, 0]] as const) {
    b.seg([sx * 0.32, 0.95, sz], [sx * 0.36, 0.45, sz + 0.08], 0.15, fur, { limb: L_LEG, ph, hip: 1.0, mask: 1 });
    b.seg([sx * 0.36, 0.45, sz + 0.08], [sx * 0.36, 0.08, sz - 0.04], 0.1, dark, { limb: L_LEG, ph, hip: 1.0 });
    b.rb(dark, { p: [sx * 0.36, 0.05, sz - 0.1], s: [0.18, 0.1, 0.24], limb: L_LEG, ph, hip: 1.0 });
  }
  b.seg([0, 1.05, 0.85], [0, 1.4, 1.35], 0.07, fur, { limb: L_ROBE, hip: 1.6, mask: 1 });
  for (const sx of [-1, 1]) {
    b.add(CONE4, 0xc8c8cc, { p: [sx * 0.46, 1.46, -0.35], s: [0.06, 0.2, 0.06], r: [0, 0, -sx * 0.35] });
    for (let i = 0; i < 3; i++) b.add(SPH, 0xe8e0c8, { p: [sx * (0.5 + i * 0.05), 1.34 + i * 0.03, -0.5 + i * 0.1], s: [0.035, 0.035, 0.035] });
  }
  b.add(SPH, 0x5a606c, { p: [0, 1.46, -0.92], s: [0.26, 0.15, 0.26] });
  b.rb(0xc83a2a, { p: [0, 1.58, -0.9], s: [0.05, 0.14, 0.32] });
  b.add(CYL6, 0x4a2a18, { p: [0, 0.98, 0.1], s: [0.5, 0.06, 0.62] });
  b.rb(0xffd34a, { p: [0, 0.98, -0.5], s: [0.1, 0.09, 0.03] });
  return b.build();
}
function guard(shield: boolean): THREE.BufferGeometry { // Панцирный голем-щитоносец / каменный голем
  const b = new GB(); const stone = shield ? 0xd0d4dc : 0x9a9fa8, armor = 0x6a7480, glowC = shield ? 0x5ae0ff : 0x5affff;
  b.add(BARREL, stone, { p: [0, 1.0, 0], s: [1.0, 0.9, 0.7], mask: 1 });
  b.add(DOD, stone, { p: [0, 1.0, 0.05], s: [0.62, 0.55, 0.45], mask: 1 });
  b.add(SPH2, armor, { p: [0, 1.62, -0.02], s: [0.27, 0.23, 0.26] });
  b.rb(glowC, { p: [0, 1.64, -0.26], s: [0.32, 0.07, 0.02], glow: 1.5, eye: 1 });
  for (const sx of [-1, 1]) {
    b.add(DOD, armor, { p: [sx * 0.68, 1.42, 0], s: [0.42, 0.34, 0.42], limb: L_PULSE, hip: 1.2, ph: sx });
    b.add(CONE4, 0xd0d4dc, { p: [sx * 0.78, 1.78, 0], s: [0.08, 0.26, 0.08], limb: L_PULSE, hip: 1.2 });
    b.rb(stone, { p: [sx * 0.68, 0.95, -0.1], s: [0.3, 0.75, 0.32], mask: 1 });
    b.rb(armor, { p: [sx * 0.68, 0.52, -0.16], s: [0.36, 0.26, 0.38] });
    const ph = sx > 0 ? 0 : Math.PI;
    b.rb(stone, { p: [sx * 0.28, 0.32, 0], s: [0.34, 0.58, 0.4], limb: L_LEG, ph, hip: 0.7, mask: 1 });
    b.rb(armor, { p: [sx * 0.28, 0.06, -0.06], s: [0.4, 0.14, 0.5], limb: L_LEG, ph, hip: 0.7 });
  }
  if (shield) {
    b.add(CYL6, 0x3a4a6a, { p: [0, 0.95, -0.62], s: [0.62, 0.08, 0.7], r: [Math.PI / 2, 0, Math.PI / 6], limb: L_SHIELD });
    b.add(CYL6, 0x2a8aff, { p: [0, 0.95, -0.67], s: [0.52, 0.04, 0.6], r: [Math.PI / 2, 0, Math.PI / 6], glow: 0.9, limb: L_SHIELD });
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(CYL6, 0x9ff0ff, { p: [Math.cos(a) * 0.27, 0.95 + Math.sin(a) * 0.27, -0.7], s: [0.12, 0.02, 0.12], r: [Math.PI / 2, 0, Math.PI / 6], glow: 1.4, limb: L_SHIELD }); }
    b.add(OCT, 0xffffff, { p: [0, 0.95, -0.72], s: [0.12, 0.16, 0.05], glow: 1.8, limb: L_SHIELD });
    b.add(CYL12, 0x3a4a6a, { p: [0, 0.42, -0.64], s: [0.2, 0.08, 0.2], r: [Math.PI / 2, 0, 0], limb: L_SHIELD });
    b.add(CYL12, 0x2a8aff, { p: [0, 0.42, -0.69], s: [0.15, 0.04, 0.15], r: [Math.PI / 2, 0, 0], glow: 0.8, limb: L_SHIELD });
    b.add(SPH, 0xffd34a, { p: [0, 0.95, -0.76], s: [0.1, 0.1, 0.05], glow: 0.5, limb: L_SHIELD });
  } else {
    for (let i = 0; i < 3; i++) b.add(OCT, 0x5affff, { p: [(i - 1) * 0.3, 1.6 + (i % 2) * 0.18, 0.38], s: [0.11, 0.32, 0.11], r: [-0.4, 0, (i - 1) * 0.3], glow: 1.2, limb: L_PULSE, hip: 1.5 });
    b.add(SPH, 0x5affff, { p: [0, 1.05, -0.36], s: [0.11, 0.11, 0.04], glow: 1.5 });
  }
  b.add(CONE4, 0xd02a2a, { p: [0, 2.0, -0.02], s: [0.07, 0.3, 0.26] });
  for (const sx of [-1, 1]) {
    b.add(CONE, 0xf1e8d0, { p: [sx * 0.3, 1.9, -0.02], s: [0.07, 0.32, 0.07], r: [0, 0, -sx * 0.55] });
    for (let i = 0; i < 3; i++) b.add(SPH, 0xe8e0c8, { p: [sx * (0.5 + i * 0.12), 1.36 + i * 0.03, -0.22], s: [0.04, 0.04, 0.04], limb: L_PULSE, hip: 1.2, ph: sx });
  }
  return b.build();
}
function berserk(): THREE.BufferGeometry { // Огненный рогатый берсерк
  const b = new GB(); const skin = 0xc83a2a, dark = 0x2a1a14, horn = 0x3a2a24;
  const lean: [number, number, number] = [0.32, 0, 0];
  b.add(TORSO, skin, { p: [0, 0.85, 0.02], s: [0.5, 0.55, 0.38], r: lean });
  b.add(SPH2, skin, { p: [0, 1.2, -0.12], s: [0.33, 0.17, 0.22], r: lean });
  b.add(DOD, skin, { p: [0, 1.42, -0.32], s: [0.22, 0.22, 0.22] });
  b.rb(dark, { p: [0, 1.33, -0.5], s: [0.2, 0.06, 0.06] });
  for (const sx of [-1, 1]) {
    b.add(SPH, 0xffa020, { p: [sx * 0.09, 1.46, -0.5], s: [0.05, 0.035, 0.03], glow: 2, eye: 1 });
    b.add(CONE, horn, { p: [sx * 0.22, 1.62, -0.3], s: [0.07, 0.36, 0.07], r: [-0.5, 0, -sx * 0.7] });
    b.add(CONE4, 0xff7a1a, { p: [sx * 0.36, 1.78, -0.44], s: [0.04, 0.14, 0.04], r: [-0.9, 0, -sx * 1.0], glow: 1.8 });
    b.seg([sx * 0.36, 1.22, -0.12], [sx * 0.42, 0.85, -0.5], 0.1, skin, { limb: L_LEG, ph: sx > 0 ? Math.PI : 0, hip: 1.6 });
    b.add(CONE4, 0xd8d8d8, { p: [sx * 0.42, 0.75, -0.75], s: [0.05, 0.45, 0.05], r: [-1.3, 0, 0] });
    const ph = sx > 0 ? 0 : Math.PI;
    b.seg([sx * 0.15, 0.6, 0.05], [sx * 0.17, 0.0, -0.05], 0.1, dark, { limb: L_LEG, ph, hip: 0.75 });
  }
  for (let i = 0; i < 4; i++) b.add(CONE4, 0xff7a1a, { p: [(i - 1.5) * 0.09, 1.5, -0.1 + i * 0.06], s: [0.05, 0.22, 0.05], r: [0.5, 0, 0], glow: 1.6, limb: L_PULSE, hip: 1.5 });
  for (const sx of [-1, 1]) {
    const ph = sx > 0 ? Math.PI : 0;
    b.seg([sx * 0.42, 0.72, -0.5], [sx * 0.5, 1.45, -0.78], 0.035, 0x5a3a20, { limb: L_LEG, ph, hip: 1.6 });
    b.add(CYL12, 0xc8ccd6, { p: [sx * 0.5, 1.45, -0.9], s: [0.16, 0.07, 0.16], r: [0, 0, Math.PI / 2], limb: L_LEG, ph, hip: 1.6 });
    b.add(CYL12, 0xeef2fa, { p: [sx * 0.5, 1.45, -0.97], s: [0.15, 0.035, 0.15], r: [0, 0, Math.PI / 2], glow: 0.35, limb: L_LEG, ph, hip: 1.6 });
    b.add(CONE4, 0x8a909c, { p: [sx * 0.5, 1.7, -0.8], s: [0.04, 0.16, 0.04], limb: L_LEG, ph, hip: 1.6 });
  }
  b.add(CYL6, 0x5a606e, { p: [0, 1.46, -0.3], s: [0.25, 0.05, 0.25] });
  b.add(SPH, 0xffd34a, { p: [0, 1.5, -0.55], s: [0.04, 0.04, 0.03] });
  return b.build();
}
function shaman(): THREE.BufferGeometry { // Рунный шаман
  const b = new GB(); const robe = 0xb0a0d0, dark = 0x1a1424, wood = 0x6a4a2a;
  b.add(CONE, robe, { p: [0, 0.62, 0], s: [0.5, 1.25, 0.5], mask: 0.85, limb: L_ROBE, hip: 1.2 });
  b.add(CYL6, 0xffd34a, { p: [0, 0.18, 0], s: [0.46, 0.05, 0.46], limb: L_ROBE, hip: 1.2 });
  b.add(SPH, robe, { p: [0, 1.36, 0.02], s: [0.3, 0.3, 0.3], mask: 0.85 });
  b.add(CONE, robe, { p: [0, 1.72, 0.08], s: [0.26, 0.5, 0.26], r: [0.25, 0, 0], mask: 0.85 });
  b.add(SPH, dark, { p: [0, 1.32, -0.14], s: [0.2, 0.2, 0.12] });
  for (const sx of [-1, 1]) b.add(SPH, 0x5aff8a, { p: [sx * 0.08, 1.35, -0.25], s: [0.045, 0.045, 0.03], glow: 2.2, eye: 1 });
  b.seg([0.45, 0.15, -0.1], [0.45, 1.75, -0.1], 0.035, wood, { limb: L_FLOAT, hip: 0 });
  b.add(OCT, 0x5aff8a, { p: [0.45, 1.88, -0.1], s: [0.15, 0.2, 0.15], glow: 2.2, limb: L_FLOAT });
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; b.add(OCT, 0x9affc0, { p: [Math.cos(a) * 0.65, 1.1 + i * 0.12, Math.sin(a) * 0.65], s: [0.07, 0.1, 0.07], glow: 1.6, limb: L_FLOAT, ph: i * 2 }); }
  b.add(CONE, 0x3a2a5a, { p: [0, 2.2, 0.12], s: [0.16, 0.4, 0.16], r: [0.45, 0, 0] });
  b.add(CYL6, 0x3a2a5a, { p: [0, 1.5, 0.02], s: [0.4, 0.035, 0.4] });
  b.add(CYL6, 0xffd34a, { p: [0, 1.56, 0.02], s: [0.27, 0.04, 0.27] });
  b.add(SPH, 0xffd34a, { p: [0, 1.58, -0.2], s: [0.05, 0.05, 0.03], glow: 0.6 });
  b.add(CYL6, 0x5aff8a, { p: [0.45, 1.88, -0.1], s: [0.32, 0.016, 0.32], glow: 1.6, limb: L_FLOAT });
  b.add(SPH, 0xc8ffd8, { p: [0.45, 1.88, -0.1], s: [0.1, 0.1, 0.1], glow: 2.6, limb: L_FLOAT });
  for (let i = 0; i < 3; i++) b.add(CONE4, 0x4a3a2a, { p: [0.45 + (i - 1) * 0.08, 1.7 - Math.abs(i - 1) * 0.04, -0.1], s: [0.025, 0.12, 0.025], r: [0, 0, (i - 1) * 0.5], limb: L_FLOAT });
  return b.build();
}
function titan(): THREE.BufferGeometry { // Кристаллический титан
  const b = new GB(); const rock = 0xc8ccd6, metal = 0x5a606e;
  b.add(DOD, rock, { p: [0, 1.3, 0], s: [0.85, 0.75, 0.62], mask: 1 });
  b.add(SPH2, metal, { p: [0, 1.25, -0.46], s: [0.62, 0.5, 0.14] });
  b.add(SPH2, metal, { p: [0, 2.05, -0.05], s: [0.34, 0.26, 0.32] });
  b.rb(0xff4a2a, { p: [0, 2.07, -0.35], s: [0.42, 0.08, 0.03], glow: 1.8, eye: 1 });
  for (const sx of [-1, 1]) {
    b.add(DOD, metal, { p: [sx * 1.0, 1.75, 0], s: [0.5, 0.42, 0.55], limb: L_PULSE, hip: 1.6, ph: sx });
    for (let i = 0; i < 3; i++) b.add(OCT, sx > 0 ? 0x7ae8ff : 0xd07aff, { p: [sx * (0.85 + i * 0.16), 2.15 + i * 0.08, 0.05], s: [0.08, 0.32 - i * 0.05, 0.08], r: [0, 0, -sx * 0.4], glow: 1.3, limb: L_PULSE, hip: 1.6 });
    b.rb(rock, { p: [sx * 1.05, 1.05, -0.05], s: [0.4, 0.85, 0.46], mask: 1, limb: L_ROBE, hip: 1.6, ph: sx });
    b.add(DOD, metal, { p: [sx * 1.08, 0.5, -0.12], s: [0.36, 0.3, 0.36], limb: L_ROBE, hip: 1.6, ph: sx });
    const ph = sx > 0 ? 0 : Math.PI;
    b.rb(rock, { p: [sx * 0.42, 0.38, 0], s: [0.46, 0.7, 0.54], mask: 1, limb: L_LEG, ph, hip: 0.8 });
    b.rb(metal, { p: [sx * 0.42, 0.07, -0.06], s: [0.52, 0.14, 0.66], limb: L_LEG, ph, hip: 0.8 });
  }
  for (let i = 0; i < 5; i++) b.add(OCT, i % 2 ? 0xd07aff : 0x7ae8ff, { p: [(i - 2) * 0.22, 1.85 + Math.abs(i - 2) * -0.1, 0.45], s: [0.12, 0.5 - Math.abs(i - 2) * 0.1, 0.12], r: [-0.5, 0, (i - 2) * 0.25], glow: 1.2, limb: L_PULSE, hip: 1.6 });
  return b.build();
}
function bat(): THREE.BufferGeometry { // Летун
  const b = new GB(); const body = 0xd8d0e0, wing = 0xc8b8d8;
  b.add(SPH2, body, { s: [0.42, 0.38, 0.45], mask: 1 });
  for (const sx of [-1, 1]) {
    b.rb(wing, { p: [sx * 0.75, 0.05, 0.05], s: [0.9, 0.04, 0.5], r: [0, 0, sx * 0.12], mask: 0.9, limb: L_WING, ph: sx > 0 ? 0 : Math.PI * 0 });
    b.rb(wing, { p: [sx * 1.25, 0.12, 0.2], s: [0.4, 0.03, 0.3], r: [0, sx * 0.4, 0], mask: 0.9, limb: L_WING });
    b.add(CONE4, 0x2a1a2a, { p: [sx * 0.18, 0.42, 0], s: [0.07, 0.3, 0.07], r: [0, 0, -sx * 0.3] });
    b.add(SPH, 0xfff07a, { p: [sx * 0.14, 0.08, -0.36], s: [0.08, 0.08, 0.05], glow: 1.8, eye: 1 });
  }
  b.add(CONE, body, { p: [0, -0.05, 0.55], s: [0.1, 0.5, 0.1], r: [Math.PI / 2, 0, 0], mask: 1 });
  return b.build();
}
function goblin(): THREE.BufferGeometry { // Золотой гоблин
  const b = new GB(); const g = 0xffcc33;
  b.add(SPH, g, { p: [0, 0.6, 0], s: [0.34, 0.38, 0.32], glow: 0.25 });
  b.add(SPH, g, { p: [0, 1.02, -0.04], s: [0.25, 0.23, 0.25], glow: 0.25 });
  for (const sx of [-1, 1]) {
    b.add(CONE4, g, { p: [sx * 0.32, 1.06, 0], s: [0.07, 0.3, 0.07], r: [0, 0, -sx * 1.2], glow: 0.25 });
    b.add(SPH, 0xfff0a0, { p: [sx * 0.09, 1.05, -0.24], s: [0.05, 0.05, 0.03], glow: 1.4, eye: 1 });
    b.seg([sx * 0.13, 0.4, 0], [sx * 0.15, 0.0, -0.03], 0.07, 0x8a5a2a, { limb: L_LEG, ph: sx > 0 ? 0 : Math.PI, hip: 0.5 });
  }
  b.add(SPH, 0x8a5a2a, { p: [0, 0.7, 0.36], s: [0.3, 0.3, 0.3], limb: L_ROBE, hip: 1.2 });
  for (const sx of [-1, 1]) {
    b.add(CONE4, g, { p: [sx * 0.42, 1.2, 0], s: [0.05, 0.28, 0.05], r: [0, 0, -sx * 1.45], glow: 0.25 });
  }
  b.add(CYL6, 0x5a3418, { p: [0, 0.47, 0], s: [0.36, 0.06, 0.34] });
  b.rb(0xfff0a0, { p: [0, 0.47, -0.33], s: [0.1, 0.08, 0.03], glow: 0.7 });
  b.seg([0.36, 0.5, -0.12], [0.62, 1.12, -0.34], 0.055, 0x6a4a2a, { limb: L_LEG, ph: Math.PI, hip: 0.8 });
  b.add(SPH, 0x5a3a20, { p: [0.64, 1.18, -0.36], s: [0.14, 0.14, 0.14], limb: L_LEG, ph: Math.PI, hip: 0.8 });
  for (let i = 0; i < 4; i++) { const a = i * 1.57; b.add(CONE4, 0xc8c8cc, { p: [0.64 + Math.cos(a) * 0.13, 1.18 + Math.sin(a) * 0.12, -0.36], s: [0.03, 0.1, 0.03], r: [0, 0, Math.atan2(-Math.cos(a), Math.sin(a))], limb: L_LEG, ph: Math.PI, hip: 0.8 }); }
  b.rb(0x8a5a2a, { p: [0, 0.34, -0.3], s: [0.22, 0.26, 0.04], limb: L_ROBE, hip: 0.6 });
  return b.build();
}
function matryoshka(): THREE.BufferGeometry { // Матрёшка: расписная деревянная кукла-голем
  const b = new GB(); const dress = 0xfff0e8, skin = 0xffdcb4, gold = 0xffc83a, white = 0xfffaf0;
  b.add(SPH2, dress, { p: [0, 0.72, 0], s: [0.62, 0.74, 0.58], mask: 1 });
  b.add(SPH2, dress, { p: [0, 1.2, 0], s: [0.5, 0.5, 0.46], mask: 1 });
  b.add(CYL6, gold, { p: [0, 0.06, 0], s: [0.5, 0.07, 0.47] });
  b.add(CYL6, gold, { p: [0, 0.98, 0], s: [0.6, 0.05, 0.56] });
  b.add(CYL6, 0xe83a4a, { p: [0, 1.04, 0], s: [0.58, 0.03, 0.54] });
  b.add(SPH2, white, { p: [0, 0.68, -0.5], s: [0.3, 0.4, 0.12] });
  for (const [x, y, c] of [[-0.09, 0.84, 0xff4a5a], [0.1, 0.7, 0xffd34a], [0, 0.54, 0x4a9aff]] as const) b.add(SPH, c, { p: [x, y, -0.6], s: [0.06, 0.06, 0.04] });
  for (let i = 0; i < 7; i++) { const a = (i / 6) * Math.PI; b.add(SPH, gold, { p: [Math.cos(a) * 0.58, 0.42 + (i % 2) * 0.2, -Math.sin(a) * 0.52], s: [0.05, 0.05, 0.05] }); }
  b.add(SPH2, 0xd8c0b8, { p: [0, 1.66, 0.06], s: [0.5, 0.44, 0.44], mask: 1 });
  b.add(SPH, skin, { p: [0, 1.5, -0.36], s: [0.3, 0.3, 0.1] });
  for (const sx of [-1, 1]) { b.add(SPH, 0x40ffd8, { p: [sx * 0.12, 1.54, -0.44], s: [0.065, 0.075, 0.04], glow: 2, eye: 1 }); b.add(SPH, 0xff8aa0, { p: [sx * 0.2, 1.42, -0.43], s: [0.05, 0.04, 0.02] }); }
  b.add(SPH, 0x6a2a2a, { p: [0, 1.38, -0.45], s: [0.05, 0.025, 0.02] });
  b.add(CONE, gold, { p: [0, 2.12, 0.06], s: [0.09, 0.2, 0.09] });
  b.add(CYL6, gold, { p: [0, 1.4, 0.04], s: [0.44, 0.03, 0.4] });
  b.add(SPH2, 0xe83a4a, { p: [0, 1.76, 0.1], s: [0.54, 0.4, 0.5] });
  for (let i = 0; i < 6; i++) { const a = (i - 2.5) * 0.42; b.add(SPH, white, { p: [Math.sin(a) * 0.5, 1.88 + Math.cos(a * 1.4) * 0.12, -0.12 - Math.cos(a) * 0.14 + 0.2], s: [0.05, 0.05, 0.04] }); }
  b.add(SPH, 0xff9ab0, { p: [0.24, 1.84, -0.28], s: [0.08, 0.08, 0.04] });
  b.add(SPH, gold, { p: [0.24, 1.84, -0.31], s: [0.035, 0.035, 0.03] });
  b.add(CYL6, 0xffc83a, { p: [0, 1.34, 0], s: [0.4, 0.05, 0.36] });
  b.add(CYL6, 0x2a6ae8, { p: [0, 0.78, 0], s: [0.64, 0.035, 0.6] });
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; b.add(SPH, i % 3 === 0 ? 0xe83a4a : i % 3 === 1 ? 0xffd34a : 0x3a8aff, { p: [Math.cos(a) * 0.645, 0.54, Math.sin(a) * 0.6], s: [0.05, 0.05, 0.05] }); }
  return b.build();
}
function beetle(): THREE.BufferGeometry { // Панцирник: бронированный жук со сбрасываемым панцирем
  const b = new GB(); const flesh = 0xffa860, shell = 0xc8ccd6, dark = 0x3a3a44, bone = 0xf4ead2;
  b.add(SPH2, flesh, { p: [0, 0.55, 0.05], s: [0.5, 0.34, 0.72], mask: 0.5 });
  b.add(SPH2, shell, { p: [0, 0.55, -0.78], s: [0.36, 0.3, 0.34], mask: 1 });
  for (const sx of [-1, 1]) {
    b.add(CONE4, bone, { p: [sx * 0.15, 0.42, -1.08], s: [0.05, 0.3, 0.05], r: [-1.3, 0, sx * 0.4] });
    b.add(SPH, 0xffcc40, { p: [sx * 0.15, 0.66, -1.0], s: [0.06, 0.06, 0.04], glow: 1.6, eye: 1 });
    b.add(CONE, bone, { p: [sx * 0.2, 0.9, -0.82], s: [0.04, 0.22, 0.04], r: [-0.5, 0, -sx * 0.5] });
  }
  b.add(SPH2, shell, { p: [0, 0.8, 0.1], s: [0.74, 0.54, 1.0], mask: 1, limb: L_SHELL });
  b.rb(dark, { p: [0, 1.31, 0.1], s: [0.07, 0.05, 1.5], limb: L_SHELL });
  for (let i = 0; i < 5; i++) b.add(CONE4, bone, { p: [0, 1.27 - Math.abs(i - 2) * 0.05, -0.5 + i * 0.28], s: [0.09, 0.26, 0.09], limb: L_SHELL });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) b.add(CONE4, bone, { p: [sx * (0.62 - i * 0.03), 0.95, -0.35 + i * 0.4], s: [0.07, 0.24, 0.07], r: [0, 0, -sx * 1.1], limb: L_SHELL });
  for (const sx of [-1, 1]) for (let j = 0; j < 3; j++) {
    const z = -0.35 + j * 0.42; const ph = ((j + (sx > 0 ? 1 : 0)) % 2) * Math.PI + j * 0.3;
    b.seg([sx * 0.36, 0.5, z], [sx * 0.8, 0.45, z + 0.04], 0.07, dark, { limb: L_LEG, ph, hip: 0.9 }); b.seg([sx * 0.8, 0.45, z + 0.04], [sx * 0.98, 0.0, z + 0.1], 0.06, dark, { limb: L_LEG, ph, hip: 0.9 });
  }
  for (let i = 0; i < 4; i++) b.add(SPH2, i % 2 ? 0xe2e6ee : 0xaeb4c2, { p: [0, 0.88 + (i % 2) * 0.03, -0.45 + i * 0.4], s: [0.72 - i * 0.02, 0.5, 0.26], limb: L_SHELL });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) b.rb(0x2a2a34, { p: [sx * 0.2, 1.3 - i * 0.02, -0.15 + i * 0.35], s: [0.03, 0.04, 0.3], r: [0, sx * (0.5 - i * 0.3), 0], eye: 2, limb: L_SHELL });
  b.rb(0x2a2a34, { p: [0, 1.32, -0.5], s: [0.5, 0.03, 0.03], eye: 2, limb: L_SHELL });
  b.rb(0x2a2a34, { p: [0, 1.32, 0.35], s: [0.4, 0.03, 0.03], r: [0, 0.4, 0], eye: 2, limb: L_SHELL });
  return b.build();
}
function brood(): THREE.BufferGeometry { // Матка роя: пульсирующий носитель выводка
  const b = new GB(); const chit = 0xd8d0b8, dark = 0x3a2a30;
  b.add(SPH2, chit, { p: [0, 0.95, 0.55], s: [0.8, 0.7, 1.0], mask: 1, limb: L_PULSE, hip: 0.95 });
  for (let i = 0; i < 6; i++) { const a = i * 1.05; b.add(SPH, 0xb6ff5a, { p: [Math.cos(a) * 0.52, 1.28 + (i % 2) * 0.05, 0.55 + Math.sin(a) * 0.7], s: [0.17, 0.17, 0.17], glow: 0.9, limb: L_PULSE, hip: 0.95 }); }
  b.add(SPH2, chit, { p: [0, 0.9, -0.3], s: [0.42, 0.38, 0.46], mask: 1 });
  b.add(SPH2, chit, { p: [0, 0.95, -0.78], s: [0.32, 0.28, 0.3], mask: 1 });
  for (const sx of [-1, 1]) {
    b.add(SPH, 0xff40a0, { p: [sx * 0.12, 1.03, -1.03], s: [0.06, 0.06, 0.04], glow: 1.6, eye: 1 });
    b.add(SPH, 0xff40a0, { p: [sx * 0.2, 0.9, -0.98], s: [0.045, 0.045, 0.03], glow: 1.6, eye: 1 });
    b.add(CONE4, dark, { p: [sx * 0.1, 0.74, -1.05], s: [0.04, 0.22, 0.04], r: [-1.3, 0, sx * 0.35] });
    b.seg([sx * 0.1, 1.15, -0.95], [sx * 0.3, 1.62, -1.25], 0.025, dark, { limb: L_FLOAT, hip: 0 });
  }
  for (const sx of [-1, 1]) for (let j = 0; j < 3; j++) {
    const z = -0.35 + j * 0.32; const ph = ((j + (sx > 0 ? 1 : 0)) % 2) * Math.PI + j * 0.4;
    b.seg([sx * 0.3, 0.8, z], [sx * 0.78, 1.05, z * 1.25], 0.06, dark, { limb: L_LEG, ph, hip: 1.0 }); b.seg([sx * 0.78, 1.05, z * 1.25], [sx * 1.05, 0.0, z * 1.6], 0.05, dark, { limb: L_LEG, ph, hip: 1.0 });
  }
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; b.add(CONE4, 0x2a1a24, { p: [Math.cos(a) * 0.2, 1.2, -0.78 + Math.sin(a) * 0.18], s: [0.035, 0.22, 0.035], r: [Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45] }); b.add(SPH, 0xff40a0, { p: [Math.cos(a) * 0.26, 1.34, -0.78 + Math.sin(a) * 0.24], s: [0.025, 0.025, 0.025], glow: 1.8 }); }
  b.add(SPH2, 0xb6ff5a, { p: [0, 0.95, 1.2], s: [0.46, 0.4, 0.5], glow: 0.9, limb: L_PULSE, hip: 0.95 });
  b.add(SPH, 0xeaff9a, { p: [0, 1.0, 1.45], s: [0.2, 0.18, 0.2], glow: 1.5, limb: L_PULSE, hip: 0.95 });
  return b.build();
}
function bomber(): THREE.BufferGeometry { // Подрывник: гоблин-сапёр с огромной бомбой
  const b = new GB(); const skin = 0x9ad050, cloth = 0x7a4a2a, iron = 0x2c3038, band = 0xb08a4a;
  b.add(SPH, skin, { p: [0, 0.62, 0], s: [0.3, 0.34, 0.28], mask: 1 });
  b.add(SPH, skin, { p: [0, 1.0, -0.04], s: [0.25, 0.23, 0.24], mask: 1 });
  b.add(CYL6, 0xd02a2a, { p: [0, 1.14, -0.02], s: [0.26, 0.05, 0.24] });
  b.add(CYL6, 0x4a2a18, { p: [0, 0.5, 0], s: [0.33, 0.05, 0.3] });
  for (let i = 0; i < 3; i++) { b.add(CYL6, 0xe03a2a, { p: [(i - 1) * 0.1, 0.44, -0.3], s: [0.035, 0.16, 0.035] }); b.add(SPH, 0xfff0c0, { p: [(i - 1) * 0.1, 0.6, -0.3], s: [0.02, 0.02, 0.02] }); }
  for (const sx of [-1, 1]) {
    b.add(CONE4, skin, { p: [sx * 0.3, 1.06, 0], s: [0.06, 0.34, 0.06], r: [0, 0, -sx * 1.25], mask: 1 });
    b.add(SPH, 0xffe040, { p: [sx * 0.09, 1.05, -0.22], s: [0.055, 0.055, 0.03], glow: 1.8, eye: 1 });
    b.add(CYL6, 0x8a6a2a, { p: [sx * 0.09, 1.06, -0.2], s: [0.09, 0.02, 0.09], r: [Math.PI / 2, 0, 0] });
    b.seg([sx * 0.12, 0.42, 0], [sx * 0.14, 0.0, -0.03], 0.07, cloth, { limb: L_LEG, ph: sx > 0 ? 0 : Math.PI, hip: 0.5 });
    b.rb(0x3a2a1a, { p: [sx * 0.14, 0.03, -0.1], s: [0.12, 0.07, 0.2], limb: L_LEG, ph: sx > 0 ? 0 : Math.PI, hip: 0.5 });
    b.seg([sx * 0.24, 0.78, 0], [sx * 0.34, 1.4, -0.1], 0.065, skin, { mask: 1 });
    b.add(SPH, skin, { p: [sx * 0.34, 1.42, -0.1], s: [0.09, 0.09, 0.09], mask: 1 });
  }
  b.add(SPH2, iron, { p: [0, 1.78, -0.1], s: [0.46, 0.46, 0.46] });
  b.add(CYL6, band, { p: [0, 1.78, -0.1], s: [0.475, 0.06, 0.475] });
  b.add(CYL6, band, { p: [0, 1.95, -0.1], s: [0.4, 0.05, 0.4] });
  b.add(CYL6, band, { p: [0, 1.61, -0.1], s: [0.4, 0.05, 0.4] });
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; b.add(SPH, 0xe6d29a, { p: [Math.cos(a) * 0.485, 1.78, -0.1 + Math.sin(a) * 0.485], s: [0.03, 0.03, 0.03] }); }
  b.add(SPH, 0xe8e0d0, { p: [0, 1.82, -0.54], s: [0.11, 0.12, 0.03] });
  for (const sx of [-1, 1]) b.add(SPH, 0x1a1a1e, { p: [sx * 0.04, 1.83, -0.57], s: [0.025, 0.03, 0.02] });
  b.rb(0x1a1a1e, { p: [0, 1.74, -0.57], s: [0.05, 0.03, 0.02] });
  b.add(CYL6, band, { p: [0, 2.25, -0.1], s: [0.11, 0.07, 0.11] });
  b.seg([0, 2.28, -0.1], [0.1, 2.46, -0.14], 0.02, 0x8a7a5a);
  b.add(OCT, 0xffd03a, { p: [0.1, 2.5, -0.14], s: [0.09, 0.1, 0.09], glow: 2.6, limb: L_FLOAT });
  b.add(OCT, 0xff7a1a, { p: [0.16, 2.6, -0.12], s: [0.06, 0.08, 0.06], glow: 2.2, limb: L_FLOAT, ph: 2 });
  return b.build();
}
function blinker(): THREE.BufferGeometry { // Мерцающий сталкер: кристаллический капюшонник
  const b = new GB(); const robe = 0x3a2a6a, cy = 0x7ae8ff, vi = 0xb08aff;
  b.add(CONE, robe, { p: [0, 0.7, 0], s: [0.42, 1.4, 0.42], mask: 0.85, limb: L_ROBE, hip: 1.3 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(OCT, cy, { p: [Math.cos(a) * 0.38, 0.1, Math.sin(a) * 0.38], s: [0.06, 0.17, 0.06], glow: 1.2, limb: L_ROBE, hip: 1.3 }); }
  b.add(OCT, cy, { p: [0, 1.0, -0.2], s: [0.1, 0.17, 0.06], glow: 2.2 });
  b.add(SPH, 0x2a1f4a, { p: [0, 1.52, 0], s: [0.24, 0.26, 0.24], mask: 0.85 });
  b.add(CONE, robe, { p: [0, 1.9, 0.1], s: [0.19, 0.46, 0.19], r: [0.4, 0, 0], mask: 0.85 });
  b.add(SPH, 0x0a0814, { p: [0, 1.5, -0.14], s: [0.17, 0.19, 0.1] });
  for (const sx of [-1, 1]) {
    b.add(SPH, cy, { p: [sx * 0.07, 1.52, -0.22], s: [0.06, 0.025, 0.03], glow: 2.4, eye: 1 });
    b.add(OCT, vi, { p: [sx * 0.34, 1.35, 0], s: [0.1, 0.28, 0.1], r: [0, 0, -sx * 0.4], glow: 1.2 });
    b.add(OCT, vi, { p: [sx * 0.15, 1.8, -0.04], s: [0.05, 0.24, 0.05], r: [0, 0, -sx * 0.35], glow: 1.5 });
    b.seg([sx * 0.28, 1.25, 0], [sx * 0.45, 0.8, -0.25], 0.04, robe);
    b.add(OCT, cy, { p: [sx * 0.47, 0.7, -0.3], s: [0.05, 0.3, 0.05], r: [-0.5, 0, 0], glow: 1.5 });
  }
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; b.add(OCT, 0xc09aff, { p: [Math.cos(a) * 0.7, 1.0 + i * 0.15, Math.sin(a) * 0.7], s: [0.07, 0.14, 0.07], glow: 1.8, limb: L_FLOAT, ph: i * 1.7 }); }
  return b.build();
}

function runecaster(): THREE.BufferGeometry { // V15: Рунный жрец — мантия, золотой гребень и парящий рунный тотем
  const b = new GB(); const robe = 0xf1e9d6, teal = 0x1fb4d2, gold = 0xffc83a, dark = 0x0f1a26;
  b.add(CONE, robe, { p: [0, 0.7, 0], s: [0.56, 1.4, 0.56], mask: 0.3, limb: L_ROBE, hip: 1.4 });
  b.add(CYL6, gold, { p: [0, 0.1, 0], s: [0.55, 0.05, 0.55], limb: L_ROBE, hip: 1.4 });
  b.add(CYL6, teal, { p: [0, 0.2, 0], s: [0.5, 0.03, 0.5], glow: 0.5, limb: L_ROBE, hip: 1.4 });
  b.add(CYL6, teal, { p: [0, 0.78, 0], s: [0.27, 0.05, 0.27], glow: 0.6 });
  b.rb(gold, { p: [0, 0.62, -0.26], s: [0.1, 0.5, 0.03], glow: 0.4 });
  for (const sx of [-1, 1]) b.add(SPH, gold, { p: [sx * 0.29, 1.2, 0], s: [0.15, 0.1, 0.15] });
  b.add(SPH, robe, { p: [0, 1.5, 0.02], s: [0.25, 0.26, 0.25], mask: 0.3 });
  b.add(SPH, dark, { p: [0, 1.47, -0.15], s: [0.17, 0.17, 0.1] });
  for (const sx of [-1, 1]) b.add(SPH, 0x7affff, { p: [sx * 0.07, 1.49, -0.24], s: [0.045, 0.03, 0.03], glow: 2.4, eye: 1 });
  b.add(CYL6, gold, { p: [0, 1.7, 0.02], s: [0.28, 0.045, 0.28], glow: 0.3 });
  for (let i = -2; i <= 2; i++) b.add(CONE4, gold, { p: [i * 0.12, 1.98 - Math.abs(i) * 0.07, 0.06], s: [0.055, 0.44 - Math.abs(i) * 0.05, 0.055], r: [0.12, 0, -i * 0.3], glow: 0.5 });
  b.add(OCT, 0x7affff, { p: [0, 1.74, -0.25], s: [0.05, 0.09, 0.04], glow: 2.4 });
  for (const sx of [-1, 1]) {
    b.seg([sx * 0.3, 1.18, 0], [sx * 0.44, 1.32, -0.44], 0.055, robe, { mask: 0.3 });
    b.add(SPH, gold, { p: [sx * 0.45, 1.34, -0.47], s: [0.09, 0.09, 0.09], glow: 0.7 });
  }
  b.add(OCT, 0x7affff, { p: [0, 1.66, -0.8], s: [0.2, 0.34, 0.2], glow: 2.3, limb: L_FLOAT });
  b.add(SPH, 0xeaffff, { p: [0, 1.66, -0.8], s: [0.09, 0.09, 0.09], glow: 2.9, limb: L_FLOAT });
  b.add(CYL6, gold, { p: [0, 1.66, -0.8], s: [0.4, 0.014, 0.4], glow: 1.3, limb: L_FLOAT });
  b.add(OCT, gold, { p: [0, 2.03, -0.8], s: [0.07, 0.12, 0.07], glow: 1.4, limb: L_FLOAT, ph: 1.3 });
  b.add(OCT, gold, { p: [0, 1.29, -0.8], s: [0.07, 0.12, 0.07], r: [Math.PI, 0, 0], glow: 1.4, limb: L_FLOAT, ph: 2.6 });
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; b.rb(teal, { p: [Math.cos(a) * 0.5, 1.66 + (i % 2) * 0.12, -0.8 + Math.sin(a) * 0.5], s: [0.09, 0.14, 0.02], r: [0, -a, 0], glow: 1.7, limb: L_FLOAT, ph: i * 1.6 }); }
  return b.build();
}
function wyvern(): THREE.BufferGeometry { // V15: Крылатый налётчик — каменный виверн-горгулья
  const b = new GB(); const stone = 0x8a78b0, memb = 0xc2506e, bone = 0x2a2030, horn = 0xf2ead2;
  b.add(SPH2, stone, { p: [0, 0, 0.05], s: [0.34, 0.29, 0.56], mask: 1 });
  b.add(SPH, stone, { p: [0, -0.03, -0.28], s: [0.3, 0.27, 0.3], mask: 1 });
  b.add(SPH, 0xe8dcc0, { p: [0, -0.16, -0.18], s: [0.2, 0.1, 0.34], mask: 0.3 });
  b.add(SPH, stone, { p: [0, 0.17, -0.46], s: [0.15, 0.16, 0.22], mask: 1 });
  b.add(SPH, stone, { p: [0, 0.28, -0.68], s: [0.2, 0.17, 0.24], mask: 1 });
  b.add(CONE, stone, { p: [0, 0.24, -0.9], s: [0.11, 0.22, 0.11], r: [-Math.PI / 2, 0, 0], mask: 1 });
  for (const sx of [-1, 1]) {
    b.add(CONE4, horn, { p: [sx * 0.13, 0.48, -0.6], s: [0.05, 0.34, 0.05], r: [0.85, 0, -sx * 0.3] });
    b.add(CONE4, horn, { p: [sx * 0.07, 0.17, -0.97], s: [0.02, 0.07, 0.02], r: [Math.PI, 0, 0] });
    b.add(SPH, 0xff6a2a, { p: [sx * 0.1, 0.33, -0.82], s: [0.05, 0.04, 0.035], glow: 2.2, eye: 1 });
    b.seg([sx * 0.2, 0.12, -0.05], [sx * 0.95, 0.5, 0.0], 0.05, bone, { limb: L_WING });
    b.seg([sx * 0.95, 0.5, 0.0], [sx * 1.95, 0.2, -0.12], 0.04, bone, { limb: L_WING });
    b.seg([sx * 0.95, 0.5, 0.0], [sx * 1.85, 0.12, 0.75], 0.03, bone, { limb: L_WING });
    b.seg([sx * 0.95, 0.5, 0.0], [sx * 1.25, 0.08, 0.95], 0.03, bone, { limb: L_WING });
    b.rb(memb, { p: [sx * 0.9, 0.2, 0.36], s: [1.35, 0.025, 0.85], r: [0, 0, sx * 0.1], mask: 0.25, limb: L_WING });
    b.rb(memb, { p: [sx * 1.62, 0.1, 0.36], s: [0.75, 0.02, 0.8], r: [0, sx * 0.22, 0], mask: 0.25, limb: L_WING });
    b.add(CONE4, horn, { p: [sx * 0.95, 0.58, -0.02], s: [0.04, 0.16, 0.04], limb: L_WING });
    b.seg([sx * 0.16, -0.14, 0.15], [sx * 0.2, -0.42, -0.02], 0.055, stone);
    for (let j = -1; j <= 1; j++) b.add(CONE4, horn, { p: [sx * 0.2 + j * 0.05, -0.5, -0.1], s: [0.025, 0.12, 0.025], r: [Math.PI + 0.4, 0, j * 0.3] });
  }
  b.add(OCT, 0xff6a2a, { p: [0, -0.04, -0.5], s: [0.06, 0.1, 0.05], glow: 1.8 });
  for (let i = 0; i < 4; i++) b.add(CONE4, horn, { p: [0, 0.3 - i * 0.015, -0.12 + i * 0.2], s: [0.04, 0.15 - i * 0.015, 0.04], mask: 0.1 });
  b.seg([0, 0, 0.45], [0, -0.06, 0.95], 0.1, 0x7a6aa0);
  b.seg([0, -0.06, 0.95], [0, 0.04, 1.4], 0.065, 0x7a6aa0);
  b.add(OCT, horn, { p: [0, 0.05, 1.55], s: [0.13, 0.035, 0.22], glow: 0.3 });
  return b.build();
}
const BUILD: Record<Arch, () => THREE.BufferGeometry> = { matryoshka, beetle, brood, bomber, blinker, runecaster, wyvern, spider, beast, guard: () => guard(true), golem: () => guard(false), berserk, shaman, titan, bat, goblin };

// ---------- материал с вершинной анимацией ----------
function crowdMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15, flatShading: true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = CROWD_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n#define iS2 vec4(iB.w, iB.w, iA.w, 0.0)\nattribute vec4 aLimb; attribute float aGlow; attribute vec4 iA; attribute vec4 iB; attribute vec4 iEye; attribute vec3 iTint; attribute vec3 iFlash; attribute vec4 iS; uniform float uTime; varying float vGlow; varying vec3 vFlash; varying vec3 vEyeC; varying vec4 vS; varying vec4 vS2; varying vec3 vOP; varying float vSeed; varying float vStyle;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nfloat eyeF = floor(aGlow * 0.1 + 0.01); vColor.rgb *= mix(vec3(1.0), iTint, aLimb.w); vGlow = aGlow - eyeF * 10.0; vFlash = iFlash; vEyeC = vec3(0.0); vS = iS; vS2 = iS2; vOP = position; vSeed = iA.z; vStyle = iB.x;\nif (eyeF > 0.5 && eyeF < 1.5 && iEye.a > 0.0) { vColor.rgb = iEye.rgb; vGlow = 1.0; vEyeC = iEye.rgb * iEye.a * (0.85 + 0.15 * sin(uTime * 5.0 + iA.z)); }\nif (eyeF > 1.5) { vColor.rgb = mix(vec3(0.16, 0.14, 0.17), vec3(1.0, 0.55, 0.15), iS2.y); vGlow = iS2.y * 1.7; }')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float ph = iA.x; float lt = aLimb.x; float lp = aLimb.y; float hip = aLimb.z;
        if (lt > 0.5 && lt < 1.5) { float w = clamp((hip - position.y) / max(hip, 0.01), 0.0, 1.0); float a = ph * 1.6 + lp; transformed.z += sin(a) * 0.32 * w; transformed.y += max(0.0, -cos(a)) * 0.14 * w; }
        else if (lt > 1.5 && lt < 2.5) { float w = clamp(hip - position.y, 0.0, 2.0); transformed.x += sin(ph * 1.2 + position.y * 2.0 + lp) * 0.07 * w; transformed.z += cos(ph * 1.2 + lp) * 0.04 * w; }
        else if (lt > 2.5 && lt < 3.5) { vec3 c = vec3(0.0, hip, 0.0); transformed = c + (transformed - c) * (1.0 + 0.07 * sin(uTime * 3.2 + iA.z + lp)); }
        else if (lt > 3.5 && lt < 4.5) { transformed.y += sin(uTime * 2.2 + iA.z + lp) * 0.12; }
        else if (lt > 4.5 && lt < 5.5) { transformed.y += sin(ph * 3.0 + lp) * abs(position.x) * 0.55; }
        else if (lt > 5.5 && lt < 6.5) { transformed *= iA.y; }
        if (iB.x < 0.5) {
          if (lt < 0.5 || lt > 1.5) {
            float gait = iB.z; float ga = ph * 1.6; float ht = clamp(position.y, 0.0, 2.2);
            transformed.y += abs(cos(ga)) * 0.045 * gait * min(1.0, position.y);
            transformed.z -= ht * (0.05 + 0.025 * sin(ga * 2.0)) * gait;
            transformed.x += sin(ga) * 0.035 * ht * gait;
          }
        } else {
          float hp2 = ph * 1.5; float sq = sin(hp2);
          transformed.x += sin(hp2 - 0.6) * 0.07 * position.y;
          transformed.y *= 1.0 + sq * 0.08; transformed.xz *= 1.0 - sq * 0.05;
        }
        if (lt > 6.5) { transformed *= (1.0 - iB.y); }
        float hh = clamp(position.y, 0.0, 2.4);
        if (iS.x > 0.02) { transformed.x += sin(uTime * 46.0 + position.y * 9.0 + iA.z) * 0.03 * iS.x * (0.35 + hh * 0.3); transformed.z += sin(uTime * 39.0 + position.x * 7.0) * 0.015 * iS.x; }
        if (iS.w > 0.02) { transformed.x += sin(uTime * 12.0 + iA.z) * 0.13 * iS.w * hh * 0.5; transformed.z += (0.16 + 0.08 * sin(uTime * 8.0 + iA.z)) * iS.w * hh * 0.5; transformed.y -= 0.04 * iS.w * hh * 0.3; }
        if (iS2.z > 0.01) { transformed.z += iS2.z * 0.34 * hh * 0.5; transformed.y *= 1.0 - iS2.z * 0.07; transformed.xz *= 1.0 + iS2.z * 0.06; }
        if (iS2.x > 0.02) { transformed.x += sin(uTime * 70.0 + position.y * 12.0) * 0.045 * iS2.x; }
      }`)
    ;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying float vGlow; varying vec3 vFlash; varying vec3 vEyeC; varying vec4 vS; varying vec4 vS2; varying vec3 vOP; varying float vSeed; varying float vStyle; uniform float uTime;
      float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vnoise(vec3 x) { vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= (1.0 - 0.6 * clamp(vGlow, 0.0, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.95, 1.35) + vec3(0.03, 0.12, 0.2), vS.x * 0.72);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 1.25, 0.4) + vec3(0.0, 0.07, 0.0), vS.z * 0.68);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 0.7, 0.45), vS.y * 0.5);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      { float rn = vnoise(vOP * 11.0); roughnessFactor = clamp(roughnessFactor * (0.78 + 0.5 * rn), 0.05, 1.0); roughnessFactor = mix(roughnessFactor, 0.2, vStyle * 0.8); roughnessFactor = mix(roughnessFactor, 0.12, vS.x * 0.6); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        float hN = vnoise(vOP * 7.0) * 0.6 + vnoise(vOP * 19.0) * 0.4;
        vec3 bx = dFdx(-vViewPosition); vec3 by = dFdy(-vViewPosition);
        vec3 r1 = cross(by, normal); vec3 r2 = cross(normal, bx);
        float det = dot(bx, r1);
        vec3 grad = sign(det) * (dFdx(hN) * r1 + dFdy(hN) * r2) * 0.018;
        normal = normalize(abs(det) * normal - grad);
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vColor.rgb * vGlow + vEyeC;
      { float rimF = 1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0); totalEmissiveRadiance += vFlash * (0.45 + 1.15 * rimF * rimF); }
      float fk = 0.5 + 0.5 * sin(uTime * 17.0 + vSeed * 3.0 + vOP.y * 7.0) * (0.6 + 0.4 * sin(uTime * 29.0 + vOP.x * 9.0));
      totalEmissiveRadiance += vec3(1.0, 0.36, 0.06) * vS.y * (0.35 + 0.65 * fk) * (0.55 + 0.45 * smoothstep(0.0, 1.8, vOP.y));
      totalEmissiveRadiance += vec3(0.2, 0.62, 1.0) * vS.x * 0.22 + vec3(0.14, 0.5, 0.08) * vS.z * (0.2 + 0.15 * sin(uTime * 6.0 + vSeed));
      totalEmissiveRadiance += vec3(0.45, 0.8, 1.0) * vS2.x * (0.4 + 0.6 * sin(uTime * 55.0 + vOP.y * 10.0));
      totalEmissiveRadiance += vec3(1.0, 0.85, 0.35) * vS.w * 0.12 * (0.5 + 0.5 * sin(uTime * 14.0));`);
  };
  m.customProgramCacheKey = () => 'crowd-v18';
  return m;
}

// ---------- пул ----------
interface Entry { st: number[]; eye: THREE.Color; eyeI: number; style: number; gait: number; arch: Arch; root: THREE.Object3D; body: THREE.Object3D; flash: THREE.MeshStandardMaterial; tint: THREE.Color; shield?: THREE.Object3D; seen: boolean; age: number; seed: number; champ?: boolean }
interface Pool { iS: THREE.InstancedBufferAttribute; iB: THREE.InstancedBufferAttribute; iEye: THREE.InstancedBufferAttribute; mesh: THREE.InstancedMesh; iA: THREE.InstancedBufferAttribute; iTint: THREE.InstancedBufferAttribute; iFlash: THREE.InstancedBufferAttribute }
let scene: THREE.Scene | null = null;
const pools = new Map<Arch, Pool>();
const entries: Entry[] = [];
const shadows: { m: THREE.Mesh; seen: boolean; age: number }[] = [];
let blob: THREE.InstancedMesh | null = null;
let mat: THREE.MeshStandardMaterial | null = null;

export function initCrowd(s: THREE.Scene, blobGeo: THREE.BufferGeometry, blobMat: THREE.Material) {
  scene = s; mat = crowdMaterial();
  blob = new THREE.InstancedMesh(blobGeo, blobMat, 160); blob.count = 0; blob.frustumCulled = false; blob.renderOrder = 1; s.add(blob);
}
function pool(a: Arch): Pool {
  let p = pools.get(a); if (p) return p;
  const geo = BUILD[a]();
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), iTint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3), iFlash = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  const iB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), iEye = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  const iS = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  for (const at of [iA, iTint, iFlash, iB, iEye, iS]) at.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iS', iS); geo.setAttribute('iB', iB); geo.setAttribute('iEye', iEye); geo.setAttribute('iA', iA); geo.setAttribute('iTint', iTint); geo.setAttribute('iFlash', iFlash);
  const mesh = new THREE.InstancedMesh(geo, mat!, MAX); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; // тень — общий инстансный «блоб» mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'crowd-' + a; scene!.add(mesh);
  p = { mesh, iA, iTint, iFlash, iB, iEye, iS }; pools.set(a, p); return p;
}
export function isCrowdKind(k: MonsterKind) { return !!ARCH_OF[k] && !!scene; }

/** Прокси-визуал врага: пустые root/body, которые двигает игра; рисует их пул. */
export function makeCrowdMonster(kind: MonsterKind, palette: number[], opt?: { rank: number; stage: number; elite: boolean; champ?: boolean }): MonsterVisual {
  const arch = ARCH_OF[kind]!;
  pool(arch);
  const rank = opt?.rank ?? 0, stage = opt?.stage ?? 0, elite = !!opt?.elite, champ = !!opt?.champ;
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  if (kind === 'flyer') body.position.y = 1.5; else if (kind === 'raider') body.position.y = 1.15;
  const flash = new THREE.MeshStandardMaterial();
  const tintHex = kind === 'slime' || kind === 'shaman' || kind === 'brood' || kind === 'bomber' || kind === 'caster' ? palette[0] : kind === 'brute' || kind === 'shield' || kind === 'flyer' || kind === 'raider' || kind === 'matryoshka' ? palette[1] : kind === 'golem' || kind === 'titan' || kind === 'shellshed' || kind === 'mite' || kind === 'blinker' ? palette[2] : 0xffffff;
  const tint = new THREE.Color(tintHex).lerp(new THREE.Color(0xffffff), 0.12);
  const ri = rankIndex(rank);
  if (ri > 0) tint.lerp(new THREE.Color(RANK_COLOR[ri]), 0.72);
  if (kind === 'matryoshka') { if (stage === 4) tint.lerp(new THREE.Color(0xffc83a), 0.6); else if (stage > 0 && stage < 3) tint.lerp(new THREE.Color(0xffffff), (3 - stage) * 0.14); }
  if (kind === 'mite') tint.lerp(new THREE.Color(0xff8a3a), 0.5);
  if (champ) tint.lerp(new THREE.Color(0xff7a5a), 0.22);
  const special = kind === 'matryoshka' || kind === 'shellshed' || kind === 'brood' || kind === 'mite' || kind === 'bomber' || kind === 'blinker' || kind === 'caster' || kind === 'raider';
  const eye = new THREE.Color(); let eyeI = 0;
  if (ri > 0 || elite || special || champ) {
    eye.set(ri > 0 ? RANK_EYE[ri] : kind === 'matryoshka' ? 0x40ffd8 : kind === 'shellshed' ? 0xffcc40 : kind === 'brood' ? 0xff40a0 : kind === 'mite' ? 0xff6a3a : kind === 'bomber' ? 0xffe040 : kind === 'blinker' ? 0x7ae8ff : kind === 'caster' ? 0x7affff : kind === 'raider' ? 0xff6a2a : 0xffb02a);
    eyeI = eyeIntensity(rank + (elite ? 1 : 0)) * (kind === 'mite' ? 0.8 : 1);
  }
  if (champ) { eyeI = Math.max(eyeI, 3.4); eye.set(0xff2a1a); }
  let shield: THREE.Object3D | undefined, ring: THREE.Object3D | undefined;
  if (kind === 'shield') { shield = new THREE.Object3D(); shield.position.set(0, 0.95, -0.65); body.add(shield); }
  if (kind === 'shaman') {
    const rg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: 0x5aff8a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    rg.rotation.x = -Math.PI / 2; rg.position.y = 0.06; root.add(rg); ring = rg;
  }
  void STAGES;
  entries.push({ st: [0, 0, 0, 0], arch, root, body, flash, tint, shield, seen: false, age: 0, seed: Math.random() * 6.28, eye, eyeI, champ, style: kind === 'matryoshka' ? 1 : 0, gait: kind === 'flyer' || kind === 'raider' ? 0.2 : kind === 'mite' ? 1.4 : kind === 'bomber' ? 1.5 : kind === 'blinker' ? 0.4 : 1 });
  return { root, body, flashMats: [flash], shield, ring };
}
export function crowdShadow(m: THREE.Mesh) { if (!blob) return; m.visible = false; shadows.push({ m, seen: false, age: 0 }); }

const counts = new Map<Arch, number>();
/** Вызывается раз в кадр перед рендером. */
export function crowdSync(t: number) {
  if (!scene) return;
  CROWD_TIME.value = t;
  counts.clear();
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.root.parent) e.seen = true; else { e.age++; if (e.seen || e.age > 240) entries.splice(i, 1); continue; }
    const p = pools.get(e.arch)!; const n = counts.get(e.arch) || 0; if (n >= MAX) continue;
    e.root.updateMatrixWorld(true);
    p.mesh.setMatrixAt(n, e.body.matrixWorld);
    const ph = (e.root.userData.ph as number | undefined) ?? t * 4 + e.seed;
    p.iA.setXYZW(n, ph, e.shield ? (e.shield.visible ? 1 : 0) : 1, e.seed, ((e.root.userData.st2 as number[] | undefined) || [0, 0, 0])[2]);
    p.iTint.setXYZ(n, e.tint.r, e.tint.g, e.tint.b);
    p.iB.setXYZW(n, e.style, (e.root.userData.shed as number) || 0, e.gait, ((e.root.userData.st2 as number[] | undefined) || [0, 0, 0])[e.arch === 'blinker' ? 0 : 1]);
    if (e.champ) { const kq = 0.5 + 0.5 * Math.sin(t * 3.2 + e.seed); p.iEye.setXYZW(n, 1, 0.12 + 0.62 * kq, 0.1 + 0.1 * kq, 3.6 + 1.2 * Math.sin(t * 7 + e.seed)); } else if (e.root.userData.rage) p.iEye.setXYZW(n, 1, 0.12, 0.08, 3.4); else if (e.eyeI > 0) p.iEye.setXYZW(n, e.eye.r, e.eye.g, e.eye.b, e.eyeI); else p.iEye.setXYZW(n, 0, 0, 0, 0);
    const ud = e.root.userData; const tg = ud.st as number[] | undefined;
    for (let q = 0; q < 4; q++) e.st[q] += ((tg ? tg[q] : 0) - e.st[q]) * 0.35;
    p.iS.setXYZW(n, e.st[0], e.st[1], e.st[2], e.st[3]);
    
    const f = e.flash.emissive; p.iFlash.setXYZ(n, f.r * 0.8, f.g * 0.8, f.b * 0.8);
    counts.set(e.arch, n + 1);
  }
  for (const [a, p] of pools) {
    const n = counts.get(a) || 0; p.mesh.count = n; p.mesh.visible = n > 0;
    if (n) { p.mesh.instanceMatrix.needsUpdate = true; p.iA.needsUpdate = true; p.iTint.needsUpdate = true; p.iFlash.needsUpdate = true; p.iB.needsUpdate = true; p.iEye.needsUpdate = true; p.iS.needsUpdate = true; }
  }
  if (blob) {
    let n = 0;
    for (let i = shadows.length - 1; i >= 0; i--) {
      const s = shadows[i];
      if (s.m.parent) s.seen = true; else { s.age++; if (s.seen || s.age > 240) shadows.splice(i, 1); continue; }
      if (n >= 160) continue;
      s.m.updateMatrix(); s.m.updateMatrixWorld(); blob.setMatrixAt(n++, s.m.matrixWorld);
    }
    blob.count = n; blob.visible = n > 0; if (n) blob.instanceMatrix.needsUpdate = true;
  }
}
export function crowdStats() {
  let draws = 0, inst = 0, eyes = 0, ice = 0, fire = 0, poison = 0, daze = 0, shimmer = 0, recoil = 0;
  for (const p of pools.values()) if (p.mesh.visible) {
    draws++; inst += p.mesh.count;
    for (let i = 0; i < p.mesh.count; i++) {
      if (p.iEye.getW(i) > 0) eyes++;
      if (p.iS.getX(i) > 0.3) ice++; if (p.iS.getY(i) > 0.3) fire++; if (p.iS.getZ(i) > 0.3) poison++; if (p.iS.getW(i) > 0.3) daze++;
      if (p.iB.getW(i) > 0.3 && p.mesh.name === 'crowd-blinker') shimmer++; if (p.iA.getW(i) > 0.2) recoil++;
    }
  }
  return { archetypes: draws, instances: inst, glowingEyes: eyes, shadows: blob ? blob.count : 0, ice, fire, poison, daze, shimmer, recoil, stars: stars ? stars.count : 0, starsVisible: !!stars && stars.visible, ...auraStats() };
}

// ---------- общий инстансный меш «звёздочек оглушения» (+1 вызов отрисовки на всех) ----------
let stars: THREE.InstancedMesh | null = null;
const _sm = new THREE.Matrix4(), _sq = new THREE.Quaternion(), _sp = new THREE.Vector3(), _ss = new THREE.Vector3(), _se = new THREE.Euler();
function starGeometry() {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.45 : 1; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 1 });
  g.center();
  return g;
}
export function setStunStars(list: { x: number; y: number; z: number; s: number }[], t: number) {
  if (!scene) return;
  if (!stars) {
    stars = new THREE.InstancedMesh(starGeometry(), new THREE.MeshBasicMaterial({ color: 0xffd23a, toneMapped: false }), 96);
    stars.count = 0; stars.visible = false; stars.frustumCulled = false; stars.name = 'stun-stars'; scene.add(stars);
  }
  let n = 0;
  for (const it of list) for (let i = 0; i < 3; i++) {
    if (n >= 96) break;
    const a = t * 5.2 + i * 2.094, r = 0.52 * it.s;
    _sp.set(it.x + Math.cos(a) * r, it.y + Math.sin(t * 7 + i * 2.1) * 0.07 * it.s, it.z + Math.sin(a) * r);
    _se.set(t * 3 + i, a * 2, 0.3); _sq.setFromEuler(_se);
    const sc = 0.21 * it.s * (0.9 + 0.2 * Math.sin(t * 9 + i)); _ss.set(sc, sc, sc);
    _sm.compose(_sp, _sq, _ss); stars.setMatrixAt(n++, _sm);
  }
  stars.count = n; stars.visible = n > 0; if (n) stars.instanceMatrix.needsUpdate = true;
}


// ---------- V15: общий инстансный меш колец (аура чемпионов, ореол Эгиды) + полоски щита: +2 вызова отрисовки на всех ----------
let auraRings: THREE.InstancedMesh | null = null, auraBars: THREE.InstancedMesh | null = null;
const _ac = new THREE.Color(), _aq = new THREE.Quaternion(), _ae = new THREE.Euler(), _ap = new THREE.Vector3(), _as = new THREE.Vector3(), _am = new THREE.Matrix4(), _ar = new THREE.Vector3();
export function setAuraFx(champs: { x: number; y: number; z: number; s: number }[], shields: { x: number; y: number; z: number; s: number; f: number }[], t: number, camQ: THREE.Quaternion) {
  if (!scene) return;
  if (!auraRings) {
    auraRings = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.05, 6, 30), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 96);
    auraRings.count = 0; auraRings.visible = false; auraRings.frustumCulled = false; auraRings.name = 'aura-rings'; auraRings.renderOrder = 3;
    auraRings.setColorAt(0, _ac.set(0xffffff)); scene.add(auraRings);
    auraBars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false }), 64);
    auraBars.count = 0; auraBars.visible = false; auraBars.frustumCulled = false; auraBars.name = 'aegis-bars'; auraBars.renderOrder = 6;
    auraBars.setColorAt(0, _ac.set(0xffffff)); scene.add(auraBars);
  }
  const R = auraRings!, B = auraBars!; let n = 0, nb = 0;
  const put = (x: number, y: number, z: number, rx: number, ry: number, rz: number, sc: number, r: number, g: number, bl: number) => {
    if (n >= 96) return; _ap.set(x, y, z); _ae.set(rx, ry, rz); _aq.setFromEuler(_ae); _as.set(sc, sc, sc * 1.4);
    _am.compose(_ap, _aq, _as); R.setMatrixAt(n, _am); _ac.setRGB(r, g, bl); R.setColorAt(n, _ac); n++;
  };
  for (let i = 0; i < champs.length; i++) {
    const c = champs[i]; const pu = 0.5 + 0.5 * Math.sin(t * 3.4 + i * 1.7), br = 0.55 + 0.45 * Math.sin(t * 6 + i);
    put(c.x, 0.09, c.z, Math.PI / 2, 0, 0, c.s * (0.82 + 0.1 * pu), 1.0 * br, 0.1 + 0.5 * pu * br, 0.08);
    put(c.x, 0.1, c.z, Math.PI / 2, 0, 0, c.s * (1.2 + 0.1 * pu), 0.5 * br, 0.05, 0.04);
    put(c.x, c.y + 0.22 * c.s, c.z, Math.PI / 2 + 0.22 * Math.sin(t * 2.3 + i), t * 1.6, 0, c.s * 0.27, 1.0, 0.75 + 0.2 * pu, 0.22);
  }
  _ar.set(1, 0, 0).applyQuaternion(camQ);
  for (let i = 0; i < shields.length; i++) {
    const a = shields[i]; const q = 0.75 + 0.25 * Math.sin(t * 5 + i * 2), hot = 0.35 + 0.65 * a.f;
    const cy = a.y * 0.55;
    put(a.x, cy, a.z, 1.05 + 0.18 * Math.sin(t * 1.9 + i), t * 1.8 + i, 0, a.s * 0.82, (0.15 + 0.85 * (1 - a.f)) * hot * q, (0.95 - 0.15 * (1 - a.f)) * hot * q, (1.0 - 0.8 * (1 - a.f)) * hot * q);
    put(a.x, cy, a.z, -0.95 + 0.18 * Math.sin(t * 2.4 + i), -t * 1.3 + i, 0.5, a.s * 0.7, (0.15 + 0.85 * (1 - a.f)) * hot * q, (0.8 + 0.1 * a.f) * hot * q, (0.9 - 0.7 * (1 - a.f)) * hot * q);
    if (nb + 2 <= 64) {
      const W = 0.95 * a.s, y = a.y + 0.45 * a.s;
      _ap.set(a.x, y, a.z); _aq.copy(camQ); _as.set(W + 0.05, 0.13, 0.03); _am.compose(_ap, _aq, _as); B.setMatrixAt(nb, _am); _ac.setRGB(0.04, 0.08, 0.12); B.setColorAt(nb, _ac); nb++;
      const fw = Math.max(0.001, W * a.f); _ap.set(a.x - _ar.x * (W - fw) / 2, y - _ar.y * (W - fw) / 2, a.z - _ar.z * (W - fw) / 2);
      _as.set(fw, 0.09, 0.04); _am.compose(_ap, _aq, _as); B.setMatrixAt(nb, _am); _ac.setRGB(0.3 + 0.7 * (1 - a.f), 0.95, 1.0 - 0.8 * (1 - a.f)); B.setColorAt(nb, _ac); nb++;
    }
  }
  R.count = n; R.visible = n > 0; if (n) { R.instanceMatrix.needsUpdate = true; if (R.instanceColor) R.instanceColor.needsUpdate = true; }
  B.count = nb; B.visible = nb > 0; if (nb) { B.instanceMatrix.needsUpdate = true; if (B.instanceColor) B.instanceColor.needsUpdate = true; }
}
export function auraStats() { return { rings: auraRings && auraRings.visible ? auraRings.count : 0, bars: auraBars && auraBars.visible ? auraBars.count : 0 }; }
