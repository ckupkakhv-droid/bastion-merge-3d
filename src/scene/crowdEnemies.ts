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
type Arch = 'spider' | 'beast' | 'guard' | 'golem' | 'berserk' | 'shaman' | 'titan' | 'bat' | 'goblin' | 'matryoshka' | 'beetle' | 'brood';
const ARCH_OF: Partial<Record<MonsterKind, Arch>> = { slime: 'spider', brute: 'beast', shield: 'guard', golem: 'golem', berserk: 'berserk', shaman: 'shaman', titan: 'titan', flyer: 'bat', goblin: 'goblin', matryoshka: 'matryoshka', shellshed: 'beetle', brood: 'brood', mite: 'spider' };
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
    const [x, y, z] = o.p || [0, 0, 0]; let [sx, sy, sz] = o.s || [1, 1, 1]; if (o.eye) { sx *= 1.3; sy *= 1.3; sz *= 1.3; } const [rx, ry, rz] = o.r || [0, 0, 0];
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(this.m);
    const n = g.attributes.position.count; const c = new THREE.Color(col);
    const ca = new Float32Array(n * 3), la = new Float32Array(n * 4), ga = new Float32Array(n), ea = new Float32Array(n);
    for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; la[i * 4] = o.limb || 0; la[i * 4 + 1] = o.ph || 0; la[i * 4 + 2] = o.hip ?? 1; la[i * 4 + 3] = o.mask || 0; ga[i] = o.glow || 0; ea[i] = o.eye ? 1 : 0; }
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
const SPH = new THREE.IcosahedronGeometry(1, 1), SPH2 = new THREE.IcosahedronGeometry(1, 2), BOX = new THREE.BoxGeometry(1, 1, 1);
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
  return b.build();
}
function beast(): THREE.BufferGeometry { // Рогатый хищный зверь
  const b = new GB(); const fur = 0xe0d8d0, dark = 0x3a2a20, horn = 0xf4ead2;
  b.add(SPH2, fur, { p: [0, 1.0, 0.1], s: [0.55, 0.5, 0.8], mask: 1 });
  b.add(SPH, fur, { p: [0, 1.15, -0.45], s: [0.5, 0.52, 0.45], mask: 1 });
  b.add(BOX, fur, { p: [0, 1.25, -0.9], s: [0.42, 0.4, 0.42], mask: 1 });
  b.add(BOX, dark, { p: [0, 1.12, -1.15], s: [0.3, 0.22, 0.25] });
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
    b.add(BOX, dark, { p: [sx * 0.36, 0.05, sz - 0.1], s: [0.18, 0.1, 0.24], limb: L_LEG, ph, hip: 1.0 });
  }
  b.seg([0, 1.05, 0.85], [0, 1.4, 1.35], 0.07, fur, { limb: L_ROBE, hip: 1.6, mask: 1 });
  return b.build();
}
function guard(shield: boolean): THREE.BufferGeometry { // Панцирный голем-щитоносец / каменный голем
  const b = new GB(); const stone = shield ? 0xd0d4dc : 0x9a9fa8, armor = 0x6a7480, glowC = shield ? 0x5ae0ff : 0x5affff;
  b.add(BOX, stone, { p: [0, 1.0, 0], s: [1.0, 0.9, 0.7], mask: 1 });
  b.add(DOD, stone, { p: [0, 1.0, 0.05], s: [0.62, 0.55, 0.45], mask: 1 });
  b.add(BOX, armor, { p: [0, 1.62, -0.02], s: [0.48, 0.4, 0.46] });
  b.add(BOX, glowC, { p: [0, 1.64, -0.26], s: [0.32, 0.07, 0.02], glow: 1.5, eye: 1 });
  for (const sx of [-1, 1]) {
    b.add(DOD, armor, { p: [sx * 0.68, 1.42, 0], s: [0.42, 0.34, 0.42], limb: L_PULSE, hip: 1.2, ph: sx });
    b.add(CONE4, 0xd0d4dc, { p: [sx * 0.78, 1.78, 0], s: [0.08, 0.26, 0.08], limb: L_PULSE, hip: 1.2 });
    b.add(BOX, stone, { p: [sx * 0.68, 0.95, -0.1], s: [0.3, 0.75, 0.32], mask: 1 });
    b.add(BOX, armor, { p: [sx * 0.68, 0.52, -0.16], s: [0.36, 0.26, 0.38] });
    const ph = sx > 0 ? 0 : Math.PI;
    b.add(BOX, stone, { p: [sx * 0.28, 0.32, 0], s: [0.34, 0.58, 0.4], limb: L_LEG, ph, hip: 0.7, mask: 1 });
    b.add(BOX, armor, { p: [sx * 0.28, 0.06, -0.06], s: [0.4, 0.14, 0.5], limb: L_LEG, ph, hip: 0.7 });
  }
  if (shield) {
    b.add(CYL6, 0x3a4a6a, { p: [0, 0.95, -0.62], s: [0.62, 0.08, 0.7], r: [Math.PI / 2, 0, Math.PI / 6], limb: L_SHIELD });
    b.add(CYL6, 0x2a8aff, { p: [0, 0.95, -0.67], s: [0.52, 0.04, 0.6], r: [Math.PI / 2, 0, Math.PI / 6], glow: 0.9, limb: L_SHIELD });
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(CYL6, 0x9ff0ff, { p: [Math.cos(a) * 0.27, 0.95 + Math.sin(a) * 0.27, -0.7], s: [0.12, 0.02, 0.12], r: [Math.PI / 2, 0, Math.PI / 6], glow: 1.4, limb: L_SHIELD }); }
    b.add(OCT, 0xffffff, { p: [0, 0.95, -0.72], s: [0.12, 0.16, 0.05], glow: 1.8, limb: L_SHIELD });
  } else {
    for (let i = 0; i < 3; i++) b.add(OCT, 0x5affff, { p: [(i - 1) * 0.3, 1.6 + (i % 2) * 0.18, 0.38], s: [0.11, 0.32, 0.11], r: [-0.4, 0, (i - 1) * 0.3], glow: 1.2, limb: L_PULSE, hip: 1.5 });
    b.add(BOX, 0x5affff, { p: [0, 1.05, -0.36], s: [0.2, 0.2, 0.04], glow: 1.5 });
  }
  return b.build();
}
function berserk(): THREE.BufferGeometry { // Огненный рогатый берсерк
  const b = new GB(); const skin = 0xc83a2a, dark = 0x2a1a14, horn = 0x3a2a24;
  const lean: [number, number, number] = [0.32, 0, 0];
  b.add(BOX, skin, { p: [0, 0.85, 0.02], s: [0.5, 0.55, 0.38], r: lean });
  b.add(BOX, skin, { p: [0, 1.2, -0.12], s: [0.62, 0.3, 0.4], r: lean });
  b.add(DOD, skin, { p: [0, 1.42, -0.32], s: [0.22, 0.22, 0.22] });
  b.add(BOX, dark, { p: [0, 1.33, -0.5], s: [0.2, 0.06, 0.06] });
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
  return b.build();
}
function titan(): THREE.BufferGeometry { // Кристаллический титан
  const b = new GB(); const rock = 0xc8ccd6, metal = 0x5a606e;
  b.add(DOD, rock, { p: [0, 1.3, 0], s: [0.85, 0.75, 0.62], mask: 1 });
  b.add(BOX, metal, { p: [0, 1.25, -0.5], s: [1.2, 0.95, 0.14] });
  b.add(BOX, metal, { p: [0, 2.05, -0.05], s: [0.62, 0.45, 0.58] });
  b.add(BOX, 0xff4a2a, { p: [0, 2.07, -0.35], s: [0.42, 0.08, 0.03], glow: 1.8, eye: 1 });
  for (const sx of [-1, 1]) {
    b.add(DOD, metal, { p: [sx * 1.0, 1.75, 0], s: [0.5, 0.42, 0.55], limb: L_PULSE, hip: 1.6, ph: sx });
    for (let i = 0; i < 3; i++) b.add(OCT, sx > 0 ? 0x7ae8ff : 0xd07aff, { p: [sx * (0.85 + i * 0.16), 2.15 + i * 0.08, 0.05], s: [0.08, 0.32 - i * 0.05, 0.08], r: [0, 0, -sx * 0.4], glow: 1.3, limb: L_PULSE, hip: 1.6 });
    b.add(BOX, rock, { p: [sx * 1.05, 1.05, -0.05], s: [0.4, 0.85, 0.46], mask: 1, limb: L_ROBE, hip: 1.6, ph: sx });
    b.add(DOD, metal, { p: [sx * 1.08, 0.5, -0.12], s: [0.36, 0.3, 0.36], limb: L_ROBE, hip: 1.6, ph: sx });
    const ph = sx > 0 ? 0 : Math.PI;
    b.add(BOX, rock, { p: [sx * 0.42, 0.38, 0], s: [0.46, 0.7, 0.54], mask: 1, limb: L_LEG, ph, hip: 0.8 });
    b.add(BOX, metal, { p: [sx * 0.42, 0.07, -0.06], s: [0.52, 0.14, 0.66], limb: L_LEG, ph, hip: 0.8 });
  }
  for (let i = 0; i < 5; i++) b.add(OCT, i % 2 ? 0xd07aff : 0x7ae8ff, { p: [(i - 2) * 0.22, 1.85 + Math.abs(i - 2) * -0.1, 0.45], s: [0.12, 0.5 - Math.abs(i - 2) * 0.1, 0.12], r: [-0.5, 0, (i - 2) * 0.25], glow: 1.2, limb: L_PULSE, hip: 1.6 });
  return b.build();
}
function bat(): THREE.BufferGeometry { // Летун
  const b = new GB(); const body = 0xd8d0e0, wing = 0xc8b8d8;
  b.add(SPH2, body, { s: [0.42, 0.38, 0.45], mask: 1 });
  for (const sx of [-1, 1]) {
    b.add(BOX, wing, { p: [sx * 0.75, 0.05, 0.05], s: [0.9, 0.04, 0.5], r: [0, 0, sx * 0.12], mask: 0.9, limb: L_WING, ph: sx > 0 ? 0 : Math.PI * 0 });
    b.add(BOX, wing, { p: [sx * 1.25, 0.12, 0.2], s: [0.4, 0.03, 0.3], r: [0, sx * 0.4, 0], mask: 0.9, limb: L_WING });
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
  b.add(BOX, dark, { p: [0, 1.31, 0.1], s: [0.07, 0.05, 1.5], limb: L_SHELL });
  for (let i = 0; i < 5; i++) b.add(CONE4, bone, { p: [0, 1.27 - Math.abs(i - 2) * 0.05, -0.5 + i * 0.28], s: [0.09, 0.26, 0.09], limb: L_SHELL });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) b.add(CONE4, bone, { p: [sx * (0.62 - i * 0.03), 0.95, -0.35 + i * 0.4], s: [0.07, 0.24, 0.07], r: [0, 0, -sx * 1.1], limb: L_SHELL });
  for (const sx of [-1, 1]) for (let j = 0; j < 3; j++) {
    const z = -0.35 + j * 0.42; const ph = ((j + (sx > 0 ? 1 : 0)) % 2) * Math.PI + j * 0.3;
    b.seg([sx * 0.36, 0.5, z], [sx * 0.8, 0.45, z + 0.04], 0.07, dark, { limb: L_LEG, ph, hip: 0.9 }); b.seg([sx * 0.8, 0.45, z + 0.04], [sx * 0.98, 0.0, z + 0.1], 0.06, dark, { limb: L_LEG, ph, hip: 0.9 });
  }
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
  return b.build();
}
const BUILD: Record<Arch, () => THREE.BufferGeometry> = { matryoshka, beetle, brood, spider, beast, guard: () => guard(true), golem: () => guard(false), berserk, shaman, titan, bat, goblin };

