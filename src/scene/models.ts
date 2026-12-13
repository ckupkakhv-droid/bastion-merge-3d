import * as THREE from 'three';
import { hexShieldMaterial, shieldPanelMaterial } from './glslVfx';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { unitDef, type MonsterKind } from '../config';
import { labelTexture } from './textures';
import { turretMat, detailTextures } from './turretMaterials';
import { hybridKind, hybridArchs, type HybridDef, type Arch } from '../fusions';
import { isCrowdKind, makeCrowdMonster } from './crowdEnemies';

// ---------- кэш материалов и геометрий ----------
const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, o: { r?: number; m?: number; e?: number; ei?: number; t?: number } = {}): THREE.MeshStandardMaterial {
  const key = [color, o.r ?? 0.55, o.m ?? 0.1, o.e ?? 0, o.ei ?? 0, o.t ?? 1].join('|');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: o.r ?? 0.55, metalness: o.m ?? 0.1,
      emissive: o.e ?? 0x000000, emissiveIntensity: o.ei ?? (o.e ? 1 : 0),
      transparent: (o.t ?? 1) < 1, opacity: o.t ?? 1, flatShading: true,
    });
    matCache.set(key, m);
  }
  return m;
}
const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geoCache.get(key); if (!g) { g = make(); geoCache.set(key, g); } return g;
}
const G = {
  box: () => geo('box', () => new THREE.BoxGeometry(1, 1, 1)),
  // V19: скруглённые/точёные формы для монстров и боссов (габарит 1×1×1, ни одного куба)
  pill: (ax: 'x' | 'y' | 'z' = 'y') => geo('pill' + ax, () => { const g = new THREE.CapsuleGeometry(0.5, 0.5, 3, 12); g.scale(1, 1 / 1.5, 1); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g; }),
  tcyl: () => geo('tcyl', () => new THREE.CylinderGeometry(0.36, 0.5, 1, 12)),
  lathe: (key: string, pts: [number, number][], seg = 12) => geo('lathe' + key, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg)),
  cyl: (seg = 12) => geo('cyl' + seg, () => new THREE.CylinderGeometry(1, 1, 1, seg)),
  cone: (seg = 8) => geo('cone' + seg, () => new THREE.ConeGeometry(1, 1, seg)),
  sph: (d = 1) => geo('sph' + d, () => new THREE.IcosahedronGeometry(1, d)),
  oct: () => geo('oct', () => new THREE.OctahedronGeometry(1, 0)),
  ico: () => geo('ico', () => new THREE.IcosahedronGeometry(1, 0)),
  dod: () => geo('dod', () => new THREE.DodecahedronGeometry(1, 0)),
  torus: (arc = Math.PI * 2) => geo('tor' + arc.toFixed(2), () => new THREE.TorusGeometry(1, 0.12, 6, 20, arc)),
  hair: () => geo('hair', () => new THREE.TorusGeometry(1, 0.024, 4, 48)),   // V10: тонкая энерголиния
  bevel: () => geo('bevel8', () => new THREE.CylinderGeometry(0.86, 1, 1, 8)),  // V10: восьмигранник с фаской
  taper: () => geo('taper', () => new THREE.CylinderGeometry(0.4, 1, 1, 4)),
};

/** V19: профили точёных деталей (радиус ≤ 0.5, высота −0.5…0.5, снизу вверх). */
const LP: Record<string, [number, number][]> = {
  chest: [[0, -0.5], [0.3, -0.5], [0.36, -0.25], [0.47, 0.12], [0.5, 0.3], [0.4, 0.46], [0.18, 0.5], [0, 0.5]],
  pelvis: [[0, -0.5], [0.34, -0.47], [0.48, -0.2], [0.5, 0.15], [0.42, 0.42], [0.2, 0.5], [0, 0.5]],
  trunk: [[0, -0.5], [0.5, -0.5], [0.36, -0.42], [0.3, -0.22], [0.29, 0.1], [0.34, 0.3], [0.3, 0.45], [0, 0.5]],
  volcano: [[0, -0.5], [0.5, -0.5], [0.44, -0.12], [0.3, 0.3], [0.2, 0.5], [0, 0.5]],
};
function MR(m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  return M(G.pill(sx >= sy && sx >= sz ? 'x' : sz >= sy ? 'z' : 'y'), m, x, y, z, sx, sy, sz);
}
function M(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

export interface UnitVisual {
  root: THREE.Group;
  head: THREE.Object3D;
  muzzle: THREE.Object3D;
  spin: THREE.Object3D[];
  float?: THREE.Object3D;
  recoil?: THREE.Object3D;   // откатная часть (стволы) — сдвигается сильнее головы
  badge: THREE.Sprite;
  baseY: number;
}

const badgeTex = new Map<string, THREE.Texture>();
export function badgeMaterial(tier: number, golden = false) {
  const label = (golden ? '★' : '') + (tier > 12 ? '12+' + (tier - 12) : String(tier));
  let t = badgeTex.get(label);
  if (!t) {
    const d = unitDef(tier);
    t = golden ? labelTexture(label, '#2a1a00', 'rgba(255,200,60,0.95)', '#fff3b0') : labelTexture(label, '#ffffff', 'rgba(12,18,34,0.88)', '#' + d.glow.toString(16).padStart(6, '0'));
    badgeTex.set(label, t);
  }
  return new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
}

// ---------- «Эшелон»-детализация: стволы с дульным тормозом, кожухи, оптика, барабаны, щиты ----------
// Идеи деталей адаптированы из процедурных турелей проекта «Последний эшелон» (render/turrets-ext.js),
// переписаны под наш стиль: все статичные детали запекаются в одну геометрию на материал.
const MAT = {
  dark: () => mat(0x262c38, { r: 0.42, m: 0.7 }),
  gun: () => mat(0x343b46, { r: 0.3, m: 0.85 }),
  steel: () => mat(0x8f9bad, { r: 0.32, m: 0.85 }),
  shine: () => mat(0xc9d2de, { r: 0.18, m: 0.95 }),
  slot: () => mat(0x0f1418, { r: 0.6, m: 0.3 }),
  brass: () => mat(0xc8973f, { r: 0.25, m: 0.95 }),
  copper: () => mat(0xc0703a, { r: 0.28, m: 0.92 }),
  glass: () => mat(0x8fe8ff, { r: 0.05, m: 0.1, e: 0x2a9fff, ei: 0.9 }),
  amber: () => mat(0xffb050, { e: 0xff9a2a, ei: 2.2 }),
  rubber: () => mat(0x1a1d22, { r: 0.9 }),
};
type P = THREE.Object3D;
function tubeZ(p: P, m: THREE.Material, x: number, y: number, z0: number, z1: number, r: number, seg = 12) {
  const t = M(G.cyl(seg), m, x, y, (z0 + z1) / 2, r, Math.abs(z1 - z0), r); t.rotation.x = Math.PI / 2; p.add(t); return t;
}
function tubeX(p: P, m: THREE.Material, x0: number, x1: number, y: number, z: number, r: number, seg = 12) {
  const t = M(G.cyl(seg), m, (x0 + x1) / 2, y, z, r, Math.abs(x1 - x0), r); t.rotation.z = Math.PI / 2; p.add(t); return t;
}
/** Ствол вдоль −Z: казённик, кожух с рёбрами охлаждения, дульный тормоз с прорезями. */
function barrel(p: P, x: number, y: number, z0: number, len: number, r: number, o: { brake?: boolean; fins?: number; jacket?: THREE.Material; glowRings?: THREE.Material } = {}) {
  const z1 = z0 - len;
  tubeZ(p, MAT.steel(), x, y, z0 + 0.06, z0 - len * 0.25, r * 1.55);          // казённик/откатник
  tubeZ(p, MAT.gun(), x, y, z0, z1, r);                                         // ствол
  if (o.jacket) tubeZ(p, o.jacket, x, y, z0 - len * 0.18, z0 - len * 0.62, r * 1.3);
  const fins = o.fins ?? 0;
  for (let i = 0; i < fins; i++) tubeZ(p, o.glowRings || MAT.shine(), x, y, z0 - len * (0.25 + i * 0.5 / Math.max(1, fins)), z0 - len * (0.25 + i * 0.5 / Math.max(1, fins)) - 0.03, r * 1.45);
  if (o.brake) {
    p.add(M(G.box(), MAT.dark(), x, y, z1 - 0.05, r * 2.9, r * 2.3, 0.14));
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) p.add(M(G.box(), MAT.slot(), x + sx * r * 1.46, y, z1 - 0.01 - i * 0.04, 0.012, r * 1.4, 0.022));
    tubeZ(p, MAT.slot(), x, y, z1 - 0.12, z1 - 0.125, r * 0.7);
  } else tubeZ(p, MAT.slot(), x, y, z1 - 0.005, z1 - 0.01, r * 0.72);
  return z1 - (o.brake ? 0.13 : 0.01);
}
/** Оптический прицел с бликом линзы. */
function optic(p: P, x: number, y: number, z: number, len = 0.32) {
  tubeZ(p, MAT.dark(), x, y, z + len / 2, z - len / 2, 0.045, 10);
  tubeZ(p, MAT.dark(), x, y, z - len / 2, z - len / 2 - 0.04, 0.06, 10);
  tubeZ(p, MAT.glass(), x, y, z - len / 2 - 0.04, z - len / 2 - 0.045, 0.052, 10);
  for (const dz of [-len * 0.3, len * 0.3]) p.add(M(G.box(), MAT.steel(), x, y - 0.05, z + dz, 0.05, 0.06, 0.04));
}
/** Барабан с латунными донцами по окружности (ось X). */
function drum(p: P, x: number, y: number, z: number, r: number) {
  tubeX(p, MAT.dark(), x - 0.07, x + 0.07, y, z, r, 16);
  tubeX(p, MAT.steel(), x + 0.07, x + 0.085, y, z, r * 0.78, 16);
  for (let i = 0; i < 10; i++) { const a = i * Math.PI * 2 / 10; tubeX(p, MAT.brass(), x + 0.085, x + 0.11, y + Math.sin(a) * r * 0.62, z + Math.cos(a) * r * 0.62, r * 0.13, 6); }
}
/** Бронещит с заклёпками. */
function shield(p: P, m: THREE.Material, y: number, z: number, w: number, h: number) {
  const s = M(G.box(), m, 0, y, z, w, h, 0.05); s.rotation.x = -0.18; p.add(s);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const _o = M(G.cyl(6), MAT.shine(), sx * w * 0.42, y + sy * h * 0.36, z - 0.03, 0.022, 0.03, 0.022); _o.rotation.x = Math.PI / 2; p.add(_o); }
}
function lamps(p: P, m: THREE.Material, x0: number, y: number, z: number, n: number, step = 0.08) {
  for (let i = 0; i < n; i++) p.add(M(G.box(), m, x0 + i * step, y, z, 0.05, 0.035, 0.012));
}

