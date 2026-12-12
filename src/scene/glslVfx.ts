import * as THREE from 'three';

/**
 * V6 — процедурный GLSL-движок эффектов на InstancedMesh.
 * Ноль внешних текстур: всё строится шумом, вороным и математикой в шейдерах.
 * Каждый пул = 1 вызов отрисовки. Данные хранятся в плоских Float32Array (без мусора для GC).
 * Техники вдохновлены MIT-проектами majidmanzarpour/threejs-vfx и threejs-game-skills
 * (шумовая эрозия огненного шара, френелевские-оболочки, бегущий шум в лучах, кольца ударной волны,
 * звёздные вспышки, батчинг частиц) — код написан с нуля под камеру и свет «Бастиона».
 */
export const VFX_TIME = { value: 0 };
const SUN = { value: new THREE.Vector3(0.45, 0.85, 0.3).normalize() };

const NOISE = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm2(vec2 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 0.0)), h31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(h31(i + vec3(0.0, 0.0, 1.0)), h31(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h31(i + vec3(0.0, 1.0, 1.0)), h31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
float vor(vec2 p, float t) {
  vec2 i = floor(p); vec2 f = fract(p); float md = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(h21(i + g), h21(i + g + 17.3));
      o = 0.5 + 0.5 * sin(t + 6.2831 * o);
      vec2 r = g + o - f; md = min(md, dot(r, r));
    }
  }
  return sqrt(md);
}
`;

// ---------- шейдеры ----------
const SPARK_VS = /* glsl */ `
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC;
varying vec2 vUv; varying vec3 vCol; varying float vK;
void main() {
  vec4 mv = modelViewMatrix * vec4(aA.xyz, 1.0);
  vec3 vv = (modelViewMatrix * vec4(aB.xyz, 0.0)).xyz;
  float sp = length(vv.xy);
  vec2 dir = sp > 0.0001 ? vv.xy / sp : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float stretch = 1.0 + min(sp * 0.07, 3.0);
  mv.xy += dir * position.x * aA.w * stretch + nrm * position.y * aA.w;
  vUv = uv; vCol = aC.rgb; vK = aB.w;
  gl_Position = projectionMatrix * mv;
}`;
const SPARK_FS = /* glsl */ `
varying vec2 vUv; varying vec3 vCol; varying float vK;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float core = exp(-r2 * 9.0); float halo = exp(-r2 * 3.0) * 0.5;
  float a = (core + halo) * (1.0 - r2);
  vec3 col = mix(vCol, vec3(1.0), core * vK * 0.85);
  gl_FragColor = vec4(col * (0.7 + 0.7 * vK), a);
  #include <colorspace_fragment>
}`;

const BILL_VS = /* glsl */ `
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC; attribute vec4 aD;
varying vec2 vUv; varying vec4 vB; varying vec3 vC; varying vec3 vD;
void main() {
  vec4 mv = modelViewMatrix * vec4(aA.xyz, 1.0);
  float c = cos(aB.y); float s = sin(aB.y);
  vec2 q = position.xy * aA.w;
  mv.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  mv.z += 0.25;
  vUv = uv; vB = aB; vC = aC.rgb; vD = aD.rgb;
  gl_Position = projectionMatrix * mv;
}`;
// оптическая вспышка: звезда-лучи + ореол + блик-кольцо
const FLARE_FS = /* glsl */ `
varying vec2 vUv; varying vec4 vB; varying vec3 vC; varying vec3 vD;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float rays = pow(abs(cos(ang * 3.0 + vB.z)), 26.0) + 0.6 * pow(abs(cos(ang * 2.0 + vB.z * 1.7 + 0.8)), 44.0);
  float star = rays * (1.0 - r) * (1.0 - r);
  float halo = exp(-r * r * 6.0); float core = exp(-r * r * 46.0);
  float ring = smoothstep(0.05, 0.0, abs(r - 0.62)) * 0.22;
  float k = vB.x;
  vec3 col = mix(vC, vec3(1.0), clamp(core * 1.4 + star * 0.3, 0.0, 1.0));
  float a = (halo * 0.75 + star * 0.9 + core + ring) * k;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}`;
// огненный шар с шумовой эрозией: белое ядро → жёлтый/оранж → тёмно-багровый пепел → растворение
const FIRE_FS = /* glsl */ `
uniform float uTime;
${NOISE}
varying vec2 vUv; varying vec4 vB; varying vec3 vC; varying vec3 vD;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p);
  if (r > 1.0) discard;
  float k = vB.x; float seed = vB.z;
  float n = fbm2(p * 2.3 + vec2(seed * 3.1, seed * 1.7) + vec2(0.0, -uTime * 1.6 - k * 2.0));
  float shape = 1.0 - r + (n - 0.5) * 0.75;
  float thr = k * 0.95 - 0.05;
  float m = smoothstep(thr, thr + 0.14, shape);
  if (m < 0.01) discard;
  float heat = clamp((shape - thr) * 2.4 * (1.0 - k * 0.75), 0.0, 1.0);
  vec3 ash = vec3(0.14, 0.04, 0.03);
  vec3 col = mix(ash, vC, smoothstep(0.0, 0.38, heat));
  col = mix(col, vD, smoothstep(0.32, 0.7, heat));
  col = mix(col, vec3(1.0, 0.98, 0.9), smoothstep(0.72, 1.0, heat));
  col *= 1.0 + heat * 0.6;
  float a = m * (1.0 - smoothstep(0.78, 1.0, k));
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