// ---------- материал с вершинной анимацией ----------
function crowdMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15, flatShading: true });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = CROWD_TIME;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aLimb; attribute float aGlow; attribute float aEye; attribute vec4 iA; attribute vec4 iB; attribute vec4 iEye; attribute vec3 iTint; attribute vec3 iFlash; uniform float uTime; varying float vGlow; varying vec3 vFlash; varying vec3 vEyeC;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.0), iTint, aLimb.w); vGlow = aGlow; vFlash = iFlash; vEyeC = vec3(0.0);\nif (aEye > 0.5 && iEye.a > 0.0) { vColor.rgb = iEye.rgb; vGlow = 1.0; vEyeC = iEye.rgb * iEye.a * (0.85 + 0.15 * sin(uTime * 5.0 + iA.z)); }')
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
      }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow; varying vec3 vFlash; varying vec3 vEyeC;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= (1.0 - 0.6 * clamp(vGlow, 0.0, 1.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow + vFlash + vEyeC;');
  };
  m.customProgramCacheKey = () => 'crowd-v11';
  return m;
}

// ---------- пул ----------
interface Entry { eye: THREE.Color; eyeI: number; style: number; gait: number; arch: Arch; root: THREE.Object3D; body: THREE.Object3D; flash: THREE.MeshStandardMaterial; tint: THREE.Color; shield?: THREE.Object3D; seen: boolean; age: number; seed: number }
interface Pool { iB: THREE.InstancedBufferAttribute; iEye: THREE.InstancedBufferAttribute; mesh: THREE.InstancedMesh; iA: THREE.InstancedBufferAttribute; iTint: THREE.InstancedBufferAttribute; iFlash: THREE.InstancedBufferAttribute }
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
  for (const at of [iA, iTint, iFlash, iB, iEye]) at.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iB', iB); geo.setAttribute('iEye', iEye); geo.setAttribute('iA', iA); geo.setAttribute('iTint', iTint); geo.setAttribute('iFlash', iFlash);
  const mesh = new THREE.InstancedMesh(geo, mat!, MAX); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; // тень — общий инстансный «блоб» mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'crowd-' + a; scene!.add(mesh);
  p = { mesh, iA, iTint, iFlash, iB, iEye }; pools.set(a, p); return p;
}
export function isCrowdKind(k: MonsterKind) { return !!ARCH_OF[k] && !!scene; }