// ---------- запекание V4: вершинные цвета, 3 общих материала (матовый / металл / свечение) ----------
// Снижает draw calls: каждая группа юнита рисуется максимум 3 вызовами вместо 5–8.
const DT = detailTextures();
export const VMAT = {
  matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.12, flatShading: true, map: DT.paint, bumpMap: DT.paint, bumpScale: 0.6 }),
  metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.82, flatShading: true, map: DT.metal, bumpMap: DT.metal, bumpScale: 0.8 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
};
const bakeCache = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material }[]>();
function classify(mm: THREE.Material): { cls: 'matte' | 'metal' | 'glow'; col: THREE.Color } {
  const s = mm as THREE.MeshStandardMaterial;
  if (s.emissive && s.emissiveIntensity >= 0.9 && s.emissive.getHex() !== 0) return { cls: 'glow', col: s.emissive.clone().lerp(s.color, 0.35).multiplyScalar(Math.min(1.6, 0.6 + s.emissiveIntensity * 0.4)) };
  const col = s.color ? s.color.clone() : new THREE.Color(1, 1, 1);
  if (s.emissive && s.emissiveIntensity > 0) col.add(s.emissive.clone().multiplyScalar(s.emissiveIntensity * 0.5));
  return { cls: (s.metalness ?? 0) >= 0.5 ? 'metal' : 'matte', col };
}
function bake(group: THREE.Object3D, key: string, keep: Set<THREE.Object3D>) {
  const meshes = group.children.filter(c => (c as THREE.Mesh).isMesh && !keep.has(c) && c.children.length === 0) as THREE.Mesh[];
  if (meshes.length < 2) return;
  let baked = bakeCache.get(key);
  if (!baked) {
    const by: Record<string, THREE.BufferGeometry[]> = { matte: [], metal: [], glow: [] };
    for (const ms of meshes) {
      ms.updateMatrix();
      let g = ms.geometry.clone(); g.applyMatrix4(ms.matrix); if (g.index) g = g.toNonIndexed();
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const { cls, col } = classify(ms.material as THREE.Material);
      const n = g.attributes.position.count; const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      by[cls].push(g);
    }
    baked = [];
    for (const k of ['matte', 'metal', 'glow'] as const) if (by[k].length) { const g = mergeGeometries(by[k]); if (g) baked.push({ g, m: VMAT[k] }); }
    bakeCache.set(key, baked);
  }
  for (const ms of meshes) group.remove(ms);
  for (const b of baked) { const mesh = new THREE.Mesh(b.g, b.m); mesh.castShadow = b.m !== VMAT.glow; mesh.receiveShadow = true; group.add(mesh); }
}
// ---------- V7: «убер-запекание» турели в ОДИН меш на подвижную часть ----------
// Металличность/шероховатость/свечение — в вершинном атрибуте aSurf, вращающиеся кольца — в aSpin
// (крутятся в вершинном шейдере). Итог: пьедестал = 1 draw call, голова со стволами = 1 draw call.
export const UNIT_TIME = { value: 0 };
export const UBER = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, flatShading: true, map: DT.paint, bumpMap: DT.paint, bumpScale: 0.6 });
UBER.onBeforeCompile = sh => {
  sh.uniforms.uTime = UNIT_TIME;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aSurf; attribute vec3 aSpin; uniform float uTime; varying vec3 vSurf;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nif (aSpin.x != 0.0) { float a = uTime * aSpin.x; float c = cos(a), s = sin(a); vec2 d = transformed.xz - aSpin.yz; transformed.xz = aSpin.yz + vec2(c * d.x + s * d.y, -s * d.x + c * d.y); }');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSurf;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= (1.0 - 0.75 * clamp(vSurf.z, 0.0, 1.0));')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.y;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.x;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vSurf.z;');
};
UBER.customProgramCacheKey = () => 'uber-v7';
UBER.envMapIntensity = 1.35; VMAT.metal.envMapIntensity = 1.5; // V9: ярче блики от студийной карты окружения
const uberCache = new Map<string, THREE.BufferGeometry>();
function uberBake(group: THREE.Object3D, key: string, stop: Set<THREE.Object3D>, spin: THREE.Object3D[]) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const found: { ms: THREE.Mesh; sp: THREE.Object3D | null }[] = [];
  const walk = (o: THREE.Object3D, sp: THREE.Object3D | null) => {
    for (const c of o.children) {
      if (stop.has(c)) continue;
      const s2 = spin.includes(c) ? c : sp;
      const ms = c as THREE.Mesh;
      if (ms.isMesh && !Array.isArray(ms.material) && !(ms.material as THREE.MeshStandardMaterial).map && ((ms.material as THREE.MeshStandardMaterial).isMeshStandardMaterial)) found.push({ ms, sp: s2 });
      if (c.children.length) walk(c, s2);
    }
  };
  walk(group, null);
  if (!found.length) return;
  let geo = uberCache.get(key);
  if (!geo) {
    const gs: THREE.BufferGeometry[] = [];
    const m4 = new THREE.Matrix4(), pv = new THREE.Vector3();
    for (const { ms, sp } of found) {
      let g = ms.geometry.clone(); if (g.index) g = g.toNonIndexed();
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a);
      g.applyMatrix4(m4.multiplyMatrices(inv, ms.matrixWorld));
      const n = g.attributes.position.count;
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      const sm = ms.material as THREE.MeshStandardMaterial;
      const { cls, col } = classify(sm);
      const surf = cls === 'glow' ? [0, 0.4, 1] : [sm.metalness ?? 0.1, sm.roughness ?? 0.55, 0];
      let spd = 0, px = 0, pz = 0;
      if (sp) { spd = 1.5 + spin.indexOf(sp) * 0.7; sp.getWorldPosition(pv); pv.applyMatrix4(inv); px = pv.x; pz = pv.z; }
      const ca = new Float32Array(n * 3), sa = new Float32Array(n * 3), pa = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { ca[i * 3] = col.r; ca[i * 3 + 1] = col.g; ca[i * 3 + 2] = col.b; sa[i * 3] = surf[0]; sa[i * 3 + 1] = surf[1]; sa[i * 3 + 2] = surf[2]; pa[i * 3] = spd; pa[i * 3 + 1] = px; pa[i * 3 + 2] = pz; }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(sa, 3)); g.setAttribute('aSpin', new THREE.BufferAttribute(pa, 3));
      gs.push(g);
    }
    geo = (gs.length > 1 ? mergeGeometries(gs) : gs[0]) || gs[0];
    geo.computeBoundingSphere();
    uberCache.set(key, geo);
  }
  for (const { ms } of found) ms.parent?.remove(ms);
  const mesh = new THREE.Mesh(geo, UBER); mesh.castShadow = false; mesh.receiveShadow = true; group.add(mesh);
  return mesh;
}
/** Слияние статичных мешей группы по материалу (для мира/бастиона). */
export function mergeStatic(group: THREE.Object3D, skip: (o: THREE.Object3D) => boolean = () => false) {
  const meshes = group.children.filter(c => (c as THREE.Mesh).isMesh && c.children.length === 0 && !skip(c) && !c.userData.flag && !c.userData.hover && !c.userData.spin && !c.userData.float && !c.userData.orbit) as THREE.Mesh[];
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const ms of meshes) { const mm = ms.material as THREE.Material; if (Array.isArray(ms.material)) continue; if (!byMat.has(mm)) byMat.set(mm, []); byMat.get(mm)!.push(ms); }
  for (const [mm, list] of byMat) {
    if (list.length < 2) continue;
    const gs = list.map(ms => { ms.updateMatrix(); let g = ms.geometry.clone(); g.applyMatrix4(ms.matrix); if (g.index) g = g.toNonIndexed(); for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
    const merged = mergeGeometries(gs); if (!merged) continue;
    for (const ms of list) group.remove(ms);
    const mesh = new THREE.Mesh(merged, mm); mesh.castShadow = list[0].castShadow; mesh.receiveShadow = true; group.add(mesh);
  }
}


/** V6: тени отбрасывают только крупные детали — мелкие болты/кольца не тратят вызовы отрисовки в теневом проходе. */
function trimShadows(root: THREE.Object3D, minR: number) {
  root.updateMatrixWorld(true);
  let best: THREE.Mesh | null = null, bestR = 0;
  root.traverse(o => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh || !mesh.castShadow) return;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    const r = (mesh.geometry.boundingSphere ? mesh.geometry.boundingSphere.radius : 1) * mesh.matrixWorld.getMaxScaleOnAxis();
    if (r > bestR) { bestR = r; best = mesh; }
    if (r < minR) mesh.castShadow = false;
  });
  if (best) (best as THREE.Mesh).castShadow = true;
}
export function makeUnit(tier: number, golden = false, hybrid: HybridDef | null = null): UnitVisual {
  const d = unitDef(tier);
  const kind = hybrid ? hybridKind(hybrid) : d.kind;
  const hk = hybrid ? '_' + hybrid.id : '';
  const root = new THREE.Group();
  const head = new THREE.Group();
  const gun = new THREE.Group();     // откатная часть
  const muzzle = new THREE.Object3D();
  const spin: THREE.Object3D[] = [];
  let float: THREE.Object3D | undefined;
  const dark = MAT.dark(), steel = MAT.steel();
  const main = hybrid ? mat(MAT_TINT[hybrid.mat], { r: 0.32, m: 0.6 }) : mat(d.color, { r: 0.4, m: 0.35 });
  const glowC = hybrid ? hybrid.c1 : d.glow;
  const glow = mat(glowC, { e: glowC, ei: 1.6, r: 0.3 });
  // пьедестал: восьмигранник с фаской, металлическая кромка, кольцо редкости, болты
  const rarityC = tier >= 10 ? 0xffb02a : tier >= 7 ? 0xb66aff : tier >= 4 ? 0x4aa8ff : 0x9aa8c8;
  const rarity = mat(rarityC, { e: rarityC, ei: 1.8, r: 0.3 });
  root.add(M(G.cyl(8), dark, 0, 0.07, 0, 0.68, 0.14, 0.68));
  root.add(M(G.cyl(8), tier >= 7 ? mat(0xf2d27a, { r: 0.22, m: 0.95 }) : steel, 0, 0.17, 0, 0.6, 0.08, 0.6));
  // V10: скульптурная плита вместо плоских неоновых колец — фаска, шов, рельефные плиты, тонкая линия-подсветка в шве
  { const stone = mat(0x5a5f6a, { r: 0.85, m: 0.05 });
    root.add(M(G.bevel(), stone, 0, 0.015, 0, 0.78, 0.05, 0.78));
    root.add(M(G.bevel(), MAT.dark(), 0, 0.2, 0, 0.6, 0.035, 0.6));
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const pl = M(G.box(), i % 2 ? steel : dark, Math.cos(a) * 0.42, 0.215, Math.sin(a) * 0.42, 0.26, 0.025, 0.12); pl.rotation.y = -a + Math.PI / 2; root.add(pl); }
    const trim = M(G.hair(), rarity, 0, 0.142, 0, 0.665, 0.665, 0.665); trim.rotation.x = Math.PI / 2; root.add(trim); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; root.add(M(G.cyl(6), MAT.shine(), Math.cos(a) * 0.52, 0.22, Math.sin(a) * 0.52, 0.035, 0.04, 0.035)); }
  head.position.y = 0.55;
  root.add(head);
  head.add(gun);
  // общий поворотный погон для «пушечных» турелей
  const ringMount = (y = 0, r = 0.36) => { head.add(M(G.cyl(14), steel, 0, y - 0.1, 0, r, 0.08, r)); head.add(M(G.cyl(14), dark, 0, y - 0.04, 0, r * 0.86, 0.06, r * 0.86)); };

  switch (kind) {
    case 'bolt': {
      const wood = mat(0x9a5a2a, { r: 0.8 });
      root.add(M(G.cyl(8), wood, 0, 0.35, 0, 0.17, 0.4, 0.17));
      for (let i = 0; i < 3; i++) root.add(M(G.cyl(8), MAT.brass(), 0, 0.24 + i * 0.1, 0, 0.18, 0.02, 0.18));
      ringMount(0.02, 0.26);
      gun.add(M(G.box(), wood, 0, 0.1, 0.02, 0.2, 0.16, 0.95));
      gun.add(M(G.box(), steel, 0, 0.19, -0.05, 0.08, 0.03, 0.9));            // направляющая
      const bow = M(G.torus(Math.PI), main, 0, 0.12, -0.32, 0.52, 0.52, 0.9); bow.rotation.set(Math.PI / 2, 0, 0); gun.add(bow);
      for (const sx of [-1, 1]) { gun.add(M(G.cyl(6), MAT.brass(), sx * 0.52, 0.12, -0.32, 0.04, 0.08, 0.04)); const _o = M(G.box(), mat(0xe8e0d0, { r: 0.9 }), sx * 0.26, 0.15, -0.08, 0.5, 0.012, 0.012); _o.rotation.y = sx * -0.95; gun.add(_o); }
      gun.add(M(G.box(), glow, 0, 0.21, -0.2, 0.035, 0.035, 0.78));            // светящийся болт
      { const _o = M(G.cone(6), glow, 0, 0.21, -0.62, 0.05, 0.12, 0.05); _o.rotation.x = -Math.PI / 2; gun.add(_o); }
      // колчан с болтами
      gun.add(M(G.box(), mat(0x6a3a1a, { r: 0.85 }), 0.17, 0.16, 0.25, 0.1, 0.16, 0.28));
      for (let i = 0; i < 3; i++) gun.add(M(G.box(), glow, 0.15 + i * 0.02, 0.27, 0.22 + i * 0.03, 0.015, 0.1, 0.015));
      muzzle.position.set(0, 0.21, -0.7);
      break;
    }
    case 'shell': {
      ringMount(0.02, 0.4);
      head.add(M(G.box(), main, 0, 0.16, 0.08, 0.76, 0.42, 0.62));
      head.add(M(G.box(), MAT.shine(), 0, 0.38, 0.08, 0.78, 0.04, 0.5));
      shield(head, main, 0.2, -0.26, 0.92, 0.46);
      for (const x of [-0.2, 0.2]) { const z1 = barrel(gun, x, 0.17, -0.2, 0.62, 0.075, { brake: true, fins: 2 }); if (x > 0) muzzle.position.set(0, 0.17, z1); }
      drum(head, 0.42, 0.16, 0.12, 0.17);
      optic(head, -0.28, 0.44, 0.0, 0.26);
      lamps(head, MAT.amber(), -0.12, 0.31, 0.39, 4);
      break;
    }
    case 'flame': {
      const brick = mat(0x8a3a2a, { r: 0.85 });
      root.add(M(G.cyl(8), brick, 0, 0.5, 0, 0.36, 0.6, 0.36));
      for (let i = 0; i < 2; i++) root.add(M(G.cyl(8), MAT.dark(), 0, 0.32 + i * 0.36, 0, 0.375, 0.04, 0.375));
      head.position.y = 0.9;
      ringMount(0.02, 0.3);
      // баки топлива за спиной
      for (const sx of [-1, 1]) { head.add(M(G.cyl(12), main, sx * 0.17, 0.22, 0.24, 0.12, 0.42, 0.12)); head.add(M(G.sph(1), main, sx * 0.17, 0.43, 0.24, 0.12, 0.08, 0.12)); head.add(M(G.cyl(8), MAT.brass(), sx * 0.17, 0.5, 0.24, 0.035, 0.06, 0.035)); }
      head.add(M(G.box(), MAT.dark(), 0, 0.14, 0.02, 0.36, 0.22, 0.3));
      tubeZ(gun, MAT.gun(), 0, 0.15, -0.05, -0.55, 0.065);
      for (let i = 0; i < 5; i++) tubeZ(gun, MAT.copper(), 0, 0.15, -0.14 - i * 0.07, -0.165 - i * 0.07, 0.09);   // радиатор
      const noz = M(G.cone(10), steel, 0, 0.15, -0.62, 0.11, 0.18, 0.11); noz.rotation.x = Math.PI / 2; gun.add(noz);
      tubeX(head, MAT.rubber(), -0.17, 0.0, 0.05, -0.05, 0.025, 6);   // шланг
      const pilot = M(G.sph(0), glow, 0, 0.06, -0.66, 0.05, 0.05, 0.05); gun.add(pilot); spin.push(pilot);
      muzzle.position.set(0, 0.15, -0.72);
      break;
    }
    case 'frost': {
      const ice = mat(0x9fe6ff, { r: 0.08, m: 0.1, e: 0x2a9fff, ei: 0.7, t: 0.92 });
      root.add(M(G.cyl(6), mat(0xdff6ff, { r: 0.3 }), 0, 0.3, 0, 0.3, 0.2, 0.3));
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sh = M(G.oct(), ice, Math.cos(a) * 0.32, 0.42, Math.sin(a) * 0.32, 0.06, 0.18, 0.06); sh.rotation.z = Math.cos(a) * 0.4; sh.rotation.x = Math.sin(a) * 0.4; root.add(sh); }
      head.add(M(G.oct(), ice, 0, 0.55, 0, 0.34, 0.6, 0.34));
      head.add(M(G.oct(), mat(0xffffff, { e: 0x7ad8ff, ei: 2 }), 0, 0.55, 0, 0.12, 0.26, 0.12));
      const orb = new THREE.Group();
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; orb.add(M(G.oct(), glow, Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55, 0.09, 0.18, 0.09)); orb.add(M(G.torus(), steel, Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55, 0.12, 0.12, 0.4)); }
      head.add(orb); spin.push(orb); float = head;
      muzzle.position.set(0, 0.55, 0);
      break;
    }
    case 'tesla': {
      const copper = MAT.copper();
      root.add(M(G.cyl(10), copper, 0, 0.6, 0, 0.16, 0.8, 0.16));
      for (const sx of [-1, 1]) { root.add(M(G.box(), dark, sx * 0.3, 0.42, 0, 0.14, 0.44, 0.2)); lamps(root, glow, sx * 0.3 - 0.0, 0.5, -0.11, 1); for (let i = 0; i < 3; i++) root.add(M(G.box(), MAT.slot(), sx * 0.375, 0.32 + i * 0.1, 0, 0.012, 0.05, 0.14)); }
      for (let i = 0; i < 9; i++) root.add(M(G.cyl(12), copper, 0, 0.32 + i * 0.075, 0, 0.21, 0.035, 0.21));   // обмотка
      const coils = new THREE.Group();
      for (let i = 0; i < 3; i++) { const t = M(G.torus(), steel, 0, 0.45 + i * 0.22, 0, 0.36 - i * 0.06, 0.36 - i * 0.06, 0.9); t.rotation.x = Math.PI / 2; coils.add(t); }
      root.add(coils); spin.push(coils);
      head.position.y = 1.15;
      head.add(M(G.sph(1), glow, 0, 0, 0, 0.22, 0.22, 0.22));
      head.add(M(G.torus(), MAT.shine(), 0, 0, 0, 0.3, 0.3, 0.5));
      muzzle.position.set(0, 0, 0);
      break;
    }
    case 'rocket': {
      ringMount(0.0, 0.42);
      head.add(M(G.box(), dark, 0, 0.06, 0.12, 0.5, 0.18, 0.4));
      gun.add(M(G.box(), main, 0, 0.18, 0.05, 0.88, 0.52, 0.66));
      gun.add(M(G.box(), MAT.shine(), 0, 0.445, 0.05, 0.9, 0.03, 0.66));
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
        const x = (c - 1) * 0.25, y = 0.07 + r * 0.23;
        tubeZ(gun, MAT.slot(), x, y + 0.04, -0.27, -0.29, 0.09, 10);
        const tip = M(G.cone(8), mat(0xf0f0f0, { r: 0.4 }), x, y + 0.04, -0.3, 0.065, 0.12, 0.065); tip.rotation.x = -Math.PI / 2; gun.add(tip);
        gun.add(M(G.box(), glow, x, y + 0.04, -0.37, 0.02, 0.02, 0.02));
      }
      for (const sx of [-1, 1]) gun.add(M(G.box(), MAT.amber(), sx * 0.45, 0.35, 0.1, 0.02, 0.06, 0.2));
      optic(gun, 0.32, 0.5, 0.15, 0.24);
      gun.rotation.x = 0.25;
      muzzle.position.set(0, 0.24, -0.45);
      break;
    }
    case 'rail': {
      ringMount(0.0, 0.38);
      head.add(M(G.box(), dark, 0, 0.12, 0.25, 0.62, 0.34, 0.52));
      head.add(M(G.box(), MAT.shine(), 0, 0.3, 0.25, 0.64, 0.03, 0.5));
      lamps(head, glow, -0.2, 0.2, -0.015, 5, 0.1);                   // конденсаторы
      for (const sx of [-1, 1]) { head.add(M(G.box(), main, sx * 0.34, 0.14, 0.25, 0.04, 0.3, 0.44)); for (let i = 0; i < 4; i++) head.add(M(G.box(), MAT.slot(), sx * 0.36, 0.14, 0.08 + i * 0.1, 0.01, 0.22, 0.03)); }
      gun.add(M(G.box(), MAT.gun(), 0, 0.18, -0.1, 0.32, 0.26, 0.4));
      for (const x of [-0.08, 0.08]) { gun.add(M(G.box(), MAT.gun(), x, 0.18, -0.75, 0.05, 0.15, 1.3)); gun.add(M(G.box(), MAT.copper(), x * 0.55, 0.18, -0.75, 0.012, 0.1, 1.28)); }
      for (let i = 0; i < 4; i++) { const z = -0.3 - i * 0.3; gun.add(M(G.box(), main, 0, 0.18, z, 0.28, 0.24, 0.06)); gun.add(M(G.box(), glow, 0, 0.31, z, 0.14, 0.02, 0.07)); }
      gun.add(M(G.box(), MAT.dark(), 0, 0.18, -1.42, 0.3, 0.26, 0.07));
      for (const x of [-0.1, 0.1]) gun.add(M(G.box(), glow, x, 0.18, -1.46, 0.03, 0.2, 0.02));
      muzzle.position.set(0, 0.18, -1.5);
      break;
    }
    case 'mortar': {
      root.add(M(G.cyl(10), main, 0, 0.35, 0, 0.55, 0.3, 0.55));
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; root.add(M(G.box(), MAT.dark(), Math.cos(a) * 0.5, 0.35, Math.sin(a) * 0.5, 0.12, 0.34, 0.12)); }
      head.position.y = 0.6;
      const tubeG = new THREE.Group(); tubeG.position.set(0, 0.2, -0.05); tubeG.rotation.x = -0.6; gun.add(tubeG);
      tubeG.add(M(G.cyl(14), MAT.gun(), 0, 0.3, 0, 0.21, 0.75, 0.21));
      for (let i = 0; i < 3; i++) tubeG.add(M(G.cyl(14), glow, 0, 0.1 + i * 0.2, 0, 0.235, 0.04, 0.235));
      tubeG.add(M(G.cyl(14), MAT.slot(), 0, 0.68, 0, 0.16, 0.02, 0.16));
      for (const sx of [-1, 1]) { head.add(M(G.box(), steel, sx * 0.26, 0.12, 0, 0.06, 0.3, 0.22)); tubeX(head, MAT.shine(), sx * 0.2, sx * 0.3, 0.2, -0.02, 0.05); }
      const orb = new THREE.Group(); orb.position.set(0, 0.95, 0.35);
      orb.add(M(G.sph(1), mat(0x1a0a3a, { e: 0x7a3aff, ei: 1.2 }), 0, 0, 0, 0.16, 0.16, 0.16));
      orb.add(M(G.torus(), glow, 0, 0, 0, 0.26, 0.26, 0.6));
      head.add(orb); spin.push(orb);
      muzzle.position.set(0, 0.62, -0.42);
      break;
    }
    case 'solar': {
      const goldM = mat(0xf2d27a, { r: 0.25, m: 0.9 });
      root.add(M(G.taper(), mat(0xfff4dc, { r: 0.35 }), 0, 0.95, 0, 0.32, 1.5, 0.32));
      for (let i = 0; i < 4; i++) root.add(M(G.box(), goldM, 0, 0.45 + i * 0.32, 0, 0.36 - i * 0.05, 0.04, 0.36 - i * 0.05));
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; const pnl = M(G.box(), mat(0x1a3a8a, { r: 0.2, m: 0.6, e: 0x1a4aff, ei: 0.3 }), Math.cos(a) * 0.42, 0.55, Math.sin(a) * 0.42, 0.28, 0.02, 0.18); pnl.rotation.y = -a; pnl.rotation.z = 0.5; root.add(pnl); }
      head.position.y = 1.95;
      head.add(M(G.sph(1), glow, 0, 0, 0, 0.22, 0.22, 0.22));
      const rr = new THREE.Group(); const t1 = M(G.torus(), goldM, 0, 0, 0, 0.38, 0.38, 0.6); t1.rotation.x = Math.PI / 2; rr.add(t1);
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; rr.add(M(G.oct(), glow, Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38, 0.06, 0.1, 0.06)); }
      head.add(rr); spin.push(rr);
      muzzle.position.set(0, 0, 0); float = head;
      break;
    }
    case 'mech': {
      for (const sx of [-1, 1]) {
        root.add(M(G.box(), dark, sx * 0.2, 0.48, 0, 0.16, 0.46, 0.2));
        root.add(M(G.box(), MAT.steel(), sx * 0.2, 0.3, -0.04, 0.2, 0.12, 0.3));
        { const _o = M(G.cyl(8), MAT.shine(), sx * 0.2, 0.62, 0, 0.09, 0.08, 0.09); _o.rotation.z = Math.PI / 2; root.add(_o); }
      }
      head.position.y = 0.85;
      head.add(M(G.box(), main, 0, 0.15, 0, 0.7, 0.44, 0.5));
      head.add(M(G.box(), MAT.shine(), 0, 0.38, 0, 0.72, 0.03, 0.52));
      head.add(M(G.box(), steel, 0, 0.47, -0.04, 0.3, 0.18, 0.3));
      head.add(M(G.box(), glow, 0, 0.48, -0.2, 0.22, 0.05, 0.02));
      optic(head, 0.12, 0.6, -0.02, 0.2);
      lamps(head, MAT.amber(), -0.24, 0.24, -0.255, 3, 0.07);
      for (const x of [-0.48, 0.48]) {
        head.add(M(G.box(), main, x, 0.12, 0.05, 0.22, 0.26, 0.42));
        drum(head, x + (x > 0 ? 0.0 : -0.2), 0.12, 0.2, 0.1);
        // спаренные автопушки с тормозами
        for (const dx of [-0.05, 0.05]) barrel(gun, x + dx, 0.12, -0.14, 0.52, 0.035, { brake: true, fins: 1 });
      }
      muzzle.position.set(0.48, 0.12, -0.78);
      break;
    }
    case 'nova': {
      root.add(M(G.cyl(6), steel, 0, 0.35, 0, 0.3, 0.3, 0.3));
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; root.add(M(G.box(), MAT.shine(), Math.cos(a) * 0.28, 0.55, Math.sin(a) * 0.28, 0.05, 0.3, 0.05)); }
      head.position.y = 1.05;
      head.add(M(G.ico(), mat(0xffffff, { e: d.glow, ei: 1.8 }), 0, 0, 0, 0.32, 0.32, 0.32));
      for (let i = 0; i < 3; i++) {
        const t = M(G.torus(), glow, 0, 0, 0, 0.55, 0.55, 0.5); t.rotation.set(i * 1.1, i * 0.7, 0);
        const holder = new THREE.Group(); holder.add(t); head.add(holder); spin.push(holder);
      }
      float = head; muzzle.position.set(0, 0, 0);
      break;
    }
    case 'archon':
    default: {
      const over = tier - 12;
      const hue = (0.88 + over * 0.07) % 1;
      const c = new THREE.Color().setHSL(hue, 0.85, 0.6).getHex();
      const core = mat(c, { e: c, ei: 1.6, r: 0.2 });
      const goldM = mat(0xf2d27a, { r: 0.25, m: 0.9 });
      root.add(M(G.cyl(8), goldM, 0, 0.32, 0, 0.35, 0.25, 0.35));
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; root.add(M(G.box(), goldM, Math.cos(a) * 0.36, 0.5, Math.sin(a) * 0.36, 0.05, 0.2, 0.05)); }
      head.position.y = 1.1;
      head.add(M(G.dod(), core, 0, 0, 0, 0.36, 0.36, 0.36));
      const crown = new THREE.Group();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; crown.add(M(G.cone(5), mat(0xfff07a, { e: 0xffc23a, ei: 1.0, m: 0.9 }), Math.cos(a) * 0.5, 0.2, Math.sin(a) * 0.5, 0.08, 0.35, 0.08)); }
      head.add(crown); spin.push(crown);
      const orbit = new THREE.Group();
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; orbit.add(M(G.box(), glow, Math.cos(a) * 0.75, -0.1, Math.sin(a) * 0.75, 0.12, 0.12, 0.12)); }
      head.add(orbit); spin.push(orbit);
      float = head; muzzle.position.set(0, 0, 0);
      if (over > 0) root.scale.setScalar(1 + Math.min(over, 10) * 0.04);
      break;
    }
  }
  gun.add(muzzle);
  // V8: визуальная прогрессия тиров — всё запекается в общие меши (draw calls не растут)
  {
    const ht = hybrid ? Math.max(tier, hybrid.legendary || hybrid.triple ? 10 : 7) : tier;
    const tScale = (ht >= 10 ? 1.27 : ht >= 7 ? 1.17 : ht >= 4 ? 1.1 : 1.0) * 0.92;   // V11: чуть компактнее — больше воздуха между турелями
    if (ht >= 4) { // клёпаные бронеплиты, бронзовые кромки, вентиляционные решётки
      const plate = ht >= 7 ? MAT.steel() : MAT.brass();
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const p = M(G.box(), plate, Math.cos(a) * 0.64, 0.08, Math.sin(a) * 0.64, 0.2, 0.15, 0.05); p.rotation.y = -a + Math.PI / 2; root.add(p);
        root.add(M(G.sph(0), MAT.shine(), Math.cos(a) * 0.675, 0.12, Math.sin(a) * 0.675, 0.022, 0.022, 0.022)); }
      for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) head.add(M(G.box(), dark, sx * 0.33, 0.06 + k * 0.07, 0.18, 0.03, 0.035, 0.22));
    }
    if (ht >= 4) { // V9: механика — сенсорные линзы, рёбра охлаждения на корме, боковые канистры (всё запекается в uber-меш)
      const lens = mat(glowC, { e: glowC, ei: 2.2, r: 0.15 });
      for (const sx of [-1, 1]) { tubeZ(head, MAT.dark(), sx * 0.24, 0.42, -0.02, -0.12, 0.05, 10); tubeZ(head, MAT.glass(), sx * 0.24, 0.42, -0.12, -0.13, 0.042, 10); tubeZ(head, lens, sx * 0.24, 0.42, -0.13, -0.135, 0.026, 8); }
      for (let k = 0; k < 5; k++) head.add(M(G.box(), k % 2 ? steel : dark, -0.16 + k * 0.08, 0.2, 0.4, 0.035, 0.26, 0.12));
      { // V10: вращающаяся турбина охлаждения на корме пьедестала
        root.add(M(G.cyl(10), dark, 0, 0.255, 0.5, 0.17, 0.03, 0.17));
        const fan = new THREE.Group(); fan.position.set(0, 0.29, 0.5);
        for (let b = 0; b < 6; b++) { const a = b / 6 * Math.PI * 2; const bl = M(G.box(), MAT.shine(), Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08, 0.13, 0.012, 0.05); bl.rotation.y = -a; bl.rotation.x = 0.5; fan.add(bl); }
        fan.add(M(G.cyl(8), glow, 0, 0.01, 0, 0.035, 0.03, 0.035));
        root.add(fan); spin.push(fan); }
      if (ht >= 7) for (const sx of [-1, 1]) { tubeZ(root, MAT.steel(), sx * 0.5, 0.36, 0.22, -0.12, 0.07, 10); tubeZ(root, glow, sx * 0.5, 0.36, 0.05, 0.0, 0.075, 10); tubeZ(root, MAT.brass(), sx * 0.5, 0.36, -0.12, -0.15, 0.05, 8); }
      if (ht >= 7 && (kind === 'shell' || kind === 'rocket' || kind === 'rail')) { // бронированная маска орудия
        gun.add(M(G.box(), main, 0, 0.17, -0.2, 0.62, 0.3, 0.09)); gun.add(M(G.box(), dark, 0, 0.17, -0.25, 0.5, 0.22, 0.03));
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const rv = M(G.cyl(6), MAT.shine(), sx * 0.26, 0.17 + sy * 0.11, -0.25, 0.02, 0.02, 0.02); rv.rotation.x = Math.PI / 2; gun.add(rv); }
      }
    }
    if (ht >= 7) { // светящиеся энергоканалы и парящее кольцо-стабилизатор
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 4; const c = M(G.box(), glow, Math.cos(a) * 0.56, 0.2, Math.sin(a) * 0.56, 0.05, 0.22, 0.05); root.add(c); }
      const cap = new THREE.Group();
      const cr = M(G.hair(), glow, 0, 1.25, 0, 0.42, 0.42, 0.42); cr.rotation.x = Math.PI / 2; cap.add(cr);
      cap.add(M(G.oct(), mat(0xffffff, { e: glowC, ei: 1.8, r: 0.08, m: 0.2 }), 0, 1.25, 0, 0.07, 0.13, 0.07));
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; cap.add(M(G.oct(), rarity, Math.cos(a) * 0.42, 1.25, Math.sin(a) * 0.42, 0.06, 0.1, 0.06)); }
      root.add(cap); spin.push(cap);
    }
    if (ht >= 10) { // монументальная вершина: золото/плазма, аура и орбитальные узлы
      const gold = mat(0xffd34a, { e: 0xffa020, ei: 0.7, r: 0.2, m: 1 });
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const cc = M(G.box(), gold, Math.cos(a) * 0.74, 0.07, Math.sin(a) * 0.74, 0.14, 0.1, 0.1); cc.rotation.y = -a; root.add(cc); }
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; root.add(M(G.cone(4), gold, Math.cos(a) * 0.74, 0.28, Math.sin(a) * 0.74, 0.06, 0.22, 0.06)); }
      const aura = M(G.hair(), mat(0xfff0a0, { e: 0xffc040, ei: 2.0 }), 0, 0.05, 0, 0.8, 0.8, 0.8); aura.rotation.x = Math.PI / 2; root.add(aura);
      const orb = new THREE.Group();
      for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; orb.add(M(G.oct(), mat(0xffffff, { e: glowC, ei: 2.6 }), Math.cos(a) * 0.86, 0.75 + (i % 2) * 0.25, Math.sin(a) * 0.86, 0.09, 0.15, 0.09)); }
      root.add(orb); spin.push(orb);
    }
    root.scale.multiplyScalar(tScale);
    root.userData.tScale = root.scale.x;
  }
  let hyb: THREE.Group | null = null, hybRoot: THREE.Group | null = null;
  if (hybrid) { const r = hybridGear(hybrid, head, root, spin); hyb = r.hyb; hybRoot = r.hybRoot; }
  if (golden) {
    const gm = mat(0xffd34a, { e: 0xffb02a, ei: 2.2, r: 0.2, m: 1 });
    const gr = M(G.hair(), gm, 0, 0.3, 0, 0.7, 0.7, 0.7); gr.rotation.x = Math.PI / 2; root.add(gr);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; root.add(M(G.sph(0), gm, Math.cos(a) * 0.6, 0.225, Math.sin(a) * 0.6, 0.035, 0.035, 0.035)); }
    const sparks = new THREE.Group();
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; sparks.add(M(G.oct(), gm, Math.cos(a) * 0.72, 0.9 + (i % 2) * 0.35, Math.sin(a) * 0.72, 0.07, 0.12, 0.07)); }
    root.add(sparks); spin.push(sparks);
  }
  // V7: вся «железная» часть — 2 меша (пьедестал + голова со стволами), текстурные накладки гибрида — отдельно
  const rootMesh = uberBake(root, 'U_r' + tier + hk + (golden ? 'g' : ''), new Set([head, ...(hybRoot ? [hybRoot] : [])]), spin);
  if (rootMesh) rootMesh.castShadow = true;
  uberBake(head, 'U_h' + tier + hk, new Set([...(hyb ? [hyb] : [])]), spin);
  // V5: тени отбрасывают только пьедестал и корпус — детали головы/стволов без теневого прохода (−draw calls)
  head.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
  for (const sp of spin) sp.traverse(o => { o.castShadow = false; });
  const badge = new THREE.Sprite(badgeMaterial(tier, golden));
  badge.scale.set(0.42, 0.42, 1);
  badge.position.set(0.45, 1.75, 0.35);
  badge.renderOrder = 10;
  root.add(badge);
  root.traverse(o => { if ((o as THREE.Mesh).isMesh && o !== rootMesh) o.castShadow = false; });
  return { root, head, muzzle, spin: [], float, recoil: undefined, badge, baseY: head.position.y };
}