const GROUND_VS = /* glsl */ `
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC;
varying vec2 vUv; varying vec4 vB; varying vec3 vC;
void main() {
  float c = cos(aC.w); float s = sin(aC.w);
  vec2 q = vec2(position.x, position.z) * aA.w;
  vec3 wp = aA.xyz + vec3(c * q.x - s * q.y, 0.0, s * q.x + c * q.y);
  vUv = uv; vB = aB; vC = aC.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
// ударная волна: шумовое колебание + хроматическая кромка; тип 1 — морозные кристаллы, тип 2 — орбитальный удар
const SHOCK_FS = /* glsl */ `
uniform float uTime;
${NOISE}
varying vec2 vUv; varying vec4 vB; varying vec3 vC;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p);
  if (r > 1.0) discard;
  float k = vB.x; float w = vB.z; float ang = atan(p.y, p.x);
  float R = 0.86;
  float wob = (vn2(vec2(ang * 3.0 + vB.w, uTime * 2.0)) - 0.5) * 0.06;
  float d = r - R + wob;
  float rr = smoothstep(w, 0.0, abs(d - 0.03));
  float rg = smoothstep(w, 0.0, abs(d));
  float rb = smoothstep(w, 0.0, abs(d + 0.03));
  float fill = smoothstep(R, 0.0, r) * 0.2 * (1.0 - k);
  vec3 col = vC * (rg * 1.3 + fill) + vec3(rr, rg, rb) * 0.5;
  float a = max(max(rr, rg), rb) * 0.9 + fill;
  if (vB.y > 0.5 && vB.y < 1.5) {
    float spokes = pow(abs(cos(ang * 6.0 + vB.w)), 18.0) * smoothstep(R + 0.05, 0.25, r) * smoothstep(0.08, 0.35, r);
    float facets = step(0.8, fract(r * 6.0 - k * 2.0 + vn2(vec2(ang * 4.0, vB.w)) * 0.5)) * smoothstep(R, 0.3, r) * 0.35;
    col += vec3(0.85, 0.97, 1.0) * (spokes * 1.2 + facets); a += spokes + facets;
  }
  if (vB.y > 1.5) {
    float core = exp(-r * r * 7.0) * (1.0 - k);
    col += mix(vC, vec3(1.0), 0.6) * core * 1.5; a += core;
  }
  a *= (1.0 - k) * (1.0 - k * 0.3);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}`;
// ожоги и лужи: 0 — ожог с тлеющими углями, 1 — кислота, 2 — магма с коркой, 3 — энергия
const GROUND_FS = /* glsl */ `
uniform float uTime;
${NOISE}
varying vec2 vUv; varying vec4 vB; varying vec3 vC;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p);
  float n = fbm2(p * 2.5 + vB.z * 11.0);
  float edge = r + (n - 0.5) * 0.45;
  if (edge > 1.0) discard;
  float fade = vB.x; vec3 col; float a;
  if (vB.y < 0.5) {
    float m = smoothstep(1.0, 0.45, edge);
    col = mix(vec3(0.03, 0.025, 0.02), vec3(0.16, 0.11, 0.07), n);
    float ember = smoothstep(0.6, 0.8, fbm2(p * 6.0 + vB.z * 3.0)) * smoothstep(0.7, 0.2, r) * clamp(1.0 - vB.w * 0.6, 0.0, 1.0);
    col += vec3(1.0, 0.45, 0.1) * ember * 1.6;
    a = clamp(m * 0.8 * fade + ember * fade, 0.0, 1.0);
  } else {
    float magma = (vB.y > 1.5 && vB.y < 2.5) ? 1.0 : 0.0;
    float t = uTime * mix(1.4, 0.6, magma);
    float v = vor(p * 3.2 + vB.z * 5.0, t * 1.7);
    float bub = smoothstep(0.22, 0.05, v);
    float cell = smoothstep(0.0, 0.55, v);
    float body = smoothstep(1.0, 0.82, edge);
    float rim = smoothstep(0.75, 0.95, edge) * body;
    col = mix(vC * 1.25, vC * 0.25, cell * 0.65) + mix(vC, vec3(1.0), 0.55) * bub * 0.9 + vC * rim * 1.3;
    col = mix(col, vec3(0.08, 0.03, 0.02), magma * smoothstep(0.35, 0.7, fbm2(p * 4.0 - t * 0.3)) * 0.7);
    a = body * 0.88 * fade;
  }
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

