import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// V9: скульптурные 3D-снаряды. Каждая форма — один InstancedMesh (1 draw call на форму, только если она в кадре).
// Геометрия запекается из примитивов с вершинными цветами и атрибутом свечения aEmi; ориентация — по вектору скорости.
export type ProjShape = 'bullet' | 'rocket' | 'magma' | 'icicle' | 'plasma' | 'acid' | 'void' | 'solar';
export const PROJ_SHAPES: ProjShape[] = ['bullet', 'rocket', 'magma', 'icicle', 'plasma', 'acid', 'void', 'solar'];

type PT = { p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function part(g: THREE.BufferGeometry, color: number, emi: number, t: PT = {}): THREE.BufferGeometry {
  let gg = g.index ? g.toNonIndexed() : g.clone();
  for (const a of Object.keys(gg.attributes)) if (a !== 'position' && a !== 'normal') gg.deleteAttribute(a);
  _m.compose(_p.set(...(t.p || [0, 0, 0])), _q.setFromEuler(_e.set(...(t.r || [0, 0, 0]))), _s.set(...(t.s || [1, 1, 1])));
  gg.applyMatrix4(_m);
  const n = gg.attributes.position.count, c = new THREE.Color(color), ca = new Float32Array(n * 3), ea = new Float32Array(n);
  for (let i = 0; i < n; i++) { ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; ea[i] = emi; }
  gg.setAttribute('color', new THREE.BufferAttribute(ca, 3)); gg.setAttribute('aEmi', new THREE.BufferAttribute(ea, 1));
  return gg;
}
const X90 = Math.PI / 2;
const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r: number, h: number, seg = 10) => new THREE.ConeGeometry(r, h, seg);
const ico = (r: number, d = 0) => new THREE.IcosahedronGeometry(r, d);
const oct = () => new THREE.OctahedronGeometry(1, 0);