/** Прокси-визуал врага: пустые root/body, которые двигает игра; рисует их пул. */
export function makeCrowdMonster(kind: MonsterKind, palette: number[], opt?: { rank: number; stage: number; elite: boolean }): MonsterVisual {
  const arch = ARCH_OF[kind]!;
  pool(arch);
  const rank = opt?.rank ?? 0, stage = opt?.stage ?? 0, elite = !!opt?.elite;
  const root = new THREE.Group(); const body = new THREE.Group(); root.add(body);
  if (kind === 'flyer') body.position.y = 1.5;
  const flash = new THREE.MeshStandardMaterial();
  const tintHex = kind === 'slime' || kind === 'shaman' || kind === 'brood' ? palette[0] : kind === 'brute' || kind === 'shield' || kind === 'flyer' || kind === 'matryoshka' ? palette[1] : kind === 'golem' || kind === 'titan' || kind === 'shellshed' || kind === 'mite' ? palette[2] : 0xffffff;
  const tint = new THREE.Color(tintHex).lerp(new THREE.Color(0xffffff), 0.12);
  const ri = rankIndex(rank);
  if (ri > 0) tint.lerp(new THREE.Color(RANK_COLOR[ri]), 0.72);
  if (kind === 'matryoshka') { if (stage === 4) tint.lerp(new THREE.Color(0xffc83a), 0.6); else if (stage > 0 && stage < 3) tint.lerp(new THREE.Color(0xffffff), (3 - stage) * 0.14); }
  if (kind === 'mite') tint.lerp(new THREE.Color(0xff8a3a), 0.5);
  const special = kind === 'matryoshka' || kind === 'shellshed' || kind === 'brood' || kind === 'mite';
  const eye = new THREE.Color(); let eyeI = 0;
  if (ri > 0 || elite || special) {
    eye.set(ri > 0 ? RANK_EYE[ri] : kind === 'matryoshka' ? 0x40ffd8 : kind === 'shellshed' ? 0xffcc40 : kind === 'brood' ? 0xff40a0 : kind === 'mite' ? 0xff6a3a : 0xffb02a);
    eyeI = eyeIntensity(rank + (elite ? 1 : 0)) * (kind === 'mite' ? 0.8 : 1);
  }
  let shield: THREE.Object3D | undefined, ring: THREE.Object3D | undefined;
  if (kind === 'shield') { shield = new THREE.Object3D(); shield.position.set(0, 0.95, -0.65); body.add(shield); }
  if (kind === 'shaman') {
    const rg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: 0x5aff8a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    rg.rotation.x = -Math.PI / 2; rg.position.y = 0.06; root.add(rg); ring = rg;
  }
  void STAGES;
  entries.push({ arch, root, body, flash, tint, shield, seen: false, age: 0, seed: Math.random() * 6.28, eye, eyeI, style: kind === 'matryoshka' ? 1 : 0, gait: kind === 'flyer' ? 0.2 : kind === 'mite' ? 1.4 : 1 });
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
    p.iA.setXYZW(n, ph, e.shield ? (e.shield.visible ? 1 : 0) : 1, e.seed, 0);
    p.iTint.setXYZ(n, e.tint.r, e.tint.g, e.tint.b);
    p.iB.setXYZW(n, e.style, (e.root.userData.shed as number) || 0, e.gait, 0);
    if (e.root.userData.rage) p.iEye.setXYZW(n, 1, 0.12, 0.08, 3.4); else if (e.eyeI > 0) p.iEye.setXYZW(n, e.eye.r, e.eye.g, e.eye.b, e.eyeI); else p.iEye.setXYZW(n, 0, 0, 0, 0);
    const f = e.flash.emissive; p.iFlash.setXYZ(n, f.r * 0.8, f.g * 0.8, f.b * 0.8);
    counts.set(e.arch, n + 1);
  }
  for (const [a, p] of pools) {
    const n = counts.get(a) || 0; p.mesh.count = n; p.mesh.visible = n > 0;
    if (n) { p.mesh.instanceMatrix.needsUpdate = true; p.iA.needsUpdate = true; p.iTint.needsUpdate = true; p.iFlash.needsUpdate = true; p.iB.needsUpdate = true; p.iEye.needsUpdate = true; }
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
export function crowdStats() { let draws = 0, inst = 0, eyes = 0; for (const p of pools.values()) if (p.mesh.visible) { draws++; inst += p.mesh.count; for (let i = 0; i < p.mesh.count; i++) if (p.iEye.getW(i) > 0) eyes++; } return { archetypes: draws, instances: inst, glowingEyes: eyes, shadows: blob ? blob.count : 0 }; }