const SMOKE_VS = /* glsl */ `
attribute vec4 aA; attribute vec4 aB; attribute vec4 aC;
varying vec3 vN; varying vec3 vL; varying vec3 vV; varying vec4 vB; varying vec3 vC;
void main() {
  vec3 wp = aA.xyz + position * vec3(aA.w, aA.w * aB.x, aA.w);
  vN = normalize(normal); vL = position; vB = aB; vC = aC.rgb;
  vV = normalize(cameraPosition - wp);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
// объёмный мультяшный дым: тун-ступени света, подсветка кромки, шумовое растворение с возрастом
const SMOKE_FS = /* glsl */ `
uniform float uTime; uniform vec3 uSun;
${NOISE}
varying vec3 vN; varying vec3 vL; varying vec3 vV; varying vec4 vB; varying vec3 vC;
void main() {
  float n1 = vn3(vL * 2.6 + vec3(vB.w * 7.0, -uTime * 0.6, vB.w * 3.0));
  float n2 = vn3(vL * 5.3 + vec3(0.0, -uTime * 0.9, vB.w));
  float nn = n1 * 0.65 + n2 * 0.35;
  float cut = vB.y * vB.y * 1.05;
  float m = smoothstep(cut, cut + 0.18, nn + 0.12);
  if (m < 0.02) discard;
  vec3 N = normalize(vN + (vec3(n1, n2, nn) - 0.5) * 0.6);
  float d = dot(N, uSun) * 0.5 + 0.5;
  float toon = smoothstep(0.35, 0.42, d) * 0.35 + smoothstep(0.62, 0.7, d) * 0.25 + d * 0.4;
  float rim = pow(1.0 - max(dot(normalize(vN), vV), 0.0), 2.0);
  vec3 col = vC * (0.45 + 0.75 * toon) + vec3(1.0, 0.95, 0.85) * rim * 0.16;
  float a = vB.z * m * (1.0 - rim * 0.55);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

const BEAM_VS = /* glsl */ `
attribute vec4 aB; attribute vec4 aC;
varying vec2 vUv; varying float vF; varying vec4 vB; varying vec3 vC;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vec3 vd = normalize(cameraPosition - wp.xyz);
  vF = 1.0 - abs(dot(n, vd));
  vUv = uv; vB = aB; vC = aC.rgb;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
// энергетический луч: два слоя бегущего шума + мягкая френелевская оболочка; 1 — электрический треск, 2 — орбитальная спираль
const BEAM_FS = /* glsl */ `
uniform float uTime;
${NOISE}
uniform float uDim;
varying vec2 vUv; varying float vF; varying vec4 vB; varying vec3 vC;
void main() {
  float k = vB.x; float y = vUv.y * vB.w;
  float s1 = vn2(vec2(y * 1.3 - uTime * 16.0, vUv.x * 6.2832 + vB.z));
  float s2 = vn2(vec2(y * 3.1 - uTime * 27.0, vUv.x * 12.566 - vB.z));
  float energy = 0.55 + 0.6 * (s1 * 0.6 + s2 * 0.4);
  float body = 1.0 - smoothstep(0.15, 0.95, vF);
  float core = 1.0 - smoothstep(0.0, 0.45, vF);
  float a = body * energy;
  if (vB.y > 0.5 && vB.y < 1.5) {
    float fl = step(0.3, vn2(vec2(uTime * 45.0 + vB.z * 13.0, y * 0.7)));
    a *= 0.45 + 0.9 * fl;
  }
  if (vB.y > 1.5) {
    float sp = 0.5 + 0.5 * sin(vUv.x * 12.566 + y * 2.0 - uTime * 20.0);
    a *= 0.7 + 0.6 * sp;
  }
  vec3 col = mix(vC, vec3(1.0), core * 0.85 * (0.35 + 0.65 * uDim));
  gl_FragColor = vec4(col, clamp(a * k * 1.2 * uDim, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

const SPIKE_VS = /* glsl */ `
attribute vec4 aB; attribute vec4 aC;
varying vec3 vW; varying vec3 vC; varying float vH;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = wp.xyz; vH = position.y; vC = aC.rgb;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
// гранёный лёд: плоские нормали через производные, ледяной френель, блик и светлая вершина
const SPIKE_FS = /* glsl */ `
uniform vec3 uSun;
varying vec3 vW; varying vec3 vC; varying float vH;
void main() {
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  float fr = pow(1.0 - abs(dot(N, V)), 2.0);
  float l = abs(dot(N, uSun)) * 0.6 + 0.4;
  vec3 col = mix(vC * 0.35, vC, vH) * l + vec3(0.85, 0.97, 1.0) * fr * 0.9 + vec3(1.0) * smoothstep(0.75, 1.0, vH) * 0.5;
  col += pow(max(dot(reflect(-uSun, N), V), 0.0), 24.0) * 0.8;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const SHIELD_VS = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vV;
void main() {
  vP = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
// энергощит: процедурные соты + френелевская кромка + бегущая полоса + волна от попадания
const SHIELD_FS = /* glsl */ `
uniform float uTime; uniform vec3 uColor; uniform float uHit; uniform float uPlanar;
varying vec3 vP; varying vec3 vN; varying vec3 vV;
${NOISE}
float hexD(vec2 p) { p = abs(p); return max(dot(p, vec2(0.5, 0.8660254)), p.x); }
vec4 hexG(vec2 uv) {
  vec2 rr = vec2(1.0, 1.7320508); vec2 hh = rr * 0.5;
  vec2 a = mod(uv, rr) - hh; vec2 b = mod(uv - hh, rr) - hh;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  return vec4(gv, uv - gv);
}
void main() {
  vec3 n = normalize(vP);
  vec2 uv = uPlanar > 0.5 ? vP.xy * 9.0 : vec2(atan(n.z, n.x) * 2.1884, n.y * 5.5);
  vec4 hg = hexG(uv * (uPlanar > 0.5 ? 1.6 : 1.05));
  float ed = 0.5 - hexD(hg.xy);
  float line = smoothstep(0.075, 0.025, ed);
  float glowL = smoothstep(0.2, 0.0, ed);
  float cid = h21(hg.zw);
  float pulse = 0.5 + 0.5 * sin(uTime * 2.5 + cid * 6.2832);
  float fr = pow(1.0 - abs(dot(normalize(vN), vV)), 2.2);
  float scan = smoothstep(0.96, 1.0, sin(vP.y * 3.0 - uTime * 3.0) * 0.5 + 0.5);
  float rip = uHit * smoothstep(0.12, 0.0, abs(fract(length(vP.xz) * 1.2 - uTime * 2.6) - 0.5));
  // V7: читаемый щит — прозрачная середина, чёткие соты, глубокая циан/маджента кромка (нормальное смешивание, без «белого пятна»)
  vec3 rim = mix(uColor, vec3(1.0, 0.25, 0.85), smoothstep(0.35, 1.0, fr));
  float a = fr * 0.75 + line * (0.55 + 0.3 * pulse) + glowL * 0.08 + scan * 0.12 + rip * 0.55 + uHit * line * 0.3;
  vec3 col = mix(uColor * 0.55, uColor * 1.5, line) * (0.85 + pulse * 0.25);
  col = mix(col, rim * 1.4, fr * 0.8) + vec3(1.0, 0.6, 1.0) * rip * 0.6;
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.85));
  #include <colorspace_fragment>
}`;

// ---------- материалы щитов (общие для моделей) ----------
const shieldMats: THREE.ShaderMaterial[] = [];
export function hexShieldMaterial(color: number, planar = false): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: VFX_TIME, uColor: { value: new THREE.Color(color) }, uHit: { value: 0 }, uPlanar: { value: planar ? 1 : 0 } },
    vertexShader: SHIELD_VS, fragmentShader: SHIELD_FS, transparent: true, depthWrite: false,
    blending: planar ? THREE.AdditiveBlending : THREE.NormalBlending, side: planar ? THREE.DoubleSide : THREE.FrontSide,
  });
  shieldMats.push(m); return m;
}
let panelMat: THREE.ShaderMaterial | null = null;
export function shieldPanelMaterial() { return panelMat || (panelMat = hexShieldMaterial(0x6ad8ff, true)); }
/** Волна по щиту при попадании. */
export function pulseShield(obj: THREE.Object3D | undefined) {
  if (!obj) return;
  obj.traverse(o => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m && m.uniforms && m.uniforms.uHit) m.uniforms.uHit.value = 1; });
}