function build(shape: ProjShape): THREE.BufferGeometry {
  const L: THREE.BufferGeometry[] = [];
  switch (shape) {
    case 'bullet': // латунная гильза-корпус, стальной бронебойный наконечник, ведущий поясок, оранжевый трассер
      L.push(part(cyl(0.1, 0.1, 0.46, 12), 0xd9a441, 0, { p: [0, 0, -0.05], r: [X90, 0, 0] }));
      L.push(part(cone(0.1, 0.32, 12), 0x9aa6b4, 0, { p: [0, 0, 0.34], r: [X90, 0, 0] }));
      L.push(part(cyl(0.108, 0.108, 0.05, 12), 0xb0602a, 0.1, { p: [0, 0, 0.12], r: [X90, 0, 0] }));
      L.push(part(cyl(0.104, 0.104, 0.04, 12), 0x5a3a18, 0, { p: [0, 0, -0.28], r: [X90, 0, 0] }));
      L.push(part(cone(0.085, 0.55, 8), 0xffa040, 2.6, { p: [0, 0, -0.58], r: [-X90, 0, 0] }));
      L.push(part(cone(0.05, 0.35, 6), 0xfff0c0, 3.2, { p: [0, 0, -0.5], r: [-X90, 0, 0] }));
      break;
    case 'rocket': // тёмный чугунный корпус, красный обтекатель, латунный поясок, 4 стабилизатора, факел
      L.push(part(cyl(0.11, 0.12, 0.62, 12), 0x3a3d44, 0, { r: [X90, 0, 0] }));
      L.push(part(cone(0.11, 0.3, 12), 0xb03a2a, 0, { p: [0, 0, 0.46], r: [X90, 0, 0] }));
      L.push(part(cyl(0.118, 0.118, 0.05, 12), 0xe8c040, 0, { p: [0, 0, 0.2], r: [X90, 0, 0] }));
      L.push(part(cyl(0.122, 0.122, 0.03, 12), 0xe8c040, 0, { p: [0, 0, -0.18], r: [X90, 0, 0] }));
      for (let i = 0; i < 4; i++) { const a = i * X90; L.push(part(new THREE.BoxGeometry(0.02, 0.3, 0.2), 0x50545c, 0, { p: [Math.cos(a) * 0.15, Math.sin(a) * 0.15, -0.26], r: [0, 0, a + X90] })); }
      L.push(part(cone(0.1, 0.5, 10), 0xff9a3a, 2.6, { p: [0, 0, -0.56], r: [-X90, 0, 0] }));
      L.push(part(cone(0.055, 0.32, 8), 0xfff4c0, 3.4, { p: [0, 0, -0.45], r: [-X90, 0, 0] }));
      break;
    case 'magma': { // зазубренный обсидиановый валун с раскалёнными трещинами-шипами
      L.push(part(new THREE.DodecahedronGeometry(0.3, 0), 0x2a1a16, 0, { s: [1, 0.9, 1.1] }));
      const d = [[0.3, 0.1, 0.1], [-0.25, 0.18, -0.05], [0.05, -0.3, 0.12], [-0.1, 0.05, 0.32], [0.12, 0.26, -0.2], [-0.2, -0.2, -0.2]];
      for (const v of d) L.push(part(oct(), 0xff6a1a, 2.4, { p: v as [number, number, number], s: [0.09, 0.09, 0.09], r: [v[0] * 3, v[1] * 3, 0] }));
      L.push(part(cone(0.22, 0.5, 8), 0xff8a2a, 1.6, { p: [0, 0, -0.42], r: [-X90, 0, 0] }));
      break;
    }
    case 'icicle': // острое кристаллическое копьё + осколки
      L.push(part(oct(), 0xe6faff, 0.45, { s: [0.13, 0.13, 0.62] }));
      L.push(part(oct(), 0xbfeeff, 0.7, { p: [0, 0, -0.05], s: [0.08, 0.2, 0.4] }));
      for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; L.push(part(oct(), 0xa8e4ff, 0.8, { p: [Math.cos(a) * 0.1, Math.sin(a) * 0.1, -0.32], s: [0.04, 0.04, 0.22], r: [Math.sin(a) * 0.4, Math.cos(a) * 0.4, 0] })); }
      break;
    case 'plasma': { // светящийся сгусток, хвост и вращающееся электро-кольцо с узлами
      L.push(part(ico(0.19, 1), 0xffffff, 3.0));
      L.push(part(cone(0.16, 0.6, 10), 0xffffff, 1.6, { p: [0, 0, -0.38], r: [-X90, 0, 0] }));
      L.push(part(new THREE.TorusGeometry(0.3, 0.028, 6, 22), 0xffffff, 2.2));
      for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; L.push(part(oct(), 0xffffff, 3.0, { p: [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0], s: [0.06, 0.06, 0.06] })); }
      break;
    }
    case 'acid': // токсичная колба с тёмными обоймами и каплями
      L.push(part(cyl(0.13, 0.13, 0.38, 12), 0x6aff5a, 1.3, { r: [X90, 0, 0] }));
      for (const z of [-0.21, 0.21]) L.push(part(cyl(0.145, 0.145, 0.07, 12), 0x2a3a30, 0, { p: [0, 0, z], r: [X90, 0, 0] }));
      L.push(part(cyl(0.14, 0.14, 0.03, 12), 0xd0d8c0, 0, { r: [X90, 0, 0] }));
      L.push(part(cone(0.06, 0.12, 8), 0x2a3a30, 0, { p: [0, 0, 0.3], r: [X90, 0, 0] }));
      for (let i = 0; i < 3; i++) L.push(part(ico(0.05, 0), 0x9aff5a, 2.4, { p: [(i - 1) * 0.06, -0.04 * i, -0.32 - i * 0.08] }));
      break;
    case 'void': // тёмная сингулярность с двойным гало
      L.push(part(ico(0.21, 1), 0x12051f, 0));
      L.push(part(new THREE.TorusGeometry(0.33, 0.04, 6, 24), 0xffffff, 2.6, { r: [0.5, 0, 0] }));
      L.push(part(new THREE.TorusGeometry(0.27, 0.025, 6, 20), 0xffd0ff, 2.2, { r: [X90, 0.6, 0] }));
      L.push(part(cone(0.18, 0.5, 10), 0xffffff, 1.3, { p: [0, 0, -0.4], r: [-X90, 0, 0] }));
      break;
    case 'solar': // золотое копьё: древко, крестовина, сияющий наконечник
      L.push(part(cyl(0.035, 0.035, 0.9, 8), 0xffd34a, 0.5, { r: [X90, 0, 0] }));
      L.push(part(oct(), 0xfff6d0, 2.8, { p: [0, 0, 0.56], s: [0.09, 0.09, 0.3] }));
      L.push(part(new THREE.BoxGeometry(0.3, 0.035, 0.04), 0xffc030, 0.8, { p: [0, 0, 0.3] }));
      L.push(part(oct(), 0xffe27a, 2.2, { p: [0, 0, -0.44], s: [0.11, 0.11, 0.13] }));
      L.push(part(cone(0.1, 0.5, 8), 0xffe27a, 1.8, { p: [0, 0, -0.72], r: [-X90, 0, 0] }));
      break;
  }
  return mergeGeometries(L)!;
}