// ---------- Монстры ----------
export interface MonsterVisual { root: THREE.Group; body: THREE.Object3D; flashMats: THREE.MeshStandardMaterial[]; wings?: THREE.Object3D[]; weak?: THREE.Object3D; aura?: THREE.Mesh; shield?: THREE.Object3D; ring?: THREE.Object3D; eyeMats?: THREE.MeshStandardMaterial[] }

export function makeMonster(kind: MonsterKind, palette: number[], bossIdx = 0, opt?: { rank: number; stage: number; elite: boolean; champ?: boolean }): MonsterVisual {
  if (kind !== 'boss' && isCrowdKind(kind)) return makeCrowdMonster(kind, palette, opt);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const flashMats: THREE.MeshStandardMaterial[] = [];
  const own = (color: number, o: { r?: number; m?: number; e?: number; ei?: number } = {}) => {
    const m = mat(color, o).clone(); flashMats.push(m); return m;
  };
  const white = mat(0xffffff, { r: 0.3 });
  const black = mat(0x111111, { r: 0.3 });
  const eyeMats: THREE.MeshStandardMaterial[] = []; const bossEyeCache = new Map<number, THREE.MeshStandardMaterial>();
  const bossEyeMat = (c: number) => { let em = bossEyeCache.get(c); if (!em) { em = mat(c, { e: c, ei: 2.6 }).clone(); em.userData.base = c; bossEyeCache.set(c, em); eyeMats.push(em); } return em; };
  const eyes = (y: number, z: number, s: number, sep: number, glowC?: number) => {
    for (const x of [-sep, sep]) {
      if (glowC) { const bs = kind === 'boss' ? s * 1.35 : s; body.add(M(G.sph(0), kind === 'boss' ? bossEyeMat(glowC) : mat(glowC, { e: glowC, ei: 2 }), x, y, z, bs, bs, bs)); }
      else { body.add(M(G.sph(1), white, x, y, z, s, s, s)); body.add(M(G.sph(0), black, x, y, z - s * 0.6, s * 0.5, s * 0.5, s * 0.5)); }
    }
  };
  let wings: THREE.Object3D[] | undefined;
  let weak: THREE.Object3D | undefined, aura: THREE.Mesh | undefined, shield: THREE.Object3D | undefined, ring: THREE.Object3D | undefined;
  const glowM = (c: number, ei = 2) => mat(c, { e: c, ei });
  switch (kind) {
    case 'shield': {
      const m = own(palette[1], { r: 0.5 }); const steel = own(0x6a7480, { r: 0.3, m: 0.85 });
      body.add(MR(m, 0, 0.7, 0, 0.62, 0.75, 0.5)); body.add(MR(steel, 0, 1.25, 0, 0.42, 0.38, 0.42));
      body.add(MR(glowM(0x5ae0ff), 0, 1.25, -0.22, 0.28, 0.06, 0.02));
      for (const sx of [-1, 1]) body.add(MR(steel, sx * 0.22, 0.18, 0, 0.2, 0.36, 0.26));
      const sh = new THREE.Group(); sh.position.set(0, 0.8, -0.48);
      sh.add(MR(mat(0x3a4a6a, { r: 0.3, m: 0.8 }), 0, 0, 0, 1.0, 1.15, 0.1));
      sh.add(MR(mat(0x1a4a7a, { e: 0x1a6aff, ei: 0.6 }), 0, 0, -0.05, 0.84, 0.98, 0.03));
      sh.add(MR(shieldPanelMaterial(), 0, 0, -0.085, 0.9, 1.04, 0.02));
      sh.add(M(G.oct(), glowM(0xffffff), 0, 0, -0.1, 0.14, 0.2, 0.06));
      body.add(sh); shield = sh;
      break;
    }
    case 'shaman': {
      const m = own(palette[0], { r: 0.6 }); const robe = own(0x3a2a5a, { r: 0.8 });
      body.add(M(G.cone(8), robe, 0, 0.6, 0, 0.45, 1.2, 0.45)); body.add(M(G.sph(1), m, 0, 1.35, 0, 0.26, 0.26, 0.26));
      body.add(M(G.cone(6), robe, 0, 1.7, 0, 0.24, 0.45, 0.24));
      eyes(1.38, -0.22, 0.06, 0.1, 0x5aff8a);
      body.add(M(G.cyl(6), mat(0x6a4a2a, { r: 0.9 }), 0.42, 0.9, -0.1, 0.04, 1.6, 0.04));
      body.add(M(G.ico(), glowM(0x5aff8a, 2.4), 0.42, 1.78, -0.1, 0.14, 0.14, 0.14));
      const rg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), new THREE.MeshBasicMaterial({ color: 0x5aff8a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      rg.rotation.x = -Math.PI / 2; rg.position.y = 0.06; root.add(rg); ring = rg;
      break;
    }
    case 'berserk': {
      const m = own(0xc83a2a, { r: 0.5 });
      body.add(MR(m, 0, 0.75, 0.05, 0.44, 0.6, 0.36)); body.add(MR(m, 0, 1.18, -0.06, 0.32, 0.3, 0.3));
      for (const sx of [-1, 1]) { body.add(MR(m, sx * 0.3, 0.75, -0.15, 0.12, 0.55, 0.12)); body.add(MR(mat(0x2a1a14), sx * 0.13, 0.25, 0, 0.13, 0.5, 0.15)); body.add(M(G.cone(5), mat(0xd8d8d8, { m: 0.9, r: 0.2 }), sx * 0.3, 0.55, -0.42, 0.05, 0.4, 0.05)); }
      eyes(1.22, -0.21, 0.05, 0.08, 0xffa020);
      for (let i = 0; i < 4; i++) body.add(M(G.cone(4), glowM(0xff7a1a, 1.8), (i - 1.5) * 0.08, 1.42, 0.04 + i * 0.04, 0.05, 0.22, 0.05));
      body.rotation.x = 0.25;
      break;
    }
    case 'titan': {
      const m = own(0x5a606e, { r: 0.35, m: 0.85 }); const core = own(palette[2], { r: 0.5 });
      body.add(MR(core, 0, 1.2, 0, 1.4, 1.3, 1.0)); body.add(MR(m, 0, 1.25, -0.52, 1.5, 1.2, 0.14));
      body.add(MR(m, 0, 2.05, -0.05, 0.7, 0.5, 0.65)); body.add(MR(glowM(0xff4a2a), 0, 2.05, -0.39, 0.46, 0.08, 0.03));
      for (const sx of [-1, 1]) { body.add(MR(m, sx * 1.0, 1.55, 0, 0.6, 0.5, 0.75)); body.add(MR(core, sx * 1.0, 0.95, 0, 0.42, 0.9, 0.5)); body.add(MR(m, sx * 1.0, 0.42, -0.08, 0.55, 0.4, 0.6)); body.add(MR(m, sx * 0.4, 0.32, 0, 0.5, 0.64, 0.6)); for (let i = 0; i < 3; i++) body.add(M(G.cone(4), mat(0xd0d4dc, { m: 0.9, r: 0.2 }), sx * (0.85 + i * 0.13), 1.88, 0, 0.06, 0.26, 0.06)); }
      for (let i = 0; i < 4; i++) body.add(M(G.cyl(6), mat(0xc0c8d4, { m: 0.95, r: 0.2 }), (i % 2 ? -1 : 1) * 0.5, 0.9 + Math.floor(i / 2) * 0.6, -0.6, 0.06, 0.04, 0.06));
      break;
    }
    case 'slime': {
      const m = own(palette[0], { r: 0.25, m: 0.05 });
      body.add(M(G.sph(2), m, 0, 0.42, 0, 0.55, 0.42, 0.55));
      body.add(M(G.sph(1), mat(0xffffff, { r: 0.1, t: 0.5 }), -0.18, 0.62, -0.2, 0.12, 0.08, 0.1));
      body.add(M(G.ico(), mat(palette[0], { e: palette[0], ei: 1.2 }), 0, 0.4, 0.05, 0.16, 0.16, 0.16));
      for (const x of [-0.2, 0.2]) { const h = M(G.cone(5), mat(0xffe08a, { r: 0.4 }), x, 0.8, 0, 0.06, 0.18, 0.06); h.rotation.z = x * 1.2; body.add(h); }
      eyes(0.5, -0.42, 0.11, 0.18);
      body.add(MR(black, 0, 0.33, -0.5, 0.18, 0.04, 0.02));
      break;
    }
    case 'brute': {
      const m = own(palette[1], { r: 0.6 });
      body.add(MR(m, 0, 0.75, 0, 0.9, 0.85, 0.7));
      body.add(MR(m, 0, 1.35, -0.05, 0.6, 0.45, 0.55));
      body.add(MR(m, -0.6, 0.65, 0, 0.28, 0.75, 0.3));
      body.add(MR(m, 0.6, 0.65, 0, 0.28, 0.75, 0.3));
      body.add(MR(mat(0x3a2a20), -0.22, 0.18, 0, 0.26, 0.36, 0.3));
      body.add(MR(mat(0x3a2a20), 0.22, 0.18, 0, 0.26, 0.36, 0.3));
      const horn = mat(0xf4ead2, { r: 0.4 });
      const h1 = M(G.cone(6), horn, -0.32, 1.7, -0.05, 0.09, 0.4, 0.09); h1.rotation.z = 0.5; body.add(h1);
      const h2 = M(G.cone(6), horn, 0.32, 1.7, -0.05, 0.09, 0.4, 0.09); h2.rotation.z = -0.5; body.add(h2);
      eyes(1.4, -0.33, 0.07, 0.14, 0xffd23a);
      const pad = mat(0x5a5f6a, { r: 0.3, m: 0.85 });
      for (const sx of [-1, 1]) { body.add(M(G.sph(1), pad, sx * 0.6, 1.1, 0, 0.26, 0.2, 0.26)); body.add(M(G.cone(5), horn, sx * 0.66, 1.3, 0, 0.06, 0.24, 0.06)); }
      body.add(MR(pad, 0, 0.85, -0.37, 0.6, 0.4, 0.06));
      break;
    }
    case 'golem': {
      const stone = own(0x8a8f99, { r: 0.85 });
      const armor = own(palette[2], { r: 0.3, m: 0.85 });
      body.add(MR(stone, 0, 0.95, 0, 1.2, 1.0, 0.85));
      body.add(MR(armor, 0, 1.0, -0.45, 1.0, 0.75, 0.12));
      body.add(MR(stone, 0, 1.7, 0, 0.6, 0.5, 0.6));
      body.add(MR(armor, -0.8, 1.0, 0, 0.42, 1.0, 0.5));
      body.add(MR(armor, 0.8, 1.0, 0, 0.42, 1.0, 0.5));
      body.add(MR(stone, -0.3, 0.25, 0, 0.42, 0.5, 0.5));
      body.add(MR(stone, 0.3, 0.25, 0, 0.42, 0.5, 0.5));
      eyes(1.75, -0.31, 0.07, 0.14, 0x5affff);
      for (let i = 0; i < 3; i++) { const cr = M(G.oct(), mat(0x5affff, { e: 0x2ad8ff, ei: 1.5 }), (i - 1) * 0.35, 1.6 + (i % 2) * 0.15, 0.4, 0.12, 0.32, 0.12); cr.rotation.x = -0.4; body.add(cr); }
      body.add(MR(mat(0x5affff, { e: 0x2ad8ff, ei: 1.5 }), 0, 1.0, -0.52, 0.2, 0.2, 0.04));
      break;
    }
    case 'flyer': {
      const m = own(palette[1], { r: 0.4 });
      body.position.y = 1.5;
      body.add(M(G.sph(1), m, 0, 0, 0, 0.42, 0.38, 0.42));
      const wm = own(palette[0], { r: 0.5 });
      const wl = new THREE.Group(); wl.add(MR(wm, -0.45, 0, 0, 0.8, 0.05, 0.45)); wl.position.x = -0.3;
      const wr = new THREE.Group(); wr.add(MR(wm, 0.45, 0, 0, 0.8, 0.05, 0.45)); wr.position.x = 0.3;
      body.add(wl, wr); wings = [wl, wr];
      eyes(0.08, -0.36, 0.09, 0.15);
      for (const x of [-0.18, 0.18]) { const h = M(G.cone(5), mat(0x2a1a2a), x, 0.42, 0, 0.06, 0.28, 0.06); h.rotation.z = -x * 1.5; body.add(h); }
      const tail = M(G.cone(5), m, 0, -0.05, 0.5, 0.1, 0.5, 0.1); tail.rotation.x = Math.PI / 2; body.add(tail);
      break;
    }
    case 'goblin': {
      const g = own(0xffcc33, { r: 0.2, m: 0.9, e: 0x7a5000, ei: 0.4 });
      body.add(M(G.sph(1), g, 0, 0.5, 0, 0.36, 0.42, 0.36));
      body.add(M(G.sph(1), g, 0, 0.98, 0, 0.26, 0.24, 0.26));
      const ear = M(G.cone(4), g, -0.32, 1.02, 0, 0.07, 0.3, 0.07); ear.rotation.z = 1.2; body.add(ear);
      const ear2 = M(G.cone(4), g, 0.32, 1.02, 0, 0.07, 0.3, 0.07); ear2.rotation.z = -1.2; body.add(ear2);
      body.add(M(G.sph(1), mat(0x8a5a2a, { r: 0.9 }), 0, 0.6, 0.38, 0.3, 0.3, 0.3));
      eyes(1.0, -0.22, 0.06, 0.1);
      break;
    }
    case 'boss': {
      const pc = palette[bossIdx % palette.length];
      const main = own(pc, { r: 0.45, m: 0.2 });
      const dark = own(0x2a2a3a, { r: 0.3, m: 0.9 });
      let weakY = 1.0, weakZ = -0.9;
      const _up = new THREE.Vector3(0, 1, 0);
      const P = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) => { const ms = M(g, m, x, y, z, sx, sy, sz); ms.rotation.set(rx, ry, rz); body.add(ms); return ms; };
      /** Точёная конечность между двумя точками (капсула / конус / сужающийся цилиндр). */
      const limb = (m: THREE.Material, a: [number, number, number], b: [number, number, number], r: number, g: THREE.BufferGeometry = G.pill()) => {
        const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b); const len = va.distanceTo(vb) + r * 1.2;
        const ms = M(g, m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r * 2, len, r * 2);
        ms.quaternion.setFromUnitVectors(_up, vb.sub(va).normalize()); body.add(ms); return ms;
      };
      switch (bossIdx % 5) {
        case 0: { // Лесной Древень — точёный дуб-страж: корни, узловатые руки, пышная крона
          const bark = own(0x6a4428, { r: 0.9 }); const barkD = own(0x4a2e1a, { r: 0.95 }); const leaf = own(0x3fae4a, { r: 0.7 }); const moss = own(0x8ad04a, { r: 0.8 }); const fly = glowM(0xffe27a, 1.6);
          P(G.lathe('trunk', LP.trunk), bark, 0, 1.25, 0, 1.3, 2.5, 1.15);
          for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + 0.3; limb(barkD, [Math.cos(a) * 0.36, 0.42, Math.sin(a) * 0.32], [Math.cos(a) * 0.9, 0.05, Math.sin(a) * 0.8], 0.1); }
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; P(G.pill(), barkD, Math.cos(a) * 0.37, 1.35, Math.sin(a) * 0.33, 0.09, 1.3, 0.09); }
          P(G.sph(2), black, 0, 1.74, -0.33, 0.3, 0.2, 0.1); P(G.sph(1), black, 0, 1.38, -0.37, 0.16, 0.09, 0.06);
          P(G.pill('x'), barkD, 0, 1.92, -0.38, 0.5, 0.1, 0.12);
          for (const sx of [-1, 1]) {
            limb(bark, [sx * 0.32, 2.05, 0], [sx * 0.95, 2.3, -0.1], 0.17); limb(bark, [sx * 0.95, 2.3, -0.1], [sx * 1.25, 1.45, -0.3], 0.14);
            for (let k = -1; k <= 1; k++) limb(barkD, [sx * 1.25, 1.45, -0.3], [sx * (1.3 + k * 0.1), 1.08, -0.4 - k * 0.06], 0.05, G.cone(8));
            limb(barkD, [sx * 0.95, 2.3, -0.1], [sx * 1.15, 2.75, 0.05], 0.07, G.cone(8));
            P(G.sph(2), leaf, sx * 1.05, 2.55, 0, 0.4, 0.34, 0.4); P(G.sph(2), moss, sx * 0.55, 2.15, -0.05, 0.3, 0.16, 0.3);
          }
          P(G.sph(2), leaf, 0, 2.78, 0.05, 0.95, 0.72, 0.85); P(G.sph(2), leaf, -0.55, 3.05, 0.2, 0.55, 0.45, 0.55); P(G.sph(2), leaf, 0.55, 3.0, -0.1, 0.5, 0.45, 0.5); P(G.sph(2), moss, 0, 3.3, 0.1, 0.42, 0.32, 0.4);
          for (let i = 0; i < 6; i++) P(G.sph(1), fly, Math.cos(i * 1.3) * 0.85, 2.7 + Math.sin(i) * 0.35, Math.sin(i * 1.3) * 0.75, 0.07, 0.07, 0.07);
          eyes(1.76, -0.42, 0.1, 0.19, 0x9aff5a); weakY = 1.2; weakZ = -0.48;
          break;
        }
        case 1: { // Песчаный Колосс — точёный песчаниковый джаггернаут с золотом и бирюзовым ядром
          const sand = own(0xd8b070, { r: 0.85 }); const sandD = own(0xb08850, { r: 0.9 }); const gold = own(0xffc84a, { r: 0.25, m: 0.95 }); const lapis = own(0x2a5ab8, { r: 0.3, m: 0.6 }); const tq = glowM(0x3ae8d8, 2.2);
          for (const sx of [-1, 1]) { // ноги: мощное бедро, золотые поножи, тяжёлая стопа
            limb(sand, [sx * 0.42, 1.05, 0], [sx * 0.5, 0.5, -0.05], 0.27);
            P(G.tcyl(), gold, sx * 0.5, 0.34, -0.06, 0.27, 0.46, 0.29, Math.PI);
            P(G.sph(2), sandD, sx * 0.52, 0.1, -0.14, 0.3, 0.13, 0.4); P(G.sph(1), gold, sx * 0.49, 0.66, -0.28, 0.13, 0.13, 0.09);
          }
          P(G.lathe('pelvis', LP.pelvis), sand, 0, 1.12, 0, 1.25, 0.62, 0.95);
          P(G.torus(), gold, 0, 1.3, 0, 0.66, 0.52, 0.9, Math.PI / 2); P(G.torus(), lapis, 0, 1.2, 0, 0.64, 0.5, 0.6, Math.PI / 2);
          for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.42; P(G.sph(1), i % 2 ? lapis : tq, Math.cos(a) * 0.64, 1.3, Math.sin(a) * 0.5, 0.07, 0.09, 0.05); }
          P(G.lathe('chest', LP.chest), sand, 0, 1.92, 0, 1.8, 1.15, 1.1);
          P(G.sph(2), gold, 0, 1.98, -0.42, 0.62, 0.48, 0.16);
          for (const sx of [-1, 1]) P(G.pill('x'), lapis, sx * 0.3, 1.66, -0.47, 0.42, 0.08, 0.08, 0, 0, sx * 0.45);
          P(G.sph(1), tq, 0, 1.98, -0.57, 0.2, 0.2, 0.12); P(G.torus(), gold, 0, 1.98, -0.56, 0.27, 0.27, 0.6);
          for (const sx of [-1, 1]) { // валуны-наплечники, руки, латные кулаки
            P(G.sph(2), sand, sx * 1.08, 2.2, 0, 0.5, 0.44, 0.5); P(G.torus(), gold, sx * 1.08, 2.06, 0, 0.47, 0.47, 0.6, Math.PI / 2);
            for (let k = 0; k < 3; k++) P(G.cone(8), sandD, sx * (0.9 + k * 0.17), 2.62 - Math.abs(k - 1) * 0.08, 0.04, 0.07, 0.26, 0.07, 0, 0, -sx * 0.35);
            limb(sand, [sx * 1.12, 2.0, 0], [sx * 1.3, 1.42, -0.05], 0.22);
            P(G.tcyl(), gold, sx * 1.34, 1.08, -0.1, 0.27, 0.62, 0.27); P(G.torus(), lapis, sx * 1.34, 0.86, -0.1, 0.28, 0.28, 0.6, Math.PI / 2);
            P(G.sph(2), sandD, sx * 1.36, 0.62, -0.14, 0.34, 0.31, 0.34); P(G.torus(), gold, sx * 1.36, 0.66, -0.36, 0.2, 0.16, 0.5);
            for (let k = 0; k < 2; k++) P(G.oct(), tq, sx * (1.78 + k * 0.2), 2.0 + k * 0.45, 0.2 - k * 0.3, 0.09, 0.2, 0.09, 0, 0, sx * 0.3);
          }
          P(G.sph(2), sand, 0, 2.64, -0.08, 0.36, 0.38, 0.36); // голова-шлем фараона
          P(G.sph(2), gold, 0, 2.76, 0.06, 0.43, 0.38, 0.4);
          for (const sx of [-1, 1]) { P(G.pill(), gold, sx * 0.38, 2.36, 0.02, 0.17, 0.6, 0.15, 0, 0, sx * 0.12); for (let k = 0; k < 3; k++) P(G.torus(), lapis, sx * (0.38 + k * 0.012), 2.52 - k * 0.15, 0.02, 0.1, 0.09, 0.5, Math.PI / 2); }
          P(G.pill('x'), gold, 0, 2.76, -0.36, 0.62, 0.09, 0.1);
          P(G.cone(8), gold, 0, 3.08, -0.3, 0.07, 0.26, 0.07, -0.3); P(G.sph(1), tq, 0, 2.95, -0.37, 0.06, 0.06, 0.05);
          P(G.cone(8), gold, 0, 2.2, -0.32, 0.09, 0.32, 0.08, Math.PI); P(G.pill('x'), lapis, 0, 2.34, -0.34, 0.16, 0.05, 0.05);
          eyes(2.64, -0.4, 0.07, 0.13, 0xffc23a); weakY = 1.98; weakZ = -0.64;
          break;
        }
        case 2: { // Владыка Магмы — базальтовый исполин с вулканами на плечах и лавовыми жилами
          const rock = own(0x2a1a18, { r: 0.85 }); const rock2 = own(0x3e2820, { r: 0.9 }); const horn = own(0x1a1010, { r: 0.4 }); const lava = glowM(0xff5a1a, 2.4);
          for (const sx of [-1, 1]) { limb(rock, [sx * 0.4, 1.05, 0], [sx * 0.48, 0.28, -0.05], 0.26); P(G.sph(2), rock2, sx * 0.5, 0.1, -0.12, 0.3, 0.14, 0.38); P(G.sph(1), lava, sx * 0.46, 0.62, -0.27, 0.08, 0.08, 0.05); }
          P(G.lathe('pelvis', LP.pelvis), rock2, 0, 1.12, 0, 1.15, 0.58, 0.9);
          P(G.lathe('chest', LP.chest), rock, 0, 1.88, 0, 1.8, 1.2, 1.15);
          P(G.sph(1), lava, 0, 1.92, -0.5, 0.24, 0.24, 0.14);
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; P(G.pill(), lava, Math.cos(a) * 0.4, 1.92 + Math.sin(a) * 0.36, -0.44, 0.05, 0.34, 0.05, 0, 0, a + Math.PI / 2); }
          for (const sx of [-1, 1]) {
            P(G.lathe('volc', LP.volcano), rock2, sx * 1.1, 2.22, 0, 0.8, 0.6, 0.8); P(G.sph(1), lava, sx * 1.1, 2.52, 0, 0.16, 0.07, 0.16);
            limb(rock, [sx * 1.1, 2.0, 0], [sx * 1.32, 1.38, -0.1], 0.22); limb(rock2, [sx * 1.32, 1.38, -0.1], [sx * 1.3, 0.9, -0.25], 0.2);
            P(G.sph(1), rock2, sx * 1.3, 0.66, -0.3, 0.34, 0.32, 0.34);
            for (let k = -1; k <= 1; k++) P(G.sph(1), lava, sx * 1.3 + k * 0.13, 0.72, -0.6, 0.06, 0.06, 0.05);
            limb(horn, [sx * 0.22, 2.84, 0], [sx * 0.6, 3.08, 0.05], 0.1, G.tcyl()); limb(horn, [sx * 0.6, 3.08, 0.05], [sx * 0.72, 3.5, 0.15], 0.075, G.cone(8));
          }
          P(G.sph(2), rock, 0, 2.64, -0.1, 0.36, 0.36, 0.34); P(G.sph(1), rock2, 0, 2.44, -0.22, 0.28, 0.16, 0.24);
          P(G.pill('x'), lava, 0, 2.46, -0.43, 0.3, 0.06, 0.06);
          for (let i = 0; i < 5; i++) P(G.cone(6), lava, (i - 2) * 0.14, 3.0 - Math.abs(i - 2) * 0.05, 0.08, 0.05, 0.26, 0.05);
          eyes(2.68, -0.4, 0.08, 0.15, 0xffe05a); weakY = 1.92; weakZ = -0.62;
          break;
        }
        case 3: { // Ледяной Левиафан — змей с точёной ледяной головой, клыками и кристальным гребнем
          const ice = own(0x7ac8ff, { r: 0.2, m: 0.3 }); const belly = own(0xd8f4ff, { r: 0.3 }); const crys = mat(0xdff8ff, { e: 0x5ad8ff, ei: 1.4, t: 0.9 });
          for (let i = 0; i < 5; i++) { P(G.sph(2), ice, 0, 0.5 + i * 0.32, 0.9 - i * 0.38, 0.62 - i * 0.04, 0.55, 0.62 - i * 0.04); P(G.sph(1), belly, 0, 0.42 + i * 0.32, 0.5 - i * 0.38, 0.4 - i * 0.03, 0.3, 0.2); }
          limb(ice, [0, 0.45, 1.2], [0, 0.35, 2.0], 0.3, G.cone(8));
          P(G.sph(2), ice, 0, 2.1, -0.95, 0.42, 0.34, 0.55); P(G.sph(2), ice, 0, 2.0, -1.36, 0.28, 0.2, 0.32);
          P(G.sph(2), dark, 0, 1.8, -1.2, 0.3, 0.11, 0.4);
          for (const sx of [-1, 1]) {
            for (let k = 0; k < 2; k++) P(G.cone(6), belly, sx * (0.11 + k * 0.08), 1.9, -1.5 + k * 0.14, 0.035, 0.15, 0.035, Math.PI);
            limb(crys, [sx * 0.3, 2.2, -0.75], [sx * 0.62, 2.45, -0.35], 0.07, G.cone(8));
            const f = P(G.oct(), crys, sx * 0.8, 1.1, 0.2, 0.15, 0.6, 0.35); f.rotation.z = sx * 1.1;
          }
          for (let i = 0; i < 6; i++) P(G.oct(), crys, 0, 1.0 + i * 0.3, 1.0 - i * 0.36, 0.12, 0.42, 0.12);
          for (let i = 0; i < 3; i++) P(G.oct(), crys, 0, 2.48 - i * 0.04, -1.1 + i * 0.22, 0.09, 0.3 - i * 0.05, 0.09, 0.4);
          eyes(2.18, -1.37, 0.08, 0.24, 0x7af0ff); weakY = 1.4; weakZ = -0.75;
          break;
        }
        default: { // Звёздный Пожиратель — сфера пустоты с короной кристаллов и щупальцами
          const vo = own(0x1a0a3a, { r: 0.3, m: 0.4 }); const gl = glowM(0xc06aff, 2.2);
          body.add(M(G.sph(2), vo, 0, 1.5, 0, 1.1, 1.1, 1.1));
          body.add(M(G.sph(1), bossEyeMat(0xffe27a), 0, 1.6, -1.0, 0.36, 0.36, 0.18));
          body.add(M(G.sph(1), mat(0x000000), 0, 1.6, -1.12, 0.14, 0.2, 0.06));
          P(G.torus(), gl, 0, 1.6, -0.98, 0.48, 0.48, 0.5);
          for (let i = 0; i < 3; i++) { const t = M(G.torus(), gl, 0, 1.5, 0, 1.5 + i * 0.25, 1.5 + i * 0.25, 0.4); t.rotation.set(Math.PI / 2 + i * 0.4, i * 0.6, 0); body.add(t); }
          for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, c = Math.cos(a), s2 = Math.sin(a); limb(vo, [c * 0.6, 0.75, s2 * 0.6], [c * 0.85, 0.35, s2 * 0.85], 0.13, G.tcyl()); limb(vo, [c * 0.85, 0.35, s2 * 0.85], [c * 0.95, -0.05, s2 * 0.95], 0.09, G.cone(8)); }
          for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.38; limb(gl, [Math.sin(a) * 0.7, 2.3, Math.cos(a) * -0.2], [Math.sin(a) * 1.05, 2.95 - Math.abs(i - 2) * 0.12, Math.cos(a) * -0.1], 0.07, G.oct()); }
          weakY = 1.15; weakZ = -1.0;
        }
      }
      // крит-разлом: пульсирующая мишень
      const wk = new THREE.Group(); wk.position.set(0, weakY, weakZ);
      wk.add(M(G.sph(1), mat(0xff2a2a, { e: 0xff1a1a, ei: 3 }), 0, 0, 0, 0.26, 0.26, 0.12));
      const wr = M(G.torus(), mat(0xff4a3a, { e: 0xff3a2a, ei: 3 }), 0, 0, -0.05, 0.5, 0.5, 0.6); wk.add(wr);
      wk.add(M(G.torus(), mat(0xffd34a, { e: 0xffb02a, ei: 2.5 }), 0, 0, -0.06, 0.75, 0.75, 0.4));
      wk.visible = false; body.add(wk); weak = wk;
      // аура ярости
      aura = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0xff4a1a, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      aura.scale.set(2, 2.2, 2); aura.position.y = 1.4; aura.visible = false; root.add(aura);
      // энергощит
      const sh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), hexShieldMaterial(0x5ae0ff));
      sh.scale.set(2.4, 2.4, 2.4); sh.position.y = 1.4; sh.visible = false; root.add(sh); shield = sh;
      void main;
      break;
    }
  }
  mergeMonster(body, kind + '|' + bossIdx + '|' + palette.join(','));
  trimShadows(root, 0.24);
  return { root, body, flashMats, wings, weak, aura, shield, ring, eyeMats };
}