// ---------- пул инстансов с плоскими атрибутами ----------
class InstPool {
  mesh: THREE.InstancedMesh; bufs: Float32Array[]; attrs: THREE.InstancedBufferAttribute[];
  constructor(scene: THREE.Scene, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, names: string[], order = 0) {
    this.bufs = names.map(() => new Float32Array(cap * 4));
    this.attrs = names.map((nm, i) => { const a = new THREE.InstancedBufferAttribute(this.bufs[i], 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(nm, a); return a; });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }
  set(slot: number, i: number, x: number, y: number, z: number, w: number) { const b = this.bufs[slot], o = i * 4; b[o] = x; b[o + 1] = y; b[o + 2] = z; b[o + 3] = w; }
  useMatrix = false;
  commit(n: number) {
    this.mesh.count = n; if (n <= 0) return;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    if (this.useMatrix) { const im = this.mesh.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, n * 16); im.needsUpdate = true; }
  }
}
/** Плоское хранилище частиц: stride чисел на частицу, удаление перестановкой с последней. */
class Soa {
  d: Float32Array; n = 0; ov = 0; lim: number;
  constructor(public cap: number, public stride: number) { this.d = new Float32Array(cap * stride); this.lim = cap; }
  alloc(): number { if (this.n < this.lim) return (this.n++) * this.stride; this.ov = (this.ov + 1) % Math.max(1, this.n); return this.ov * this.stride; }
  kill(i: number) { const s = this.stride; this.n--; if (i !== this.n) this.d.copyWithin(i * s, this.n * s, this.n * s + s); }
}

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