// Сколько цвета снаряда подмешивать (металлические формы сохраняют «родные» цвета).
const TINT: Record<ProjShape, number> = { bullet: 0.15, rocket: 0.1, magma: 0.25, icicle: 0.35, plasma: 0.85, acid: 0.25, void: 0.75, solar: 0.3 };
const SPIN: Record<ProjShape, number> = { bullet: 14, rocket: 6, magma: 5, icicle: 3, plasma: 9, acid: 7, void: 4, solar: 0 };

export class ProjectileRenderer {
  meshes = {} as Record<ProjShape, THREE.InstancedMesh>;
  counts = {} as Record<ProjShape, number>;
  peak = {} as Record<ProjShape, number>;
  private d = new THREE.Object3D(); private col = new THREE.Color(); private white = new THREE.Color(1, 1, 1); private tgt = new THREE.Vector3();
  constructor(scene: THREE.Scene, cap = 160) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.65, roughness: 0.28, flatShading: true, envMapIntensity: 1.6 });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aEmi; varying float vEmi;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmi = aEmi;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEmi;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vEmi;');
    };
    mat.customProgramCacheKey = () => 'proj-v9';
    for (const s of PROJ_SHAPES) {
      const m = new THREE.InstancedMesh(build(s), mat, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < cap; i++) m.setColorAt(i, this.white);
      m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.renderOrder = 4;
      scene.add(m); this.meshes[s] = m; this.counts[s] = 0; this.peak[s] = 0;
    }
  }
  begin() { for (const s of PROJ_SHAPES) this.counts[s] = 0; }
  /** Добавить снаряд формы shape в позицию pos, ориентированный по dir. */
  add(shape: ProjShape, pos: THREE.Vector3, dir: THREE.Vector3, scale: number, color: number, t: number) {
    const m = this.meshes[shape], i = this.counts[shape];
    if (i >= m.instanceMatrix.count) return;
    const d = this.d; d.position.copy(pos); d.rotation.set(0, 0, 0);
    if (dir.lengthSq() > 1e-8) d.lookAt(this.tgt.copy(pos).add(dir));
    d.rotateZ(t * SPIN[shape] + i * 1.7);
    d.scale.setScalar(scale); d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
    m.setColorAt(i, this.col.set(color).lerp(this.white, 1 - TINT[shape]));
    this.counts[shape] = i + 1;
  }
  end() {
    for (const s of PROJ_SHAPES) {
      const m = this.meshes[s], n = this.counts[s];
      m.count = n; m.visible = n > 0;
      if (n > 0) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      if (n > this.peak[s]) this.peak[s] = n;
    }
  }
}