// ---------- Ящик снабжения ----------
export function makeCrate(): THREE.Group {
  const g = new THREE.Group();
  g.add(M(G.box(), mat(0xffb020, { r: 0.4, m: 0.4, e: 0x8a4a00, ei: 0.5 }), 0, 0, 0, 0.8, 0.8, 0.8));
  g.add(M(G.box(), mat(0xffffff, { e: 0xfff0a0, ei: 1.6 }), 0, 0, 0, 0.84, 0.16, 0.84));
  g.add(M(G.box(), mat(0xffffff, { e: 0xfff0a0, ei: 1.6 }), 0, 0, 0, 0.16, 0.84, 0.84));
  return g;
}

export { M, G };


// ---------- V5: навесное оборудование гибридов (характерные материалы + стихийные детали) ----------
const MAT_TINT: Record<string, number> = { gunmetal: 0x59626f, bronze: 0xb07a32, frost: 0x9fe0ff, magma: 0x4a2a22, toxic: 0x2ab85a, volt: 0xb86a34, solar: 0xe8b84a, void: 0x3a1a6a, plasma: 0x9a3ad8 };
function hybridGear(h: HybridDef, head: THREE.Group, root: THREE.Group, spin: THREE.Object3D[]) {
  const A = turretMat(h.mat), B = turretMat(h.accent);
  const gl1 = mat(h.c1, { e: h.c1, ei: 2, r: 0.3 }), gl2 = mat(h.c2, { e: h.c2, ei: 2.2, r: 0.3 });
  // нетекстурные детали попадают прямо в head/root и запекаются вместе с корпусом; текстурные — в отдельные группы
  const hyb = new THREE.Group(); head.add(hyb);
  const hybRoot = new THREE.Group(); root.add(hybRoot);
  const route = () => { for (const [g, dst] of [[hyb, head], [hybRoot, root]] as const) for (const c of [...g.children]) { const mm = (c as THREE.Mesh).material; if (mm !== A && mm !== B && !(mm as THREE.MeshStandardMaterial).map) { g.remove(c); c.castShadow = false; dst.add(c); } } };
  // броне-юбка пьедестала и кольцо-индикатор гибрида
  // V7: юбка пьедестала — цветом материала гибрида, запекается в общий меш пьедестала (−1 draw call на турель)
  const skirt = mat(MAT_TINT[h.mat], { r: 0.32, m: 0.6 });
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const pl = M(G.box(), skirt, Math.cos(a) * 0.58, 0.2, Math.sin(a) * 0.58, 0.32, 0.2, 0.06); pl.rotation.y = -a + Math.PI / 2; pl.rotation.x = 0.25; hybRoot.add(pl); }
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2; hybRoot.add(M(G.oct(), i % 2 ? gl1 : gl2, Math.cos(a) * 0.62, 0.32, Math.sin(a) * 0.62, 0.05, 0.09, 0.05)); }
  // щёчная броня головы
  for (const sx of [-1, 1]) { const ch = M(G.box(), A, sx * 0.4, 0.2, 0.05, 0.08, 0.3, 0.46); ch.rotation.z = sx * 0.12; hyb.add(ch); hyb.add(M(G.box(), gl1, sx * 0.445, 0.2, -0.05, 0.012, 0.05, 0.3)); }
  const archs = hybridArchs(h);
  const slots: [number, number, number][] = [[0, 0.52, 0.12], [0.36, 0.42, 0.22], [-0.36, 0.42, 0.22], [0, 0.4, 0.42]];
  archs.slice(0, 4).forEach((ar, i) => gear(ar, hyb, slots[i], ar === h.archB ? B : A, ar === h.archB ? gl2 : gl1));
  if (h.triple) tripleApex(h, hyb, A, B, gl1, gl2);
  // draw calls: стандартные детали запекаются (≤3 вызова), текстурные — сливаются по материалу (≤2)
  route();
  mergeStatic(hyb); mergeStatic(hybRoot);
  for (const g of [hyb, hybRoot]) for (const c of g.children) c.castShadow = false;
  // орбита: кольцо с осколками стихии
  const orb = new THREE.Group(); orb.position.y = h.triple ? 1.7 : h.legendary ? 1.55 : 1.35; orb.userData.noBake = true;
  if (h.triple) { // V9: три орбитера (по стихии) + перекрещенные кольца
    const gl3 = mat(h.c3 ?? 0xffffff, { e: h.c3 ?? 0xffffff, ei: 2.4, r: 0.25 });
    const gls = [gl1, gl2, gl3];
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; orb.add(M(G.sph(1), gls[i], Math.cos(a) * 0.62, Math.sin(a * 2) * 0.08, Math.sin(a) * 0.62, 0.1, 0.1, 0.1)); orb.add(M(G.oct(), MAT.shine(), Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62, 0.05, 0.2, 0.05)); }
    for (let i = 0; i < 3; i++) { const rr = 0.62 - i * 0.07; const tr = M(G.hair(), gls[i], 0, 0, 0, rr * 0.7, rr * 0.7, rr * 0.7); tr.rotation.set(Math.PI / 2 + (i - 1) * 0.45, (i - 1) * 0.5, 0); orb.add(tr); }
    orb.add(M(G.oct(), gl3, 0, 0, 0, 0.1, 0.18, 0.1));
    for (const c of orb.children) c.castShadow = false; root.add(orb); spin.push(orb);
    return { hyb, hybRoot };
  }
  { const tr = h.legendary ? 0.5 : 0.4; const t = M(G.hair(), gl1, 0, 0, 0, tr, tr, tr); t.rotation.x = Math.PI / 2; orb.add(t); }
  for (let i = 0; i < (h.legendary ? 6 : 3); i++) { const a = i / (h.legendary ? 6 : 3) * Math.PI * 2; orb.add(M(G.oct(), gl2, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 0.06, 0.12, 0.06)); }
  if (h.legendary) { const t2 = M(G.hair(), gl2, 0, 0, 0, 0.6, 0.6, 0.6); t2.rotation.x = Math.PI / 2 + 0.4; orb.add(t2); }
  for (const c of orb.children) c.castShadow = false; root.add(orb); spin.push(orb);
  return { hyb, hybRoot };
}
/** V9: вершинный силуэт тройного синтеза — трёхствольный блок, тройной реактор, корона-излучатель. */
function tripleApex(h: HybridDef, hyb: THREE.Group, A: THREE.Material, B: THREE.Material, gl1: THREE.Material, gl2: THREE.Material) {
  const C = turretMat(h.accent2 || h.mat);
  const gl3 = mat(h.c3 ?? 0xffffff, { e: h.c3 ?? 0xffffff, ei: 2.4, r: 0.25 });
  const gls = [gl1, gl2, gl3], mats = [A, B, C];
  // трёхствольный роторный блок над корпусом (стволы с дульными тормозами и светящимися кольцами своей стихии)
  tubeZ(hyb, C, 0, 0.72, 0.26, -0.08, 0.17, 12);
  tubeZ(hyb, MAT.dark(), 0, 0.72, -0.08, -0.12, 0.19, 12);
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + Math.PI / 2; barrel(hyb, Math.cos(a) * 0.09, 0.72 + Math.sin(a) * 0.09, -0.1, 0.66, 0.036, { brake: true, fins: 2, glowRings: gls[k] }); }
  tubeZ(hyb, MAT.steel(), 0, 0.72, -0.4, -0.44, 0.16, 12); // стяжка стволов
  // тройной реактор на корме: три ядра разных стихий в бронекожухах
  for (let k = 0; k < 3; k++) {
    const x = (k - 1) * 0.2;
    hyb.add(M(G.cyl(8), mats[k], x, 0.5, 0.36, 0.09, 0.26, 0.09));
    hyb.add(M(G.sph(1), gls[k], x, 0.68, 0.36, 0.075, 0.075, 0.075));
    const rg = M(G.torus(), MAT.copper(), x, 0.56, 0.36, 0.1, 0.1, 0.5); rg.rotation.x = Math.PI / 2; hyb.add(rg);
  }
  // корона-излучатель: три лепестка-кристалла
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; const pt = M(G.oct(), mats[k], Math.cos(a) * 0.16, 0.98, 0.1 + Math.sin(a) * 0.16, 0.06, 0.2, 0.06); pt.rotation.z = Math.cos(a) * 0.35; hyb.add(pt); }
}
function gear(ar: Arch, p: THREE.Group, [x, y, z]: [number, number, number], m: THREE.Material, gl: THREE.Material) {
  switch (ar) {
    case 'kinetic': { // ленточный короб + спаренный пулемёт
      p.add(M(G.box(), m, x, y, z + 0.05, 0.16, 0.14, 0.22));
      for (const dx of [-0.04, 0.04]) tubeZ(p, MAT.gun(), x + dx, y + 0.02, z - 0.05, z - 0.42, 0.022, 8);
      for (let i = 0; i < 4; i++) p.add(M(G.box(), MAT.brass(), x + 0.09, y - 0.04 - i * 0.035, z + 0.05, 0.02, 0.025, 0.05));
      break;
    }
    case 'explosive': { // ракетный пенал
      p.add(M(G.box(), m, x, y, z, 0.2, 0.16, 0.3));
      for (const dx of [-0.05, 0.05]) { const c = M(G.cone(8), MAT.shine(), x + dx, y, z - 0.19, 0.04, 0.1, 0.04); c.rotation.x = -Math.PI / 2; p.add(c); p.add(M(G.box(), gl, x + dx, y, z + 0.16, 0.03, 0.03, 0.02)); }
      break;
    }
    case 'pyro': { // магмовое ядро и выхлопные трубы
      p.add(M(G.dod(), m, x, y, z, 0.13, 0.13, 0.13));
      p.add(M(G.sph(1), gl, x, y, z, 0.085, 0.085, 0.085));
      for (const dx of [-0.06, 0.06]) p.add(M(G.cyl(8), MAT.dark(), x + dx, y + 0.12, z + 0.08, 0.03, 0.18, 0.03));
      break;
    }
    case 'cryo': { // друза кристаллов
      for (let i = 0; i < 4; i++) { const c = M(G.oct(), i % 2 ? gl : m, x + (i - 1.5) * 0.06, y + 0.04 + (i % 2) * 0.05, z + (i % 2 ? 0.04 : -0.02), 0.05, 0.16 - i * 0.015, 0.05); c.rotation.z = (i - 1.5) * 0.3; p.add(c); }
      break;
    }
    case 'volt': { // мини-тесла катушка
      p.add(M(G.cyl(10), m, x, y + 0.04, z, 0.06, 0.2, 0.06));
      for (let i = 0; i < 2; i++) { const t = M(G.torus(), MAT.copper(), x, y + 0.0 + i * 0.08, z, 0.09, 0.09, 0.5); t.rotation.x = Math.PI / 2; p.add(t); }
      p.add(M(G.sph(1), gl, x, y + 0.18, z, 0.06, 0.06, 0.06));
      break;
    }
    case 'plasma': { // кольца-конденсаторы
      for (let i = 0; i < 3; i++) { const t = M(G.torus(), i === 1 ? gl : m, x, y, z - i * 0.07, 0.09, 0.09, 0.8); p.add(t); }
      p.add(M(G.box(), MAT.dark(), x, y - 0.07, z - 0.07, 0.04, 0.06, 0.22));
      break;
    }
    case 'void': { // гало и сфера пустоты
      p.add(M(G.sph(1), m, x, y + 0.06, z, 0.09, 0.09, 0.09));
      const t = M(G.torus(), gl, x, y + 0.06, z, 0.15, 0.15, 0.4); t.rotation.set(Math.PI / 2 + 0.4, 0, 0.3); p.add(t);
      break;
    }
    case 'solar': { // золотая призма и панели
      p.add(M(G.oct(), m, x, y + 0.08, z, 0.09, 0.16, 0.09));
      p.add(M(G.oct(), gl, x, y + 0.08, z, 0.05, 0.1, 0.05));
      for (const sx of [-1, 1]) { const pn = M(G.box(), MAT.dark(), x + sx * 0.12, y, z, 0.12, 0.012, 0.1); pn.rotation.z = sx * 0.4; p.add(pn); }
      break;
    }
  }
}