function addMat(vs: string, fs: string, additive = true, extra: Record<string, THREE.IUniform> = {}) {
  return new THREE.ShaderMaterial({ uniforms: { uTime: VFX_TIME, uSun: SUN, ...extra }, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
}

export class GlslVfx {
  // stride-раскладки
  sparks = new Soa(700, 14);   // px py pz vx vy vz life max size grav drag r g b
  smoke = new Soa(520, 18);    // px py pz vx vy vz life max size grow alpha r g b seed drag buoy mode
  flares = new Soa(72, 10);    // px py pz life max size r g b seed
  fires = new Soa(56, 14);     // px py pz life max size r1 g1 b1 r2 g2 b2 seed rise
  shocks = new Soa(56, 11);    // px py pz life max radius r g b type width
  ground = new Soa(28, 11);    // px py pz life max radius r g b type seed
  spikes = new Soa(180, 12);   // px pz h w tx tz life max r g b seed
  beams = new Soa(420, 16);    // px py pz qx qy qz qw len width life max r g b type seed
  pSpark: InstPool; pSmoke: InstPool; pFlare: InstPool; pFire: InstPool; pShock: InstPool; pGround: InstPool; pSpike: InstPool; pBeam: InstPool;
  peak = { sparks: 0, smoke: 0, flares: 0, fireballs: 0, shocks: 0, puddles: 0, spikes: 0, beams: 0 };
  private gSlot = 0;
  uDim = { value: 1 }; dimMin = 1;   // V10: умная читаемость лучей
  setQuality(q: number) { for (const s of [this.sparks, this.smoke, this.flares, this.fires, this.shocks, this.ground, this.spikes, this.beams]) s.lim = Math.max(8, Math.floor(s.cap * q)); }

  constructor(scene: THREE.Scene) {
    const quad = () => new THREE.PlaneGeometry(1, 1);
    this.pSpark = new InstPool(scene, quad(), addMat(SPARK_VS, SPARK_FS), 700, ['aA', 'aB', 'aC'], 4);
    const ico = new THREE.IcosahedronGeometry(1, 2);
    this.pSmoke = new InstPool(scene, ico, addMat(SMOKE_VS, SMOKE_FS, false), 520, ['aA', 'aB', 'aC'], 3);
    this.pFlare = new InstPool(scene, quad(), addMat(BILL_VS, FLARE_FS), 72, ['aA', 'aB', 'aC', 'aD'], 6);
    this.pFire = new InstPool(scene, quad(), addMat(BILL_VS, FIRE_FS, false), 56, ['aA', 'aB', 'aC', 'aD'], 5);
    const gq = () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.pShock = new InstPool(scene, gq(), addMat(GROUND_VS, SHOCK_FS), 56, ['aA', 'aB', 'aC'], 2);
    const gm = addMat(GROUND_VS, GROUND_FS, false); gm.polygonOffset = true; gm.polygonOffsetFactor = -2; gm.polygonOffsetUnits = -2;
    this.pGround = new InstPool(scene, gq(), gm, 28, ['aA', 'aB', 'aC'], 1);
    const cone = new THREE.ConeGeometry(1, 1, 5, 1).translate(0, 0.5, 0).toNonIndexed();
    const sm = new THREE.ShaderMaterial({ uniforms: { uSun: SUN }, vertexShader: SPIKE_VS, fragmentShader: SPIKE_FS });
    this.pSpike = new InstPool(scene, cone, sm, 180, ['aB', 'aC'], 0);
    this.pSpike.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.pSpike.useMatrix = true;
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
    this.pBeam = new InstPool(scene, cyl, addMat(BEAM_VS, BEAM_FS, true, { uDim: this.uDim }), 420, ['aB', 'aC'], 5);
    this.pBeam.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.pBeam.useMatrix = true;
  }

  // ---------- эмиттеры ----------
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grav: number, drag: number, color: number) {
    const S = this.sparks, o = S.alloc(), d = S.d; _c.set(color);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = life; d[o + 7] = life; d[o + 8] = size; d[o + 9] = grav; d[o + 10] = drag; d[o + 11] = _c.r; d[o + 12] = _c.g; d[o + 13] = _c.b;
  }
  /** mode 0 — дульный дымок (рост ×3.4), mode 1 — мультяшный клуб (быстрый рост, «сдувание»). */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: number, mode: number, alpha: number, grow = 1.6) {
    const S = this.smoke, o = S.alloc(), d = S.d; _c.set(color);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz; d[o + 6] = life; d[o + 7] = life; d[o + 8] = size; d[o + 9] = grow; d[o + 10] = alpha;
    d[o + 11] = _c.r; d[o + 12] = _c.g; d[o + 13] = _c.b; d[o + 14] = Math.random() * 10; d[o + 15] = mode ? 2.2 : 2.6; d[o + 16] = mode ? 0.9 : 0.6; d[o + 17] = mode;
  }
  flare(x: number, y: number, z: number, color: number, size: number, life: number) {
    const S = this.flares, o = S.alloc(), d = S.d; _c.set(color);
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = life; d[o + 4] = life; d[o + 5] = size; d[o + 6] = _c.r; d[o + 7] = _c.g; d[o + 8] = _c.b; d[o + 9] = Math.random() * 6.28;
  }
  fireball(x: number, y: number, z: number, size: number, c1: number, c2: number, life = 0.6, rise = 1.2) {
    const S = this.fires, o = S.alloc(), d = S.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = life; d[o + 4] = life; d[o + 5] = size;
    _c.set(c1); d[o + 6] = _c.r; d[o + 7] = _c.g; d[o + 8] = _c.b; _c.set(c2); d[o + 9] = _c.r; d[o + 10] = _c.g; d[o + 11] = _c.b; d[o + 12] = Math.random() * 10; d[o + 13] = rise;
  }
  /** type 0 — ударная волна, 1 — морозное кольцо с кристаллами, 2 — орбитальное ядро. */
  shock(x: number, z: number, color: number, radius: number, life: number, type = 0, width = 0.07) {
    const S = this.shocks, o = S.alloc(), d = S.d; _c.set(color);
    d[o] = x; d[o + 1] = 0.07 + Math.random() * 0.03; d[o + 2] = z; d[o + 3] = life; d[o + 4] = life; d[o + 5] = radius; d[o + 6] = _c.r; d[o + 7] = _c.g; d[o + 8] = _c.b; d[o + 9] = type; d[o + 10] = width;
  }
  /** type 0 — ожог, 1 — кислота, 2 — магма, 3 — энергия. */
  puddle(x: number, z: number, radius: number, color: number, life: number, type: number) {
    const S = this.ground, o = S.alloc(), d = S.d; _c.set(color);
    this.gSlot = (this.gSlot + 1) % 28;
    d[o] = x; d[o + 1] = 0.022 + this.gSlot * 0.0007; d[o + 2] = z; d[o + 3] = life; d[o + 4] = life; d[o + 5] = radius; d[o + 6] = _c.r; d[o + 7] = _c.g; d[o + 8] = _c.b; d[o + 9] = type; d[o + 10] = Math.random() * 10;
  }
  spike(x: number, z: number, h: number, w: number, tilt: number, life: number, color: number) {
    const S = this.spikes, o = S.alloc(), d = S.d; _c.set(color); const a = Math.random() * 6.28;
    d[o] = x; d[o + 1] = z; d[o + 2] = h; d[o + 3] = w; d[o + 4] = Math.cos(a) * tilt; d[o + 5] = Math.sin(a) * tilt; d[o + 6] = life; d[o + 7] = life; d[o + 8] = _c.r; d[o + 9] = _c.g; d[o + 10] = _c.b; d[o + 11] = Math.random() * 6.28;
  }
  /** type 0 — энергия, 1 — молния, 2 — орбитальный столб. */
  beam(a: THREE.Vector3, b: THREE.Vector3, color: number, width: number, life: number, type = 0) {
    _p.subVectors(b, a); const len = _p.length(); if (len < 1e-4) return; _p.divideScalar(len);
    _q.setFromUnitVectors(UP, _p);
    const S = this.beams, o = S.alloc(), d = S.d; _c.set(color);
    d[o] = a.x; d[o + 1] = a.y; d[o + 2] = a.z; d[o + 3] = _q.x; d[o + 4] = _q.y; d[o + 5] = _q.z; d[o + 6] = _q.w; d[o + 7] = len; d[o + 8] = width; d[o + 9] = life; d[o + 10] = life;
    d[o + 11] = _c.r; d[o + 12] = _c.g; d[o + 13] = _c.b; d[o + 14] = type; d[o + 15] = Math.random() * 10;
  }

  // ---------- кадр ----------
  update(dt: number) {
    VFX_TIME.value += dt;
    for (const m of shieldMats) if (m.uniforms.uHit.value > 0) m.uniforms.uHit.value = Math.max(0, m.uniforms.uHit.value - dt * 2.5);
    // искры
    let S = this.sparks, d = S.d, st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) {
      const o = i * st; d[o + 6] -= dt; if (d[o + 6] <= 0) { S.kill(i); continue; }
      d[o + 4] += d[o + 9] * dt; const dr = Math.max(0, 1 - d[o + 10] * dt); d[o + 3] *= dr; d[o + 4] *= dr; d[o + 5] *= dr;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
    }
    let P = this.pSpark;
    for (let i = 0; i < S.n; i++) { const o = i * st, k = d[o + 6] / d[o + 7]; P.set(0, i, d[o], d[o + 1], d[o + 2], d[o + 8] * 2.2 * Math.min(1, k * 1.6)); P.set(1, i, d[o + 3], d[o + 4], d[o + 5], k); P.set(2, i, d[o + 11], d[o + 12], d[o + 13], 0); }
    P.commit(S.n); this.peak.sparks = Math.max(this.peak.sparks, S.n);
    // дым
    S = this.smoke; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) {
      const o = i * st; d[o + 6] -= dt; if (d[o + 6] <= 0) { S.kill(i); continue; }
      const dr = Math.max(0, 1 - d[o + 15] * dt); d[o + 3] *= dr; d[o + 4] *= dr; d[o + 5] *= dr; d[o + 4] += d[o + 16] * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
    }
    P = this.pSmoke;
    for (let i = 0; i < S.n; i++) {
      const o = i * st, life = d[o + 6] / d[o + 7], age = 1 - life; let sc: number, sy = 1;
      if (d[o + 17] < 0.5) sc = d[o + 8] * (1 + age * 2.4) * Math.min(1, life * 3);
      else { sc = d[o + 8] * (0.35 + d[o + 9] * (1 - Math.pow(1 - Math.min(1, age * 2.2), 3))) * (age > 0.6 ? Math.max(0.05, 1 - (age - 0.6) / 0.4) : 1); sy = 0.9; }
      const dark = 1 - age * 0.35;
      P.set(0, i, d[o], d[o + 1], d[o + 2], sc); P.set(1, i, sy, age, d[o + 10], d[o + 14]); P.set(2, i, d[o + 11] * dark, d[o + 12] * dark, d[o + 13] * dark, 0);
    }
    P.commit(S.n); this.peak.smoke = Math.max(this.peak.smoke, S.n);
    // вспышки
    S = this.flares; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) { const o = i * st; d[o + 3] -= dt; if (d[o + 3] <= 0) S.kill(i); }
    P = this.pFlare;
    for (let i = 0; i < S.n; i++) { const o = i * st, k = d[o + 3] / d[o + 4]; P.set(0, i, d[o], d[o + 1], d[o + 2], d[o + 5] * (0.6 + 0.4 * k)); P.set(1, i, k, d[o + 9], d[o + 9], 0); P.set(2, i, d[o + 6], d[o + 7], d[o + 8], 0); P.set(3, i, 1, 1, 1, 0); }
    P.commit(S.n); this.peak.flares = Math.max(this.peak.flares, S.n);
    // огненные шары
    S = this.fires; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) { const o = i * st; d[o + 3] -= dt; if (d[o + 3] <= 0) { S.kill(i); continue; } d[o + 1] += d[o + 13] * dt; }
    P = this.pFire;
    for (let i = 0; i < S.n; i++) { const o = i * st, age = 1 - d[o + 3] / d[o + 4]; const sc = d[o + 5] * (0.45 + 0.75 * (1 - Math.pow(1 - Math.min(1, age * 2.5), 3)) + age * 0.25); P.set(0, i, d[o], d[o + 1], d[o + 2], sc); P.set(1, i, age, d[o + 12] * 0.3, d[o + 12], 0); P.set(2, i, d[o + 6], d[o + 7], d[o + 8], 0); P.set(3, i, d[o + 9], d[o + 10], d[o + 11], 0); }
    P.commit(S.n); this.peak.fireballs = Math.max(this.peak.fireballs, S.n);
    // ударные волны
    S = this.shocks; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) { const o = i * st; d[o + 3] -= dt; if (d[o + 3] <= 0) S.kill(i); }
    P = this.pShock;
    for (let i = 0; i < S.n; i++) { const o = i * st, k = 1 - d[o + 3] / d[o + 4]; const r = d[o + 5] * (0.15 + 0.85 * Math.pow(k, 0.6)); P.set(0, i, d[o], d[o + 1], d[o + 2], r); P.set(1, i, k, d[o + 9], d[o + 10], i * 1.37); P.set(2, i, d[o + 6], d[o + 7], d[o + 8], 0); }
    P.commit(S.n); this.peak.shocks = Math.max(this.peak.shocks, S.n);
    // ожоги и лужи
    S = this.ground; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) { const o = i * st; d[o + 3] -= dt; if (d[o + 3] <= 0) S.kill(i); }
    P = this.pGround;
    for (let i = 0; i < S.n; i++) { const o = i * st, left = d[o + 3], age = d[o + 4] - left; const fade = Math.min(1, left * 1.2) * Math.min(1, age * 8 + 0.2); const grow = Math.min(1, 0.4 + age * 4); P.set(0, i, d[o], d[o + 1], d[o + 2], d[o + 5] * grow); P.set(1, i, fade, d[o + 9], d[o + 10], age); P.set(2, i, d[o + 6], d[o + 7], d[o + 8], d[o + 10]); }
    P.commit(S.n); this.peak.puddles = Math.max(this.peak.puddles, S.n);
    // ледяные шипы
    S = this.spikes; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) { const o = i * st; d[o + 6] -= dt; if (d[o + 6] <= 0) S.kill(i); }
    P = this.pSpike;
    for (let i = 0; i < S.n; i++) {
      const o = i * st, age = d[o + 7] - d[o + 6];
      const up = age < 0.14 ? (age / 0.14) * 1.15 : age < 0.24 ? 1.15 - (age - 0.14) * 1.5 : 1;
      const sink = Math.min(1, d[o + 6] / 0.35);
      const hh = d[o + 2] * up * sink, ww = d[o + 3] * Math.max(0.3, sink);
      _q.setFromEuler(_e.set(d[o + 4], d[o + 11], d[o + 5]));
      _m.compose(_p.set(d[o], -0.05, d[o + 1]), _q, _s.set(ww, Math.max(0.001, hh), ww));
      P.mesh.setMatrixAt(i, _m); P.set(0, i, age, d[o + 11], 0, 0); P.set(1, i, d[o + 8], d[o + 9], d[o + 10], 0);
    }
    P.commit(S.n); this.peak.spikes = Math.max(this.peak.spikes, S.n);
    // лучи
    S = this.beams; d = S.d; st = S.stride;
    for (let i = S.n - 1; i >= 0; i--) { const o = i * st; d[o + 9] -= dt; if (d[o + 9] <= 0) S.kill(i); }
    P = this.pBeam;
    { let heavy = 0; for (let i = 0; i < S.n; i++) { const o = i * st; if (d[o + 14] > 1.5 || d[o + 8] >= 0.14) heavy++; }
      const tgt = heavy >= 3 ? Math.max(0.58, 1 - 0.07 * (heavy - 2)) : 1;
      this.uDim.value += (tgt - this.uDim.value) * Math.min(1, dt * 10); if (this.uDim.value < this.dimMin) this.dimMin = this.uDim.value; }
    const wDim = 0.72 + 0.28 * this.uDim.value;
    for (let i = 0; i < S.n; i++) {
      const o = i * st, k = d[o + 9] / d[o + 10], w = d[o + 8] * (0.35 + 0.65 * k) * wDim;
      _q2.set(d[o + 3], d[o + 4], d[o + 5], d[o + 6]);
      _m.compose(_p.set(d[o], d[o + 1], d[o + 2]), _q2, _s.set(w, d[o + 7], w));
      P.mesh.setMatrixAt(i, _m); P.set(0, i, k, d[o + 14], d[o + 15], d[o + 7]); P.set(1, i, d[o + 11], d[o + 12], d[o + 13], 0);
    }
    P.commit(S.n); this.peak.beams = Math.max(this.peak.beams, S.n);
  }
  get active() { return this.sparks.n + this.smoke.n + this.flares.n + this.fires.n + this.shocks.n + this.ground.n + this.spikes.n + this.beams.n; }
}