// V5: слияние деталей монстра по материалу (геометрия кэшируется по виду) — в разы меньше draw calls
const monGeo = new Map<string, THREE.BufferGeometry[]>();
function mergeMonster(body: THREE.Group, key: string) {
  const meshes = body.children.filter(c => (c as THREE.Mesh).isMesh && c.children.length === 0 && !Array.isArray((c as THREE.Mesh).material)) as THREE.Mesh[];
  const order: THREE.Material[] = []; const by = new Map<THREE.Material, THREE.Mesh[]>();
  for (const ms of meshes) { const mm = ms.material as THREE.Material; if (!by.has(mm)) { by.set(mm, []); order.push(mm); } by.get(mm)!.push(ms); }
  let geos = monGeo.get(key);
  if (!geos || geos.length !== order.length) {
    geos = order.map(mm => {
      const list = by.get(mm)!;
      const gs = list.map(ms => { ms.updateMatrix(); let g = ms.geometry.clone(); g.applyMatrix4(ms.matrix); if (g.index) g = g.toNonIndexed(); for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a); return g; });
      return (gs.length > 1 ? mergeGeometries(gs) : null) || gs[0];
    });
    monGeo.set(key, geos);
  }
  order.forEach((mm, i) => {
    const list = by.get(mm)!; if (list.length < 2) return;
    for (const ms of list) body.remove(ms);
    const mesh = new THREE.Mesh(geos![i], mm); mesh.castShadow = true; mesh.receiveShadow = true; body.add(mesh);
  });
}
