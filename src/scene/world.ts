import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BIOMES, type BiomeDef } from '../config';
import { mat, M, G, makeCrate, mergeStatic } from './models';
import { noiseTexture, tileTexture, brickTexture, cobbleTexture, runeTexture, glowTexture, blobTexture } from './textures';

export const TILE = 1.75;
/** V11: шаг между клетками (+20% воздуха между площадками) и размер самой площадки. */
export const STEP = 2.1;
export const PAD = TILE * 0.95;

/** V9: процедурная карта окружения для PBR-бликов: небесный купол, студийные софтбоксы, тёплое солнце.
 *  Крошечная временная сцена запекается в PMREM и сразу освобождается — 0 дополнительных draw calls в кадре. */
function studioEnvironment(pmrem: THREE.PMREMGenerator): THREE.Texture {
  const sc = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  const skyGeo = new THREE.SphereGeometry(30, 32, 16);
  const pos = skyGeo.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
  const zen = new THREE.Color(0x3f7fd8), hor = new THREE.Color(0xe8f2ff), gnd = new THREE.Color(0x3a3228), gh = new THREE.Color(0x9a8a70);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 30;
    if (y >= 0) c.copy(hor).lerp(zen, Math.pow(y, 0.6)); else c.copy(gh).lerp(gnd, Math.min(1, -y * 2.5));
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  sc.add(new THREE.Mesh(skyGeo, skyMat)); disposables.push(skyGeo, skyMat);
  const box = new THREE.BoxGeometry(1, 1, 1); disposables.push(box);
  const panel = (col: number, k: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) }); disposables.push(m);
    const ms = new THREE.Mesh(box, m); ms.position.set(x, y, z); ms.scale.set(sx, sy, sz); ms.lookAt(0, 0, 0); sc.add(ms);
  };
  panel(0xffffff, 5.5, 0, 18, 0, 10, 10, 0.3);        // верхний софтбокс
  panel(0xcfe2ff, 3.2, -16, 6, 4, 2, 10, 0.3);        // холодная боковая полоса
  panel(0xffe6c8, 3.0, 16, 5, -3, 2, 9, 0.3);         // тёплая боковая полоса
  panel(0xffd9a0, 2.6, 0, 4, -18, 12, 3, 0.3);        // контровой свет
  panel(0xffffff, 1.6, 0, 3, 18, 14, 2, 0.3);         // фронтальная заливка
  const sunGeo = new THREE.SphereGeometry(1.6, 16, 8), sunMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff0d0).multiplyScalar(40) });
  const sun = new THREE.Mesh(sunGeo, sunMat); sun.position.set(10, 16, 8); sc.add(sun); disposables.push(sunGeo, sunMat);
  const tex = pmrem.fromScene(sc, 0.02).texture;
  for (const d of disposables) d.dispose();
  return tex;
}
export const GRID_COLS = 4, GRID_ROWS = 3;
export const WALL_Z = 1.2;           // фронт стены — сюда доходят монстры
export const SPAWN_Z = -25;
export const LANE_HALF = 3.6;

/** Порядок открытия клеток (индекс = row*4+col). Сначала 3x2, затем до 4x3. */
export const SLOT_ORDER = [0, 1, 2, 4, 5, 6, 3, 7, 8, 9, 10, 11];

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(48, 1, 0.1, 220);
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  skyMat: THREE.ShaderMaterial;
  groundMat: THREE.MeshStandardMaterial;
  laneMat: THREE.MeshStandardMaterial;
  edgeMat: THREE.MeshStandardMaterial;
  capMat: THREE.MeshStandardMaterial;
  gridGroup = new THREE.Group();
  tiles: THREE.Mesh[] = [];
  tileMats: THREE.MeshStandardMaterial[] = [];
  tileHighlights: THREE.Mesh[] = [];
  lockMarker: THREE.Group;
  bastion = new THREE.Group();
  bastionStage = -1;
  trimGroup = new THREE.Group();
  turboRing: THREE.Mesh;
  auraRing: THREE.Mesh;
  props = new THREE.Group();
  linkGroup = new THREE.Group();
  crate: THREE.Group;
  gate: THREE.Group = new THREE.Group();
  runeMat!: THREE.MeshBasicMaterial;
  flameMat!: THREE.MeshStandardMaterial;
  flames!: THREE.InstancedMesh;
  glowMat!: THREE.PointsMaterial;
  ambMat!: THREE.PointsMaterial;
  ambient!: THREE.Points;
  ambMode: string = 'tree';
  evo = new THREE.Group();
  evoKey = '';
  cannon = new THREE.Group();
  cannonHead = new THREE.Group();
  cannonMuzzle = new THREE.Object3D();
  cannonRecoil = 0;
  wallShake = 0;
  cannonMuzzle2 = new THREE.Object3D();
  metaGroup = new THREE.Group();
  meta: { twin: boolean; rank: number; aura: number | null; cosmic: boolean; pylons: boolean } = { twin: false, rank: 1, aura: null, cosmic: false, pylons: false };
  pylons: THREE.Group[] = [];
  pylonFlash = [0, 0];
  punch = 0;
  blobGeo = new THREE.PlaneGeometry(1, 1);
  blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.85 });
  socketGeo: THREE.BufferGeometry | null = null;
  camBase = new THREE.Vector3();
  camLook = new THREE.Vector3();
  gridOffsetX = 0;
  private biomeFrom: BiomeDef = BIOMES[0];
  private biomeTo: BiomeDef = BIOMES[0];
  private biomeK = 1;
  biomeIndex = -1;
  pick = new THREE.Raycaster();
  deckPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.95);
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = studioEnvironment(pmrem); // V9: процедурная студия + небо + тёплое солнце
    this.scene.environmentIntensity = 0.62;
    pmrem.dispose();

    // небо — градиентная сфера
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP;\nvoid main(){ float h = clamp(vP.y*1.6+0.25,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, pow(h,0.8)),1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), this.skyMat);
    this.scene.add(sky);
    this.scene.fog = new THREE.Fog(0xffffff, 30, 95);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.position.set(-9, 22, 10);
    this.sun.target.position.set(0, 0, -10);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -14; sc.right = 14; sc.top = 26; sc.bottom = -16; sc.near = 1; sc.far = 70;
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    // земля
    this.groundMat = new THREE.MeshStandardMaterial({ map: noiseTexture(256, 0.22, 80, 14), roughness: 0.95 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    this.scene.add(ground);
    // боевая дорожка: брусчатка, фаски бордюров, руны, факелы
    this.laneMat = new THREE.MeshStandardMaterial({ map: cobbleTexture(), roughness: 0.82, metalness: 0.02 });
    (this.laneMat.map as THREE.Texture).repeat.set(1.6, 9);
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_HALF * 2 + 1.2, 60), this.laneMat);
    lane.rotation.x = -Math.PI / 2; lane.position.set(0, 0.01, -26); lane.receiveShadow = true;
    this.scene.add(lane);
    this.edgeMat = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.75, flatShading: true });
    const capMat = this.capMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.6, flatShading: true });
    const curbGeo = new THREE.CylinderGeometry(0.22, 0.3, 60, 6, 1); curbGeo.rotateX(Math.PI / 2);
    for (const x of [-LANE_HALF - 0.75, LANE_HALF + 0.75]) {
      const e = new THREE.Mesh(curbGeo, this.edgeMat); e.position.set(x, 0.14, -26); e.receiveShadow = true; e.castShadow = true; this.scene.add(e);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 60), capMat); cap.position.set(x, 0.33, -26); cap.receiveShadow = true; this.scene.add(cap);
    }
    // светящиеся руны на дорожке
    this.runeMat = new THREE.MeshBasicMaterial({ map: runeTexture(), color: 0x7affc8, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const runes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.7, 1.7), this.runeMat, 4);
    const dmy = new THREE.Object3D();
    [-21, -15, -9, -3].forEach((z, i) => { dmy.position.set(0, 0.03, z); dmy.rotation.set(-Math.PI / 2, 0, i * 0.7); dmy.updateMatrix(); runes.setMatrixAt(i, dmy.matrix); });
    this.scene.add(runes);
    // факелы вдоль бордюров
    const torchZ = [-22, -16.5, -11, -5.5];
    const n = torchZ.length * 2;
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.11, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x3a3030, roughness: 0.6, metalness: 0.5, flatShading: true }), n);
    const bowls = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.1, 0.18, 7), new THREE.MeshStandardMaterial({ color: 0xc8a050, roughness: 0.3, metalness: 0.9, flatShading: true }), n);
    this.flameMat = new THREE.MeshStandardMaterial({ color: 0xffb040, emissive: 0xff7a1a, emissiveIntensity: 2.5, flatShading: true });
    const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.42, 6), this.flameMat, n);
    const glowPos: number[] = [];
    let k = 0;
    for (const z of torchZ) for (const sx of [-1, 1]) {
      const x = sx * (LANE_HALF + 1.25);
      dmy.rotation.set(0, 0, 0); dmy.position.set(x, 0.7, z); dmy.updateMatrix(); posts.setMatrixAt(k, dmy.matrix);
      dmy.position.set(x, 1.45, z); dmy.updateMatrix(); bowls.setMatrixAt(k, dmy.matrix);
      dmy.position.set(x, 1.72, z); dmy.updateMatrix(); flames.setMatrixAt(k, dmy.matrix);
      glowPos.push(x, 1.75, z); k++;
    }
    posts.castShadow = true; bowls.castShadow = true;
    this.flames = flames;
    this.scene.add(posts, bowls, flames);
    const glowGeo = new THREE.BufferGeometry(); glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
    this.glowMat = new THREE.PointsMaterial({ map: glowTexture(), color: 0xff9a3a, size: 2.4, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, sizeAttenuation: true });
    this.scene.add(new THREE.Points(glowGeo, this.glowMat));
    // атмосферные частицы биома
    const AN = 340; const ap = new Float32Array(AN * 3);
    for (let i = 0; i < AN; i++) { ap[i * 3] = (Math.random() - 0.5) * 30; ap[i * 3 + 1] = Math.random() * 10; ap[i * 3 + 2] = -40 + Math.random() * 50; }
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
    this.ambMat = new THREE.PointsMaterial({ map: glowTexture(), color: 0xfff0a0, size: 0.22, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.ambient = new THREE.Points(ag, this.ambMat); this.ambient.frustumCulled = false;
    this.scene.add(this.ambient);
    this.scene.add(this.evo);
    // холодный контровой свет
    const rim = new THREE.DirectionalLight(0x9ac8ff, 0.9); rim.position.set(6, 10, -30); this.scene.add(rim);
    this.scene.add(this.props);

    // бастион + сетка
    this.scene.add(this.bastion);
    this.bastion.add(this.trimGroup);
    const tileTex = tileTexture();
    const frameTex = cellFrameTexture();
    const socketMat = new THREE.MeshStandardMaterial({ color: 0x9aa6bc, roughness: 0.28, metalness: 0.85, flatShading: true });
    for (let r = 0; r < GRID_ROWS; r++) for (let c = 0; c < GRID_COLS; c++) {
      const m = new THREE.MeshStandardMaterial({ map: tileTex, color: 0xdfe8f5, roughness: 0.5, metalness: 0.2, emissive: 0x000000 });
      const t = new THREE.Mesh(new THREE.BoxGeometry(PAD, 0.16, PAD), m);
      t.position.copy(this.tileLocal(r * GRID_COLS + c));
      t.position.y = 0.88;
      t.receiveShadow = true; t.castShadow = false;
      t.userData.idx = r * GRID_COLS + c;
      t.visible = false;
      this.gridGroup.add(t); this.tiles.push(t); this.tileMats.push(m);
      // V17: светящаяся рамка-фаска клетки вместо кольца (тон задаёт материал)
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(PAD * 1.1, PAD * 1.1), new THREE.MeshBasicMaterial({ map: frameTex, color: 0x5affa0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      hl.rotation.x = -Math.PI / 2; hl.position.copy(t.position); hl.position.y = 1.0; hl.visible = false; hl.renderOrder = 4;
      this.gridGroup.add(hl); this.tileHighlights.push(hl);
    }
    this.frameMesh = new THREE.Mesh(new THREE.BufferGeometry(), socketMat); this.frameMesh.receiveShadow = true; this.frameMesh.castShadow = false; this.frameMesh.frustumCulled = false; this.gridGroup.add(this.frameMesh);
    this.lockMarker = new THREE.Group();
    const lm = new THREE.Mesh(new THREE.BoxGeometry(PAD * 0.97, 0.06, PAD * 0.97), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.25, toneMapped: false }));
    this.lockMarker.add(lm);
    const plus1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.12), new THREE.MeshBasicMaterial({ color: 0xffd34a, toneMapped: false }));
    const plus2 = plus1.clone(); plus2.rotation.y = Math.PI / 2;
    this.lockMarker.add(plus1, plus2);
    this.gridGroup.add(this.lockMarker);
    this.gridGroup.add(this.linkGroup);
    this.scene.add(this.gridGroup);

    const ringGeo = new THREE.TorusGeometry(5.3, 0.08, 6, 64);
    this.turboRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x3affff, transparent: true, opacity: 0.0, toneMapped: false }));
    this.turboRing.rotation.x = Math.PI / 2; this.turboRing.scale.set(1, 0.85, 1); this.turboRing.position.set(0, 1.0, 4.6);
    this.scene.add(this.turboRing);
    this.auraRing = new THREE.Mesh(new THREE.TorusGeometry(5.6, 0.05, 6, 64), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.0, toneMapped: false }));
    this.auraRing.rotation.x = Math.PI / 2; this.auraRing.scale.set(1, 0.85, 1); this.auraRing.position.set(0, 0.95, 4.6);
    this.scene.add(this.auraRing);

    this.crate = makeCrate();
    this.crate.visible = false;
    this.scene.add(this.crate);

    this.resize();
  }

  tileLocal(idx: number): THREE.Vector3 {
    const r = Math.floor(idx / GRID_COLS), c = idx % GRID_COLS;
    return new THREE.Vector3((c - 1.5) * STEP, 1.0, WALL_Z + 1.7 + r * STEP);
  }
  tileWorld(idx: number): THREE.Vector3 {
    const v = this.tileLocal(idx); v.x += this.gridGroup.position.x; return v;
  }

  /** Обновить видимость клеток и сдвиг сетки к центру. */
  frameMesh!: THREE.Mesh;
  setSlots(unlocked: number, animateIdx = -1) {
    const open = new Set(SLOT_ORDER.slice(0, unlocked));
    let minC = 9, maxC = -9;
    for (const i of open) { const c = i % GRID_COLS; minC = Math.min(minC, c); maxC = Math.max(maxC, c); }
    this.gridOffsetX = -((minC + maxC) / 2 - 1.5) * STEP;
    for (let i = 0; i < this.tiles.length; i++) {
      const vis = open.has(i);
      const t = this.tiles[i];
      if (vis && !t.visible) { t.visible = true; if (i === animateIdx) { t.scale.setScalar(0.01); t.userData.pop = 0; } }
      t.visible = vis;
    }
    { // V11: рамки всех открытых клеток — одним мешем (−11 draw calls)
      const parts: THREE.BufferGeometry[] = [];
      for (const i of open) { const g = this.socket().clone(); g.translate(this.tiles[i].position.x, 0.9, this.tiles[i].position.z); parts.push(g); }
      this.frameMesh.geometry.dispose(); if (parts.length) { this.frameMesh.geometry = mergeGeometries(parts)!; this.frameMesh.visible = true; } else this.frameMesh.visible = false;
    }
    const next = SLOT_ORDER[unlocked];
    if (next !== undefined) {
      this.lockMarker.visible = true;
      this.lockMarker.position.copy(this.tileLocal(next)); this.lockMarker.position.y = 0.86;
      this.lockMarker.userData.idx = next;
    } else this.lockMarker.visible = false;
  }

  // V8: живые биомы — процедурные текстуры земли + инстансированные пропсы (по 1 вызову на тип)
  private groundTex: ({ map: THREE.CanvasTexture; em: THREE.CanvasTexture | null } | undefined)[] = [];
  floatGroup = new THREE.Group();
  pulseMats: THREE.MeshStandardMaterial[] = [];
  private makeGroundTex(idx: number) {
    const N = 512; const mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
    const c = mk(); const g = c.getContext('2d')!;
    let seed = 991 + idx * 313; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
    const img = g.getImageData(0, 0, N, N);
    for (let i = 0; i < img.data.length; i += 4) { const v = 255 * (1 - r() * (idx === 3 ? 0.07 : 0.16)); img.data[i] = img.data[i + 1] = img.data[i + 2] = v; }
    g.putImageData(img, 0, 0);
    const blot = (n: number, rmax: number, dark: number, light: number) => { for (let i = 0; i < n; i++) { const x = r() * N, y = r() * N, rr = 8 + r() * rmax; const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, r() < 0.5 ? 'rgba(0,0,0,' + dark + ')' : 'rgba(255,255,255,' + light + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); } };
    let em: HTMLCanvasElement | null = null;
    if (idx === 0) { // трава: травинки и мягкие пятна
      blot(70, 60, 0.14, 0.12);
      for (let i = 0; i < 2600; i++) { const x = r() * N, y = r() * N; g.strokeStyle = r() < 0.5 ? 'rgba(0,40,0,.18)' : 'rgba(255,255,220,.22)'; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 4 - r() * 6); g.stroke(); }
    } else if (idx === 1) { // песок: ветровая рябь
      blot(40, 90, 0.1, 0.14);
      for (let k = 0; k < 46; k++) { const y0 = k * (N / 46) + r() * 4; g.strokeStyle = k % 2 ? 'rgba(120,60,0,.16)' : 'rgba(255,255,240,.28)'; g.lineWidth = 2 + r() * 2; g.beginPath(); for (let x = 0; x <= N; x += 8) { const y = y0 + Math.sin(x / N * Math.PI * 4 + k * 0.7) * 6 + Math.sin(x / N * Math.PI * 10) * 1.5; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
    } else if (idx === 2) { // базальт: трещины + светящаяся лава в emissive
      blot(80, 50, 0.3, 0.06);
      em = mk(); const e = em.getContext('2d')!; e.fillStyle = '#000'; e.fillRect(0, 0, N, N);
      for (let k = 0; k < 16; k++) {
        let x = r() * N, y = r() * N; const pts: [number, number][] = [[x, y]];
        for (let s = 0; s < 9; s++) { x += (r() - 0.5) * 70; y += (r() - 0.5) * 70; pts.push([x, y]); }
        for (const [w, col, ctx] of [[7, 'rgba(0,0,0,.55)', g], [9, 'rgba(255,90,10,.35)', e], [3.5, 'rgba(255,190,60,1)', e]] as [number, string, CanvasRenderingContext2D][]) {
          ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.stroke();
        }
      }
    } else if (idx === 3) { // снег: сугробы, искры, ледяные прожилки
      blot(60, 80, 0.06, 0.2);
      for (let k = 0; k < 10; k++) { g.strokeStyle = 'rgba(60,110,160,.18)'; g.lineWidth = 1.5; g.beginPath(); let x = r() * N, y = r() * N; g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(r() * N, r() * N, 1.5, 1.5); }
    } else { // космос: тёмная порода + звёзды и руны в emissive
      blot(60, 70, 0.3, 0.08);
      em = mk(); const e = em.getContext('2d')!; e.fillStyle = '#000'; e.fillRect(0, 0, N, N);
      for (let i = 0; i < 420; i++) { e.fillStyle = r() < 0.7 ? 'rgba(200,170,255,' + (0.3 + r() * 0.7) + ')' : 'rgba(255,215,120,1)'; const s = r() < 0.9 ? 1.5 : 3; e.fillRect(r() * N, r() * N, s, s); }
      for (let k = 0; k < 5; k++) { const x = r() * N, y = r() * N, rr = 26 + r() * 30; e.strokeStyle = 'rgba(190,110,255,.9)'; e.lineWidth = 3; e.beginPath(); e.arc(x, y, rr, 0, Math.PI * 2); e.stroke(); e.lineWidth = 1.5; e.beginPath(); e.arc(x, y, rr * 0.7, 0, Math.PI * 2); e.stroke(); for (let s = 0; s < 6; s++) { const an = s / 6 * Math.PI * 2; e.beginPath(); e.moveTo(x + Math.cos(an) * rr * 0.7, y + Math.sin(an) * rr * 0.7); e.lineTo(x + Math.cos(an) * rr, y + Math.sin(an) * rr); e.stroke(); } }
    }
    const fin = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    return { map: fin(c), em: em ? fin(em) : null };
  }

  setBiome(idx: number, instant = false) {
    if (idx === this.biomeIndex) return;
    this.biomeIndex = idx;
    this.biomeFrom = instant ? BIOMES[idx] : this.currentBiomeBlend();
    this.biomeTo = BIOMES[idx];
    this.biomeK = instant ? 1 : 0;
    // земля мгновенно меняет фактуру, цвета плавно перетекают за ~0.8 с
    const gt = this.groundTex[idx] || (this.groundTex[idx] = this.makeGroundTex(idx));
    const hadEm = !!this.groundMat.emissiveMap;
    this.groundMat.map = gt.map; this.groundMat.emissiveMap = gt.em;
    this.groundMat.emissive.set(idx === 2 ? 0xff5a14 : idx === 4 ? 0xb46aff : 0x000000);
    this.groundMat.emissiveIntensity = idx === 2 ? 1.6 : idx === 4 ? 1.2 : 0;
    this.groundMat.roughness = idx === 3 ? 0.55 : idx === 2 ? 0.8 : 0.95;
    if (hadEm !== !!gt.em || true) this.groundMat.needsUpdate = true;
    const fog = this.scene.fog as THREE.Fog; fog.near = [30, 26, 18, 24, 26][idx]; fog.far = [95, 90, 72, 85, 100][idx];
    this.buildProps(BIOMES[idx]);
    this.applyBiome(instant ? 1 : 0);
    const flame = [0xff7a1a, 0xffa030, 0xff3a0a, 0x4ab8ff, 0xb44aff][idx];
    this.flameMat.emissive.set(flame); this.flameMat.color.set(flame).lerp(new THREE.Color(0xffffff), 0.4);
    this.glowMat.color.set(flame);
    this.runeMat.color.set([0x7affc8, 0xffc04a, 0xff5a2a, 0x8ad8ff, 0xd06aff][idx]);
    this.ambMode = BIOMES[idx].prop;
    this.ambMat.color.set([0xffe27a, 0xffd8a0, 0xff7a2a, 0xffffff, 0xe0c8ff][idx]);
    this.ambMat.size = [0.2, 0.12, 0.2, 0.24, 0.16][idx];
  }
  /** V18: цвет каменной кромки бордюра под биом (песчаник, базальт, снег, аметист). */
  static capFor(b: BiomeDef) { return ({ tree: 0xd8d2c4, cactus: 0xf0cf96, lava: 0x2c2428, ice: 0xf6fbff, crystal: 0x5a46a0 } as Record<string, number>)[b.prop] ?? 0xd8d2c4; }
  private blendC(a: number, b: number, k: number) { return new THREE.Color(a).lerp(new THREE.Color(b), k); }
  private currentBiomeBlend(): BiomeDef {
    const k = this.biomeK; const a = this.biomeFrom, b = this.biomeTo;
    const c = (x: number, y: number) => this.blendC(x, y, k).getHex();
    return { ...b, skyTop: c(a.skyTop, b.skyTop), skyBottom: c(a.skyBottom, b.skyBottom), fog: c(a.fog, b.fog), ground: c(a.ground, b.ground), lane: c(a.lane, b.lane), accent: c(a.accent, b.accent), sun: c(a.sun, b.sun), hemiSky: c(a.hemiSky, b.hemiSky), hemiGround: c(a.hemiGround, b.hemiGround), sunI: a.sunI + (b.sunI - a.sunI) * k };
  }
  private applyBiome(k: number) {
    const a = this.biomeFrom, b = this.biomeTo;
    (this.skyMat.uniforms.top.value as THREE.Color).copy(this.blendC(a.skyTop, b.skyTop, k));
    (this.skyMat.uniforms.bottom.value as THREE.Color).copy(this.blendC(a.skyBottom, b.skyBottom, k));
    (this.scene.fog as THREE.Fog).color.copy(this.blendC(a.fog, b.fog, k));
    this.groundMat.color.copy(this.blendC(a.ground, b.ground, k));
    this.laneMat.color.copy(this.blendC(a.lane, b.lane, k));
    this.edgeMat.color.copy(this.blendC(a.accent, b.accent, k));
    this.capMat.color.copy(this.blendC(World.capFor(a), World.capFor(b), k));
    this.sun.color.copy(this.blendC(a.sun, b.sun, k));
    this.sun.intensity = a.sunI + (b.sunI - a.sunI) * k;
    this.hemi.color.copy(this.blendC(a.hemiSky, b.hemiSky, k));
    this.hemi.groundColor.copy(this.blendC(a.hemiGround, b.hemiGround, k));
  }

  /** V18: каждый биом строит свою группу пропсов один раз и дальше только переключается видимостью —
   *  неактивные биомы стоят 0 draw calls, повторные смены не создают новых буферов на GPU. */
  biomeGroups: (THREE.Group | undefined)[] = [];
  private biomeFloat: THREE.Group[] = [];
  private biomePulse: THREE.MeshStandardMaterial[][] = [];
  private buildProps(b: BiomeDef) {
    const idx = this.biomeIndex;
    if (!this.biomeGroups[idx]) {
      const root = this.props;
      const g = new THREE.Group(); g.name = 'biome-' + b.prop; g.userData.prop = b.prop;
      this.props = g; this.floatGroup = new THREE.Group(); g.add(this.floatGroup); this.pulseMats = [];
      try { this.buildPropsInto(b); } finally { this.props = root; }
      this.biomeGroups[idx] = g; this.biomeFloat[idx] = this.floatGroup; this.biomePulse[idx] = this.pulseMats;
      root.add(g);
    }
    this.biomeGroups.forEach((g, i) => { if (g) g.visible = i === idx; });
    this.floatGroup = this.biomeFloat[idx]; this.pulseMats = this.biomePulse[idx];
  }
  private buildPropsInto(b: BiomeDef) {
    let seed = 1234 + this.biomeIndex * 77;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spots: [number, number, number][] = [];
    for (let i = 0; i < 44; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side * (LANE_HALF + 2.4 + Math.pow(rnd(), 0.8) * 10);
      const z = 7 - rnd() * 54;
      spots.push([x, z, 0.75 + rnd() * 0.8]);
    }
    const dummy = new THREE.Object3D();
    const addInst = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, place: (d: THREE.Object3D, s: [number, number, number], i: number) => void, shadow = true, parent: THREE.Object3D = this.props) => {
      const im = new THREE.InstancedMesh(geo, m, n);
      for (let i = 0; i < n; i++) { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); place(dummy, spots[i % spots.length], i); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
      im.castShadow = shadow; im.receiveShadow = true;
      parent.add(im); return im;
    };
    const glowMat = (c: number, ei: number, rough = 0.3) => { const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: ei, roughness: rough, metalness: 0.1, flatShading: true }); m.userData.base = ei; this.pulseMats.push(m); return m; };
    const NS = spots.length;
    const farGeo = G.cone(5); let farMat: THREE.Material = mat(b.accent, { r: 0.8 });
    let farPlace = (d: THREE.Object3D, i: number) => { d.position.set((i - 6.5) * 9 + (rnd() - 0.5) * 4, 4, -62 - rnd() * 10); d.scale.set(7 + rnd() * 5, 9 + rnd() * 10, 6); d.rotation.set(0, rnd(), 0); };
    switch (b.prop) {
      case 'tree': {
        addInst(G.cyl(6), mat(0x7a4a2a, { r: 0.9 }), NS, (d, [x, z, s]) => { d.position.set(x, 0.5 * s, z); d.scale.set(0.15 * s, 1 * s, 0.15 * s); });
        addInst(G.cone(7), mat(0x2a8a3e, { r: 0.8 }), NS, (d, [x, z, s]) => { d.position.set(x, 1.5 * s, z); d.scale.set(0.85 * s, 1.6 * s, 0.85 * s); });
        addInst(G.cone(7), mat(0x4cbf5a, { r: 0.75 }), NS, (d, [x, z, s]) => { d.position.set(x, 2.25 * s, z); d.scale.set(0.58 * s, 1.15 * s, 0.58 * s); }, false);
        addInst(G.sph(1), mat(0x3fa84a, { r: 0.85 }), NS, (d, [x, z, s], i) => { d.position.set(x + (i % 2 ? -1.3 : 1.3), 0.25, z + 1.1); d.scale.set(0.6 * s, 0.45 * s, 0.6 * s); }, false);
        addInst(G.dod(), mat(0x9aa0a8, { r: 0.9 }), 18, (d, [x, z, s], i) => { d.position.set(x - 1.6, 0.15, z - 0.9); d.scale.set(0.35 * s, 0.25 * s, 0.3 * s); d.rotation.set(i, i * 2, 0); }, false);
        // V18: россыпи полевых цветов у опушек
        const fl = addInst(G.ico(), mat(0xffffff, { r: 0.6 }), 60, (d, _s, i) => { const [x, z, s] = spots[i % NS]; const k = Math.floor(i / NS); d.position.set(x + (k ? 0.9 : -0.8) * s, 0.12, z + (k ? -0.7 : 0.6)); d.scale.setScalar(0.11 + (i % 3) * 0.03); }, false);
        const fc = [0xff7aa8, 0xffe14a, 0xffffff, 0xb07aff], c3 = new THREE.Color();
        for (let i = 0; i < 60; i++) fl.setColorAt(i, c3.set(fc[i % fc.length]));
        farMat = mat(0x5a8a6a, { r: 0.9 });
        break;
      }
      case 'cactus': {
        const sand = mat(0xd9a35a, { r: 0.85 });
        // обелиски из песчаника с золотым навершием
        addInst(G.taper(), sand, 12, (d, [x, z, s], i) => { const sp = spots[(i * 3) % NS]; d.position.set(sp[0], 1.6 * sp[2], sp[1]); d.scale.set(0.42 * sp[2], 3.2 * sp[2], 0.42 * sp[2]); d.rotation.y = Math.PI / 4; void x; void z; void s; });
        addInst(G.oct(), glowMat(0xffc23a, 0.9, 0.25), 12, (d, _s, i) => { const sp = spots[(i * 3) % NS]; d.position.set(sp[0], 3.35 * sp[2], sp[1]); d.scale.set(0.24 * sp[2], 0.36 * sp[2], 0.24 * sp[2]); }, false);
        // кактусы-сагуаро: ствол + руки
        const cg = mat(0x3f9a4a, { r: 0.7 });
        const cact = (i: number) => spots[(i * 3 + 1) % NS];
        addInst(G.cyl(8), cg, 28, (d, _s, i) => { const [x, z, s] = cact(i); d.position.set(x, 0.9 * s, z); d.scale.set(0.2 * s, 1.8 * s, 0.2 * s); });
        addInst(G.sph(1), cg, 28 * 3, (d, _s, i) => { const k = i % 3, [x, z, s] = cact(Math.floor(i / 3)); if (k === 0) { d.position.set(x, 1.8 * s, z); d.scale.set(0.2 * s, 0.2 * s, 0.2 * s); } else { const sx = k === 1 ? 1 : -1; d.position.set(x + sx * 0.36 * s, (k === 1 ? 1.15 : 0.95) * s, z); d.scale.set(0.12 * s, 0.42 * s, 0.12 * s); } }, false);
        addInst(G.cyl(6), cg, 56, (d, _s, i) => { const k = i % 2, [x, z, s] = cact(Math.floor(i / 2)); const sx = k ? 1 : -1; d.position.set(x + sx * 0.2 * s, (k ? 0.85 : 0.65) * s, z); d.rotation.z = Math.PI / 2; d.scale.set(0.09 * s, 0.36 * s, 0.09 * s); }, false);
        // валуны и дюны
        addInst(G.dod(), mat(0xc0703a, { r: 0.9 }), NS, (d, [x, z, s], i) => { d.position.set(x + 1.4, 0.25, z + 0.9); d.scale.set(0.6 * s, 0.4 * s, 0.5 * s); d.rotation.set(i * 0.7, i, 0); }, false);
        addInst(G.sph(2), mat(0xf0c27a, { r: 0.95 }), 16, (d, _s, i) => { const side = i % 2 ? 1 : -1; d.position.set(side * (LANE_HALF + 9 + (i % 3) * 4), -0.6, 4 - i * 3.6); d.scale.set(5, 1.6, 3.4); }, false);
        farMat = mat(0xc9824a, { r: 0.9 });
        farPlace = (d, i) => { d.position.set((i - 6.5) * 10 + (rnd() - 0.5) * 4, 3, -64 - rnd() * 8); d.scale.set(6 + rnd() * 4, 6 + rnd() * 5, 6); d.rotation.set(0, rnd(), 0); };
        return this.addFar(G.cyl(7), farMat, farPlace, dummy);
      }
      case 'lava': {
        // обсидиановые шпили
        addInst(G.cone(5), mat(0x17121c, { r: 0.18, m: 0.5 }), 30, (d, [x, z, s], i) => { d.position.set(x, 1.4 * s, z); d.scale.set(0.45 * s, (2.8 + (i % 3)) * s, 0.45 * s); d.rotation.set((i % 3 - 1) * 0.12, i, (i % 2 - 0.5) * 0.15); });
        addInst(G.ico(), mat(0x2e2426, { r: 0.92 }), NS, (d, [x, z, s], i) => { d.position.set(x + 1.2, 0.35 * s, z - 0.7); d.scale.set(0.8 * s, 0.6 * s, 0.8 * s); d.rotation.set(i, i * 2, 0); }, false);
        addInst(G.cyl(10), glowMat(0xff5a14, 2.4), 16, (d, [x, z, s]) => { d.position.set(x - 1.2, 0.03, z + 1.0); d.scale.set(1.0 * s, 0.05, 0.8 * s); }, false);
        // светящиеся лавовые трещины вдоль дороги
        const fiss = glowMat(0xff6a1a, 2.8);
        addInst(G.box(), fiss, 56, (d, _s, i) => { const side = i % 2 ? 1 : -1; const k = Math.floor(i / 2); d.position.set(side * (LANE_HALF + 1.9 + Math.sin(k * 1.7) * 0.25), 0.02, 4 - k * 1.95); d.rotation.y = Math.sin(k * 2.3) * 0.5; d.scale.set(0.14 + (k % 3) * 0.05, 0.04, 1.9); }, false);
        farMat = mat(0x221a1e, { r: 0.85 });
        this.addFar(farGeo, farMat, farPlace, dummy);
        // жерла вулканов светятся
        const fm = glowMat(0xff4a10, 2.2);
        const caps = new THREE.InstancedMesh(G.cyl(8), fm, 5);
        for (let i = 0; i < 5; i++) { dummy.position.set((i - 2) * 22 + 4, 13 + (i % 2) * 3, -66); dummy.rotation.set(0, 0, 0); dummy.scale.set(1.8, 0.6, 1.8); dummy.updateMatrix(); caps.setMatrixAt(i, dummy.matrix); }
        this.props.add(caps);
        return;
      }
      case 'ice': {
        const ice = glowMat(0xaee8ff, 0.45, 0.08); ice.metalness = 0.2;
        const ice2 = glowMat(0x5ac0ff, 0.7, 0.1);
        addInst(G.oct(), ice, NS, (d, [x, z, s], i) => { d.position.set(x, 1.1 * s, z); d.scale.set(0.38 * s, 1.6 * s, 0.38 * s); d.rotation.set(0, i, (i % 3 - 1) * 0.15); });
        addInst(G.oct(), ice2, NS * 2, (d, _s, i) => { const [x, z, s] = spots[Math.floor(i / 2)]; const sx = i % 2 ? 1 : -1; d.position.set(x + sx * 0.42 * s, 0.6 * s, z + 0.2 * sx); d.scale.set(0.22 * s, 0.9 * s, 0.22 * s); d.rotation.set(0.1 * sx, i, sx * 0.5); }, false);
        addInst(G.dod(), mat(0xe6f2ff, { r: 0.6 }), NS, (d, [x, z, s], i) => { d.position.set(x + 1.3, 0.3, z - 0.9); d.scale.set(0.6 * s, 0.45 * s, 0.55 * s); d.rotation.set(i, i * 1.3, 0); }, false);
        addInst(G.sph(2), mat(0xffffff, { r: 0.7 }), 18, (d, _s, i) => { const side = i % 2 ? 1 : -1; d.position.set(side * (LANE_HALF + 8 + (i % 3) * 4), -0.5, 4 - i * 3.2); d.scale.set(4.5, 1.4, 3); }, false);
        // V18: заснеженные ели — тёмная хвоя под снежными шапками
        const pine = (i: number): [number, number, number] => { const [x, z, s] = spots[(i * 2 + 1) % NS]; return [x + Math.sign(x) * 2.0, z - 1.3, s * 1.1]; };
        addInst(G.cyl(6), mat(0x5a3a2a, { r: 0.9 }), 22, (d, _s, i) => { const [x, z, s] = pine(i); d.position.set(x, 0.45 * s, z); d.scale.set(0.14 * s, 0.9 * s, 0.14 * s); }, false);
        addInst(G.cone(7), mat(0x1f5a4e, { r: 0.8 }), 22, (d, _s, i) => { const [x, z, s] = pine(i); d.position.set(x, 1.45 * s, z); d.scale.set(0.82 * s, 1.6 * s, 0.82 * s); });
        addInst(G.cone(7), mat(0xf8fcff, { r: 0.55 }), 22, (d, _s, i) => { const [x, z, s] = pine(i); d.position.set(x, 2.15 * s, z); d.scale.set(0.6 * s, 1.15 * s, 0.6 * s); }, false);
        farMat = mat(0xeaf4ff, { r: 0.5 });
        break;
      }
      case 'crystal': {
        // парящие аметистовые монолиты
        const am = glowMat(0xb04aff, 1.5, 0.15);
        addInst(G.oct(), am, 22, (d, _s, i) => { const [x, z, s] = spots[i * 2 % NS]; d.position.set(x, 1.8 * s + 0.8, z); d.scale.set(0.42 * s, 1.7 * s, 0.42 * s); d.rotation.y = i; }, false, this.floatGroup);
        addInst(G.oct(), glowMat(0xffc24a, 1.6, 0.2), 22, (d, _s, i) => { const [x, z, s] = spots[i * 2 % NS]; d.position.set(x + 0.9 * s, 2.6 * s + 0.8, z); d.scale.set(0.12 * s, 0.22 * s, 0.12 * s); d.rotation.y = i; }, false, this.floatGroup);
        // рунные круги под монолитами
        const ringGeo = new THREE.TorusGeometry(1, 0.06, 4, 28);
        addInst(ringGeo, glowMat(0xd08aff, 1.8), 22, (d, _s, i) => { const [x, z, s] = spots[i * 2 % NS]; d.position.set(x, 0.04, z); d.rotation.x = Math.PI / 2; d.scale.setScalar(1.1 * s); }, false);
        addInst(G.ico(), mat(0x241a40, { r: 0.6, e: 0x3a1a7a, ei: 0.4 }), NS, (d, [x, z, s], i) => { d.position.set(x - 1.0, 0.3, z + 0.6); d.scale.set(0.7 * s, 0.5 * s, 0.7 * s); d.rotation.set(i, i, 0); });
        farMat = glowMat(0x6a3aff, 0.6, 0.3);
        farPlace = (d, i) => { d.position.set((i - 6.5) * 9 + (rnd() - 0.5) * 4, 10 + rnd() * 8, -62 - rnd() * 10); d.scale.set(2 + rnd() * 2, 6 + rnd() * 5, 2 + rnd() * 2); d.rotation.set(rnd(), rnd(), rnd() * 0.4); };
        return this.addFar(G.oct(), farMat, farPlace, dummy);
      }
    }
    this.addFar(farGeo, farMat, farPlace, dummy);
  }
  private addFar(geo: THREE.BufferGeometry, m: THREE.Material, place: (d: THREE.Object3D, i: number) => void, dummy: THREE.Object3D) {
    const far = new THREE.InstancedMesh(geo, m, 14);
    for (let i = 0; i < 14; i++) { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); place(dummy, i); dummy.updateMatrix(); far.setMatrixAt(i, dummy.matrix); }
    this.props.add(far);
  }

  /** Внешний вид бастиона: 0 частокол, 1 каменная крепость, 2 кристальная цитадель, 3 орбитальный бастион. */
  setBastionStage(stage: number, golden: boolean) {
    const key = stage * 10 + (golden ? 1 : 0);
    if (key === this.bastionStage) return;
    this.bastionStage = key;
    for (const ch of [...this.bastion.children]) if (ch !== this.trimGroup && ch !== this.metaGroup) this.bastion.remove(ch);
    if (!this.metaGroup.parent) this.bastion.add(this.metaGroup);
    for (const ch of [...this.trimGroup.children]) this.trimGroup.remove(ch);
    const brick = brickTexture();
    const styles = [
      { wall: 0x9a6a3a, deck: 0x7a5232, tower: 0x8a5a30, roof: 0xb8402a, r: 0.9, m: 0.0, e: 0 },
      { wall: 0xb8b4ac, deck: 0x8a8680, tower: 0xa8a49c, roof: 0x3a5aa8, r: 0.85, m: 0.05, e: 0 },
      { wall: 0xa8e0ff, deck: 0x6a8ab8, tower: 0xc8f0ff, roof: 0xb06aff, r: 0.2, m: 0.3, e: 0x2a6aff },
      { wall: 0xe8ecf4, deck: 0x2a3040, tower: 0xf4f6fa, roof: 0x3affff, r: 0.3, m: 0.75, e: 0x00d8ff },
    ][Math.min(stage, 3)];
    const wallM = new THREE.MeshStandardMaterial({ color: styles.wall, roughness: styles.r, metalness: styles.m, map: stage === 1 ? brick : null, emissive: styles.e, emissiveIntensity: styles.e ? 0.18 : 0, flatShading: true });
    if (stage === 1 && wallM.map) wallM.map.repeat.set(6, 1);
    const deckM = mat(styles.deck, { r: 0.8, m: styles.m });
    const towerM = new THREE.MeshStandardMaterial({ color: styles.tower, roughness: styles.r, metalness: styles.m, emissive: styles.e, emissiveIntensity: styles.e ? 0.25 : 0, flatShading: true });
    const roofM = mat(styles.roof, { r: 0.5, m: 0.2, e: stage >= 2 ? styles.roof : 0, ei: stage >= 2 ? 0.8 : 0 });
    // платформа
    const deck = M(G.box(), deckM, 0, 0.4, WALL_Z + 3.75, 9.8, 0.8, 7.5); this.bastion.add(deck);
    // V11: брусчатая дорожка под сеткой — между площадками видна каменная мостовая + бортик
    { const pathC = [0xb89a6a, 0xc4c0b6, 0x9ac4ec, 0x4a5470][Math.min(stage, 3)];
      const pathM = new THREE.MeshStandardMaterial({ color: pathC, roughness: 0.82, metalness: stage >= 3 ? 0.4 : 0.03, map: cobbleTexture(), flatShading: true });
      if (pathM.map) { pathM.map = pathM.map.clone(); pathM.map.repeat.set(3, 3); pathM.map.wrapS = pathM.map.wrapT = THREE.RepeatWrapping; pathM.map.needsUpdate = true; }
      const gz = WALL_Z + 1.7 + STEP, gw = 3 * STEP + PAD + 0.55, gd = 2 * STEP + PAD + 0.55;
      const pw = M(G.box(), pathM, 0, 0.83, gz, gw, 0.06, gd); pw.castShadow = false; this.bastion.add(pw);
      const kerb = mat(stage >= 2 ? 0xdfe8f5 : 0x7a7468, { r: 0.7, m: stage >= 2 ? 0.5 : 0.05 });
      for (const [x, z, w, d] of [[0, gz - gd / 2, gw + 0.14, 0.1], [0, gz + gd / 2, gw + 0.14, 0.1], [-gw / 2, gz, 0.1, gd], [gw / 2, gz, 0.1, gd]] as const) { const k = M(G.box(), kerb, x, 0.88, z, w, 0.12, d); k.castShadow = false; this.bastion.add(k); } }
    // стена
    if (stage === 0) {
      for (let x = -5.2; x <= 5.21; x += 0.42) {
        if (Math.abs(x) < 0.9) continue;
        const h = 1.7 + (Math.round(x * 10) % 3) * 0.08;
        this.bastion.add(M(G.cyl(6), wallM, x, h / 2, WALL_Z + 0.1, 0.2, h, 0.2));
        this.bastion.add(M(G.cone(6), wallM, x, h + 0.15, WALL_Z + 0.1, 0.2, 0.3, 0.2));
      }
    } else {
      for (const sx of [-1, 1]) {
        this.bastion.add(M(G.box(), wallM, sx * 3.1, 1.0, WALL_Z + 0.1, 4.2, 2.0, 0.6));
        for (let i = 0; i < 5; i++) this.bastion.add(M(G.box(), wallM, sx * (1.3 + i * 0.9), 2.15, WALL_Z + 0.1, 0.45, 0.35, 0.62));
      }
    }
    // ворота
    this.gate = new THREE.Group();
    this.gate.add(M(G.box(), stage === 3 ? mat(0x00e0ff, { e: 0x00c8ff, ei: 1.5, t: 0.6 }) : mat(stage >= 2 ? 0x8ad0ff : 0x5a3a20, { r: 0.7, m: stage >= 2 ? 0.4 : 0 }), 0, 0.9, WALL_Z + 0.05, 1.8, 1.8, 0.25));
    this.gate.add(M(G.box(), towerM, 0, 2.0, WALL_Z + 0.1, 2.4, 0.4, 0.7));
    this.bastion.add(this.gate);
    // башни
    for (const sx of [-1, 1]) {
      const h = [2.6, 3.0, 3.6, 4.2][Math.min(stage, 3)];
      if (stage === 3) {
        this.bastion.add(M(G.cyl(8), towerM, sx * 5.2, h / 2, WALL_Z + 0.2, 0.55, h, 0.55));
        this.bastion.add(M(G.sph(1), roofM, sx * 5.2, h + 0.4, WALL_Z + 0.2, 0.55, 0.55, 0.55));
        const ring = M(G.torus(), roofM, sx * 5.2, h + 0.4, WALL_Z + 0.2, 0.9, 0.9, 0.5); ring.rotation.x = Math.PI / 2.4; this.bastion.add(ring);
        ring.userData.spin = true;
      } else {
        this.bastion.add(M(stage === 2 ? G.taper() : G.cyl(8), towerM, sx * 5.2, h / 2, WALL_Z + 0.2, 0.7, h, 0.7));
        this.bastion.add(M(stage === 2 ? G.oct() : G.cone(8), roofM, sx * 5.2, h + 0.55, WALL_Z + 0.2, 0.85, stage === 2 ? 0.9 : 1.1, 0.85));
      }
      // флаги
      this.bastion.add(M(G.cyl(4), mat(0x333333), sx * 5.2, h + 1.4, WALL_Z + 0.2, 0.03, 1.0, 0.03));
      const flag = M(G.box(), mat(golden ? 0xffd34a : 0xff4a4a, { r: 0.6 }), sx * 5.2 + 0.4, h + 1.7, WALL_Z + 0.2, 0.8, 0.4, 0.03);
      flag.userData.flag = true; this.bastion.add(flag);
      const flag2 = M(G.cone(3), mat(0x3a8aff, { r: 0.6 }), sx * 5.2 + 0.3, h + 1.2, WALL_Z + 0.2, 0.22, 0.6, 0.03); flag2.rotation.z = -Math.PI / 2; flag2.userData.flag = true; this.bastion.add(flag2);
      // V11: каменный цоколь, пояски, карниз, окно с огнём и золотой шпиль
      { const tr = stage === 3 ? 0.55 : 0.7, tz = WALL_Z + 0.2;
        const skirt = M(G.cyl(8), towerM, sx * 5.2, 0.25, tz, tr + 0.2, 0.5, tr + 0.2); this.bastion.add(skirt);
        for (const yy of [h * 0.42, h - 0.12]) this.bastion.add(M(G.cyl(8), wallM, sx * 5.2, yy, tz, tr + 0.07, 0.1, tr + 0.07));
        if (stage !== 3) { this.bastion.add(M(G.cyl(8), roofM, sx * 5.2, h + 0.04, tz, 0.98, 0.1, 0.98)); this.bastion.add(M(G.sph(1), mat(0xffd34a, { r: 0.25, m: 0.9 }), sx * 5.2, h + 1.13, tz, 0.1, 0.1, 0.1)); }
        this.bastion.add(M(G.box(), this.flameMat, sx * 5.2, h * 0.62, tz + tr - 0.03, 0.2, 0.38, 0.06));
        this.bastion.add(M(G.box(), mat(0x2a2a30, { r: 0.6, m: 0.5 }), sx * 5.2, h * 0.62, tz + tr - 0.05, 0.3, 0.5, 0.05)); }
    }
    // Главная пушка цитадели на воротах — растёт вместе со стадией бастиона
    this.cannon = new THREE.Group(); this.cannonHead = new THREE.Group();
    const cBase = stage >= 2 ? mat(0xe8ecf4, { r: 0.25, m: 0.8 }) : mat(0x4a4f5a, { r: 0.4, m: 0.7 });
    const cGlow = mat([0xffa040, 0xffd34a, 0x7ad8ff, 0x3affff][Math.min(stage, 3)], { e: [0xff7a1a, 0xffb02a, 0x3a9aff, 0x00e0ff][Math.min(stage, 3)], ei: 2 });
    this.cannon.add(M(G.cyl(10), cBase, 0, 0.18, 0, 0.62, 0.36, 0.62));
    const ringC = M(G.torus(), cGlow, 0, 0.36, 0, 0.6, 0.6, 0.5); ringC.rotation.x = Math.PI / 2; this.cannon.add(ringC);
    this.cannonHead.position.y = 0.55;
    this.cannonHead.add(M(G.sph(1), cBase, 0, 0, 0.05, 0.45, 0.38, 0.5));
    const barrels = Math.min(3, 1 + stage);
    for (let i = 0; i < barrels; i++) {
      const x = (i - (barrels - 1) / 2) * 0.26;
      const br = M(G.cyl(10), mat(0x2a2e38, { r: 0.35, m: 0.9 }), x, 0.05, -0.55, 0.11, 0.9, 0.11); br.rotation.x = Math.PI / 2; this.cannonHead.add(br);
      const tip = M(G.cyl(10), cGlow, x, 0.05, -1.0, 0.13, 0.08, 0.13); tip.rotation.x = Math.PI / 2; this.cannonHead.add(tip);
    }
    this.cannonHead.add(M(G.box(), cGlow, 0, 0.32, 0.05, 0.3, 0.06, 0.3));
    this.cannonMuzzle.position.set(0, 0.05, -1.1); this.cannonHead.add(this.cannonMuzzle);
    this.cannon.add(this.cannonHead);
    this.cannon.position.set(0, 2.2, WALL_Z + 0.15);
    this.bastion.add(this.cannon);
    // вращающиеся кристаллы на башнях
    for (const sx of [-1, 1]) { const cr = M(G.oct(), cGlow, sx * 5.2, [2.6, 3.0, 3.6, 4.2][Math.min(stage, 3)] + 2.45, WALL_Z + 0.2, 0.16, 0.28, 0.16); cr.userData.hover = true; this.bastion.add(cr); }
    // задние башни
    for (const sx of [-1, 1]) this.bastion.add(M(G.cyl(8), towerM, sx * 5.0, 1.2, WALL_Z + 7.4, 0.5, 2.4, 0.5));
    // ---------- V11: декор крепости (всё запекается в общие меши) ----------
    { const wood = mat(0x8a5428, { r: 0.82 }), iron = mat(0x30343e, { r: 0.4, m: 0.85 });
      const leaf = mat(0x3f9a3a, { r: 0.85 }), leaf2 = mat(0x72cc4a, { r: 0.8 }), rock = mat(0x8a8f96, { r: 0.9 });
      const flA = mat(0xff6a9a, { r: 0.6 }), flB = mat(0xffe04a, { r: 0.6 });
      const DY = 0.8;
      const D = (m: THREE.Mesh, cast = false) => { m.castShadow = cast; this.bastion.add(m); return m; };
      const barrel = (x: number, z: number, s = 1, y = DY) => { D(M(G.cyl(10), wood, x, y + 0.27 * s, z, 0.27 * s, 0.54 * s, 0.27 * s)); for (const k of [-0.17, 0.17]) D(M(G.cyl(10), iron, x, y + 0.27 * s + k * s, z, 0.285 * s, 0.05 * s, 0.285 * s)); D(M(G.cyl(10), iron, x, y + 0.545 * s, z, 0.25 * s, 0.025 * s, 0.25 * s)); };
      const crate = (x: number, z: number, s = 1, ry = 0, y = DY) => { const c = M(G.box(), wood, x, y + 0.28 * s, z, 0.56 * s, 0.56 * s, 0.56 * s); c.rotation.y = ry; D(c); for (const k of [-0.25, 0.25]) { const b = M(G.box(), iron, x, y + 0.28 * s + k * s, z, 0.6 * s, 0.07 * s, 0.6 * s); b.rotation.y = ry; D(b); } const dg = M(G.box(), iron, x, y + 0.28 * s, z, 0.04 * s, 0.62 * s, 0.62 * s); dg.rotation.y = ry; D(dg); };
      const balls = (x: number, z: number) => { D(M(G.box(), wood, x, DY + 0.05, z, 0.62, 0.1, 0.62)); const r = 0.13; for (const [dx, dz] of [[-0.14, -0.1], [0.14, -0.1], [0, 0.14]] as const) D(M(G.sph(1), iron, x + dx, DY + 0.1 + r, z + dz, r, r, r)); D(M(G.sph(1), iron, x, DY + 0.1 + r * 2.5, z, r, r, r)); };
      const bush = (x: number, z: number, s = 1, y = 0) => { for (const [dx, dy, dz, k] of [[0, 0.22, 0, 0.3], [-0.26, 0.17, 0.08, 0.22], [0.25, 0.18, -0.06, 0.24], [0.02, 0.4, 0.04, 0.2]] as const) D(M(G.sph(1), dy > 0.3 ? leaf2 : leaf, x + dx * s, y + dy * s, z + dz * s, k * s, k * s * 0.9, k * s)); for (let i = 0; i < 5; i++) { const a = i * 1.9 + x; D(M(G.sph(0), i % 2 ? flA : flB, x + Math.cos(a) * 0.3 * s, y + (0.28 + (i % 3) * 0.08) * s, z + Math.sin(a) * 0.26 * s, 0.06 * s, 0.06 * s, 0.06 * s)); } };
      const rocks = (x: number, z: number, s = 1, y = 0) => { const r1 = M(G.dod(), rock, x, y + 0.2 * s, z, 0.38 * s, 0.26 * s, 0.34 * s); r1.rotation.y = x; D(r1); const r2 = M(G.dod(), rock, x + 0.38 * s, y + 0.12 * s, z + 0.12 * s, 0.2 * s, 0.15 * s, 0.2 * s); D(r2); D(M(G.sph(1), leaf2, x - 0.03 * s, y + 0.4 * s, z, 0.26 * s, 0.09 * s, 0.22 * s)); };
      const brazier = (x: number, y: number, z: number) => { D(M(G.cyl(6), iron, x, y + 0.34, z, 0.05, 0.68, 0.05)); D(M(G.cyl(8), iron, x, y + 0.7, z, 0.19, 0.12, 0.19)); D(M(G.torus(), iron, x, y + 0.77, z, 0.2, 0.2, 0.5)).rotation.x = Math.PI / 2; D(M(G.cone(6), this.flameMat, x, y + 0.98, z, 0.15, 0.44, 0.15)); D(M(G.sph(1), this.flameMat, x, y + 0.82, z, 0.12, 0.1, 0.12)); };
      // зубцы-бастионы + арочные контрфорсы на фасаде
      if (stage >= 1) for (const sx of [-1, 1]) {
        for (const bx of [2.0, 3.7]) { const bt = M(G.taper(), wallM, sx * bx, 0.95, WALL_Z - 0.38, 0.5, 1.9, 0.5); bt.rotation.y = Math.PI / 4; D(bt, true); D(M(G.box(), wallM, sx * bx, 2.0, WALL_Z - 0.32, 0.34, 0.12, 0.34)); }
        D(M(G.torus(Math.PI), wallM, sx * 2.85, 1.15, WALL_Z - 0.17, 0.78, 0.78, 1.4)); D(M(G.box(), mat(0x20242c, { r: 0.9 }), sx * 2.85, 0.75, WALL_Z - 0.15, 1.2, 1.0, 0.04));
        D(M(G.torus(Math.PI), wallM, sx * 4.45, 1.15, WALL_Z - 0.17, 0.62, 0.62, 1.4));
      }
      // жаровни на парапете и на задней террасе
      for (const sx of [-1, 1]) { brazier(sx * 1.75, 2.0, WALL_Z + 0.1); brazier(sx * 4.45, 2.0, WALL_Z + 0.1); brazier(sx * 4.55, DY, WALL_Z + 8.15); }
      // склад: бочки, ящики, ядра
      barrel(-4.5, 3.2); barrel(-4.35, 3.72, 0.85); crate(-4.5, 4.7, 0.8, 0.3); balls(-4.5, 5.75); barrel(-4.5, 6.8); barrel(-4.38, 7.3, 0.8);
      crate(4.5, 3.3, 0.85, -0.2); balls(4.5, 4.35); barrel(4.5, 5.45); barrel(4.38, 6.0, 0.8); crate(4.5, 7.05, 0.7, 0.1); crate(4.5, 7.05, 0.5, 0.7, DY + 0.4);
      // задняя терраса: ступени, кусты с цветами
      D(M(G.box(), rock, 0, 0.55, WALL_Z + 7.75, 2.6, 0.3, 0.5), true); D(M(G.box(), rock, 0, 0.25, WALL_Z + 8.2, 2.2, 0.3, 0.5), true);
      for (const sx of [-1, 1]) { bush(sx * 3.4, WALL_Z + 7.5, 0.9, DY - 0.02); bush(sx * 2.0, WALL_Z + 7.75, 0.7, DY - 0.2); rocks(sx * 4.2, WALL_Z + 8.6, 1.1, 0.0); }
      // внешний ландшафт у стен
      for (const sx of [-1, 1]) { rocks(sx * 4.75, WALL_Z - 1.9, 1.1); bush(sx * 5.1, WALL_Z - 2.7, 1.2); bush(sx * 4.4, WALL_Z - 3.6, 0.8); rocks(sx * 5.4, WALL_Z - 4.2, 0.9); }
    }
    // золотая отделка — бонус за рекламу/ауру
    if (golden) {
      const goldM = mat(0xffd34a, { r: 0.2, m: 1, e: 0x8a5a00, ei: 0.6 });
      this.trimGroup.add(M(G.box(), goldM, 0, 0.82, WALL_Z + 3.75, 9.9, 0.08, 7.6));
      for (const sx of [-1, 1]) this.trimGroup.add(M(G.box(), goldM, sx * 3.1, 2.03, WALL_Z + 0.1, 4.25, 0.08, 0.66));
    }
    mergeStatic(this.bastion); // V4: статичные меши бастиона → по одному на материал (меньше draw calls)
    this.applyMeta();
    { // V11: тени бросают только крупнейшие элементы бастиона (экономия draw calls)
      this.bastion.updateMatrixWorld(true); const bx = new THREE.Box3(), sz = new THREE.Vector3(); const cs: { m: THREE.Mesh; v: number }[] = [];
      this.bastion.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.castShadow) { bx.setFromObject(m).getSize(sz); cs.push({ m, v: sz.x * sz.y * sz.z }); } });
      cs.sort((a, b) => b.v - a.v); cs.forEach((c, i) => { if (i >= 4) c.m.castShadow = false; });
    }
  }

  /** Мета-визуал: второй ствол пушки, герб командира, аура скина, космос, орбитальные пилоны. */
  setMeta(m: { twin: boolean; rank: number; aura: number | null; cosmic: boolean; pylons: boolean }) {
    if (JSON.stringify(m) === JSON.stringify(this.meta) && this.metaGroup.children.length) return;
    this.meta = m; this.applyMeta();
  }
  applyMeta() {
    const m = this.meta;
    for (const ch of [...this.metaGroup.children]) this.metaGroup.remove(ch);
    // второй ствол
    const old = this.cannonHead.getObjectByName('twin'); if (old) this.cannonHead.remove(old);
    if (m.twin) {
      const tw = new THREE.Group(); tw.name = 'twin';
      const cy = mat(0x7af0ff, { e: 0x2ad8ff, ei: 2.4 });
      const dk = mat(0x1e222c, { r: 0.3, m: 0.95 });
      const br = M(G.cyl(12), dk, 0.42, 0.22, -0.5, 0.1, 1.0, 0.1); br.rotation.x = Math.PI / 2; tw.add(br);
      for (let i = 0; i < 4; i++) { const r = M(G.cyl(12), cy, 0.42, 0.22, -0.2 - i * 0.18, 0.13, 0.05, 0.13); r.rotation.x = Math.PI / 2; tw.add(r); }
      const brake = M(G.box(), dk, 0.42, 0.22, -1.05, 0.26, 0.2, 0.16); tw.add(brake);
      for (const sx of [-1, 1]) tw.add(M(G.box(), cy, 0.42 + sx * 0.135, 0.22, -1.05, 0.01, 0.12, 0.05));
      tw.add(M(G.box(), dk, 0.24, 0.12, -0.1, 0.24, 0.16, 0.4));
      this.cannonMuzzle2.position.set(0.42, 0.22, -1.15); tw.add(this.cannonMuzzle2);
      this.cannonHead.add(tw);
    }
    // герб командира на воротах
    const rk = m.rank;
    const gemC = rk >= 20 ? 0x7af0ff : rk >= 10 ? 0xffd34a : rk >= 5 ? 0xdfe6f0 : 0xd08a4a;
    const crest = new THREE.Group(); crest.position.set(0, 1.25, WALL_Z - 0.12);
    crest.add(M(G.box(), mat(0x2a3150, { r: 0.4, m: 0.6 }), 0, 0, 0, 0.62, 0.7, 0.08));
    crest.add(M(G.box(), mat(gemC, { r: 0.25, m: 0.9 }), 0, 0, -0.02, 0.7, 0.08, 0.1));
    crest.add(M(G.box(), mat(gemC, { r: 0.25, m: 0.9 }), 0, -0.37, -0.02, 0.4, 0.06, 0.1));
    crest.add(M(G.oct(), mat(gemC, { e: gemC, ei: 1.4, r: 0.2 }), 0, 0.12, -0.08, 0.16, 0.22, 0.08));
    const stars = Math.min(5, 1 + Math.floor(rk / 5));
    for (let i = 0; i < stars; i++) { const a = (i - (stars - 1) / 2) * 0.32; crest.add(M(G.oct(), mat(0xfff07a, { e: 0xffc23a, ei: 1.6 }), Math.sin(a) * 0.55, 0.48 + Math.cos(a) * 0.12 - 0.12, -0.05, 0.07, 0.09, 0.05)); }
    crest.userData.crest = true;
    this.metaGroup.add(crest);
    // аура скина
    if (m.aura !== null || m.cosmic) {
      const col = m.cosmic ? 0xb06aff : m.aura!;
      const ringM = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const r1 = new THREE.Mesh(new THREE.RingGeometry(5.4, 5.8, 64), ringM); r1.rotation.x = -Math.PI / 2; r1.position.set(0, 0.86, WALL_Z + 3.3); r1.userData.auraSpin = 1; this.metaGroup.add(r1);
      const curtain = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 1.6, 48, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
      curtain.position.set(0, 1.6, WALL_Z + 3.3); curtain.userData.auraPulse = 1; this.metaGroup.add(curtain);
      if (m.cosmic) {
        const gold = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.06, 6, 96), new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }));
        gold.position.set(0, 4.2, WALL_Z + 3.3); gold.rotation.x = Math.PI / 2 + 0.2; gold.userData.auraSpin = -1; this.metaGroup.add(gold);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const s = M(G.oct(), mat(0xffe27a, { e: 0xb06aff, ei: 1.8 }), Math.cos(a) * 6.4, 4.2, WALL_Z + 3.3 + Math.sin(a) * 6.4, 0.14, 0.22, 0.14); s.userData.cosmo = a; this.metaGroup.add(s); }
      }
    }
    // орбитальные пилоны
    for (const p of this.pylons) this.scene.remove(p);
    this.pylons = [];
    if (m.pylons) for (const sx of [-1, 1]) {
      const g = new THREE.Group(); g.userData.side = sx;
      const crystal = mat(0xbff4ff, { r: 0.08, m: 0.2, e: 0x3ab8ff, ei: 1.2, t: 0.95 });
      g.add(M(G.oct(), crystal, 0, 0, 0, 0.32, 0.9, 0.32));
      g.add(M(G.oct(), mat(0xffffff, { e: 0x7af0ff, ei: 2.5 }), 0, 0, 0, 0.12, 0.34, 0.12));
      const ring = M(G.torus(), mat(0xffd34a, { r: 0.2, m: 1, e: 0x8a5a00, ei: 0.8 }), 0, 0, 0, 0.55, 0.55, 0.4); ring.rotation.x = Math.PI / 2; g.add(ring);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; g.add(M(G.box(), mat(0x2a3150, { m: 0.8, r: 0.3 }), Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55, 0.12, 0.3, 0.12)); }
      const tip = new THREE.Object3D(); tip.position.set(0, -0.2, -0.3); tip.name = 'tip'; g.add(tip);
      this.scene.add(g); this.pylons.push(g);
    }
  }
  pylonTip(i: number, out: THREE.Vector3): THREE.Vector3 { return this.pylons[i].getObjectByName('tip')!.getWorldPosition(out); }

  /** Фаска-гнездо вокруг клетки: металлическая рамка с заклёпками (одна геометрия на все клетки). */
  socket(): THREE.BufferGeometry {
    if (this.socketGeo) return this.socketGeo;
    const s = PAD, th = 0.09, hgt = 0.2;
    const parts: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d] of [[0, -s / 2, s + th, th], [0, s / 2, s + th, th], [-s / 2, 0, th, s], [s / 2, 0, th, s]] as const) {
      const g = new THREE.BoxGeometry(w, hgt, d); g.translate(x, 0.02, z); parts.push(g);
    }
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const g = new THREE.CylinderGeometry(0.09, 0.11, hgt + 0.08, 6); g.translate(x * s / 2, 0.04, z * s / 2); parts.push(g.toNonIndexed()); }
    this.socketGeo = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p));
    return this.socketGeo;
  }

  /** Видимая эволюция мира: сторожевые башни, рунные столпы, парящие обелиски и орбитальные кольца. */
  setEvolution(e: { towers: number; pillars: number; obelisks: number; rings: number; color: number }) {
    const key = JSON.stringify(e);
    if (key === this.evoKey) return;
    this.evoKey = key;
    for (const ch of [...this.evo.children]) this.evo.remove(ch);
    const stone = mat(0xb8b0a0, { r: 0.8 }), roof = mat(0x3a5aa8, { r: 0.5 }), glow = mat(e.color, { e: e.color, ei: 2.2 });
    const towerSpots = [[-1, -6], [1, -6], [-1, -15], [1, -15]];
    for (let i = 0; i < Math.min(e.towers, 4); i++) {
      const [sx, z] = towerSpots[i]; const x = sx * (LANE_HALF + 3.4);
      this.evo.add(M(G.cyl(8), stone, x, 1.4, z, 0.55, 2.8, 0.55));
      this.evo.add(M(G.box(), stone, x, 2.9, z, 1.4, 0.3, 1.4));
      this.evo.add(M(G.cone(8), roof, x, 3.6, z, 0.9, 1.1, 0.9));
      const f = M(G.box(), mat(0xffd34a), x + 0.3, 4.5, z, 0.5, 0.3, 0.03); f.userData.flag = true; this.evo.add(f);
      this.evo.add(M(G.cyl(4), mat(0x333333), x, 4.3, z, 0.03, 0.9, 0.03));
    }
    const pillarZ = [-2.5, -9.5, -16.5, -23];
    for (let i = 0; i < Math.min(e.pillars, 4); i++) for (const sx of [-1, 1]) {
      const x = sx * (LANE_HALF + 2.1), z = pillarZ[i];
      this.evo.add(M(G.box(), mat(0x3a3e4a, { r: 0.5, m: 0.4 }), x, 1.1, z, 0.42, 2.2, 0.42));
      this.evo.add(M(G.box(), glow, x, 1.3, z - 0.22, 0.12, 1.4, 0.04));
      const orb = M(G.oct(), glow, x, 2.6, z, 0.22, 0.3, 0.22); orb.userData.hover = true; this.evo.add(orb);
    }
    const obSpots = [[-7.5, -7], [7.5, -7], [-8.5, -19], [8.5, -19]];
    for (let i = 0; i < Math.min(e.obelisks, 4); i++) {
      const [x, z] = obSpots[i];
      const g = new THREE.Group(); g.position.set(x, 3.2, z); g.userData.float = i;
      g.add(M(G.oct(), mat(0xbfe8ff, { r: 0.1, m: 0.2, e: e.color, ei: 0.8, t: 0.92 }), 0, 0, 0, 0.6, 1.5, 0.6));
      const r = M(G.torus(), glow, 0, 0, 0, 1.0, 1.0, 0.5); r.rotation.x = Math.PI / 2; g.add(r);
      this.evo.add(g);
    }
    for (let i = 0; i < Math.min(e.rings, 3); i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(9 + i * 2.5, 0.07, 6, 96), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffd34a : e.color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }));
      r.position.set(0, 7 + i * 1.5, -10); r.rotation.x = Math.PI / 2 + 0.25 * (i - 1); r.userData.orbit = i + 1;
      this.evo.add(r);
    }
  }

  gfx: 'lite' | 'auto' | 'ultra' = 'auto';
  /** V10: пресеты графики. */
  applyGfx(mode: 'lite' | 'auto' | 'ultra') {
    this.gfx = mode; const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(mode === 'lite' ? 1 : mode === 'ultra' ? Math.min(dpr, 3) : Math.min(dpr, 2));
    this.sun.castShadow = mode !== 'lite';
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    const portrait = aspect < 0.8;
    this.camera.aspect = aspect;
    this.camera.fov = portrait ? 50 : 42;
    this.camera.updateProjectionMatrix();
    // Автокадрирование: бастион по ширине, сетка над нижней панелью, точка появления монстров — под верхним HUD.
    const topPx = portrait ? Math.min(225, h * 0.25) : Math.min(190, h * 0.2);
    const botPx = portrait ? Math.min(178, h * 0.21) : Math.min(160, h * 0.18);
    const yTop = 1 - (2 * topPx) / h, yBot = 1 - (2 * (h - botPx)) / h;
    const xSide = (Math.min(w * 0.48, h * (portrait ? 0.4 : 0.3)) * 2) / w;
    const pBot = new THREE.Vector3(0, 0.9, WALL_Z + 1.7 + 2 * STEP + STEP * 0.62);
    const pTop = new THREE.Vector3(0, 0, SPAWN_Z);
    const pSide = new THREE.Vector3(5.4, 0.9, WALL_Z + 1.7 + 2 * STEP);
    const v = new THREE.Vector3(); const look = new THREE.Vector3(); const dir = new THREE.Vector3();
    const cam = this.camera;
    const evalAt = (p: number, d: number, lz: number) => {
      dir.set(0, Math.sin(p), Math.cos(p));
      look.set(0, 0, lz);
      cam.position.copy(look).addScaledVector(dir, d); cam.lookAt(look); cam.updateMatrixWorld(true);
      const yb = v.copy(pBot).project(cam).y, yt = v.copy(pTop).project(cam).y, xs = v.copy(pSide).project(cam).x;
      return (yb - yBot) ** 2 * 4 + (xs - xSide) ** 2 * 3 + (yt - yTop) ** 2 * (portrait ? 0.6 : 2.5);
    };
    const R = Math.PI / 180;
    let best = { e: Infinity, p: 50 * R, d: 20, lz: -5 };
    for (let pd = 36; pd <= 66; pd += 2) for (let d = 8; d <= 60; d += 1) for (let lz = -20; lz <= 8; lz += 0.5) {
      const e = evalAt(pd * R, d, lz); if (e < best.e) best = { e, p: pd * R, d, lz };
    }
    const c = { ...best };
    for (let p = c.p - 2 * R; p <= c.p + 2 * R; p += 0.5 * R) for (let d = c.d - 1; d <= c.d + 1; d += 0.2) for (let lz = c.lz - 0.5; lz <= c.lz + 0.5; lz += 0.1) {
      const e = evalAt(p, d, lz); if (e < best.e) best = { e, p, d, lz };
    }
    dir.set(0, Math.sin(best.p), Math.cos(best.p));
    this.camLook.set(0, 0, best.lz);
    this.camBase.copy(this.camLook).addScaledVector(dir, best.d);
    cam.position.copy(this.camBase); cam.lookAt(this.camLook);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = best.d * 1.2; fog.far = best.d * 1.2 + 75;
  }

  update(dt: number, t: number) {
    if (this.biomeK < 1) { this.biomeK = Math.min(1, this.biomeK + dt / 0.8); this.applyBiome(this.biomeK); }
    this.gridGroup.position.x += (this.gridOffsetX - this.gridGroup.position.x) * Math.min(1, dt * 6);
    for (const tile of this.tiles) {
      if (tile.userData.pop !== undefined) {
        tile.userData.pop += dt * 2.2;
        const k = Math.min(1, tile.userData.pop);
        const s = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.35 - (1 - k) * 0.6 : 1;
        tile.scale.setScalar(Math.max(0.01, s));
        if (k >= 1) { tile.scale.setScalar(1); delete tile.userData.pop; }
      }
    }
    this.lockMarker.children[0].scale.setScalar(0.92 + Math.sin(t * 3) * 0.05);
    this.lockMarker.rotation.y = 0;
    for (const hl of this.tileHighlights) if (hl.visible) hl.scale.setScalar(1 + Math.sin(t * 6) * 0.035);
    this.bastion.traverse(o => {
      if (o.userData.flag) o.rotation.y = Math.sin(t * 3 + o.position.x) * 0.3;
      if (o.userData.spin) o.rotation.z = t;
    });
    if (this.crate.visible) { this.crate.rotation.y = t * 1.5; this.crate.position.y = 3.2 + Math.sin(t * 3) * 0.2; }
    // факелы мерцают, руны пульсируют
    this.flameMat.emissiveIntensity = 2.2 + Math.sin(t * 17) * 0.4 + Math.sin(t * 7.3) * 0.3;
    this.glowMat.opacity = 0.6 + Math.sin(t * 11) * 0.12;
    this.runeMat.opacity = 0.45 + Math.sin(t * 2.2) * 0.25;
    this.bastion.traverse(o => { if (o.userData.hover) { o.rotation.y = t * 2; o.position.y += Math.sin(t * 3) * 0.004; } });
    // главная пушка: откат
    this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 6);
    this.cannonHead.position.z = this.cannonRecoil * 0.25;
    if (this.wallShake > 0 || this.bastion.position.x !== 0) { this.wallShake = Math.max(0, this.wallShake - dt * 2.5); this.bastion.position.x = this.wallShake > 0.01 ? Math.sin(t * 95) * 0.06 * this.wallShake : 0; }
    // мета-визуал
    for (const o of this.metaGroup.children) {
      if (o.userData.auraSpin) o.rotation.z = t * 0.4 * o.userData.auraSpin;
      if (o.userData.auraPulse) ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.08 + Math.sin(t * 2.4) * 0.05;
      if (o.userData.cosmo !== undefined) { const a = o.userData.cosmo + t * 0.5; o.position.set(Math.cos(a) * 6.4, 4.2 + Math.sin(a * 2) * 0.3, WALL_Z + 3.3 + Math.sin(a) * 6.4); o.rotation.y = t * 2; }
    }
    this.pylons.forEach((p, i) => {
      const sx = p.userData.side as number; const a = t * 0.9 + i * Math.PI;
      p.position.set(sx * 6.6 + Math.cos(a) * 0.7, 3.4 + Math.sin(t * 1.7 + i) * 0.35, WALL_Z + 1.5 + Math.sin(a) * 0.7);
      p.rotation.y = t * 1.5;
      this.pylonFlash[i] = Math.max(0, this.pylonFlash[i] - dt * 4);
      p.scale.setScalar(1 + this.pylonFlash[i] * 0.25);
    });
    // эволюция мира
    for (const o of this.evo.children) {
      if (o.userData.float !== undefined) { o.position.y = 3.2 + Math.sin(t * 1.5 + o.userData.float) * 0.35; o.rotation.y = t * 0.6; }
      if (o.userData.orbit) o.rotation.z = t * 0.15 * o.userData.orbit;
      if (o.userData.hover) o.rotation.y = t * 2;
      if (o.userData.flag) o.rotation.y = Math.sin(t * 3 + o.position.z) * 0.3;
    }
    // V8: дыхание биома — парящие монолиты, пульс лавы и рун
    this.floatGroup.position.y = Math.sin(t * 1.1) * 0.35; this.floatGroup.rotation.y = Math.sin(t * 0.2) * 0.01;
    for (const pm of this.pulseMats) pm.emissiveIntensity = pm.userData.base * (0.8 + 0.25 * Math.sin(t * 2.6 + pm.id));
    if (this.groundMat.emissiveMap) this.groundMat.emissiveIntensity = (this.biomeIndex === 2 ? 1.5 : 1.1) + Math.sin(t * 1.8) * 0.35;
    // атмосферные частицы
    const pos = this.ambient.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array; const m = this.ambMode;
    for (let i = 0; i < arr.length; i += 3) {
      const ph = i * 0.37;
      if (m === 'lava') { arr[i + 1] += dt * (0.8 + (i % 7) * 0.15); arr[i] += Math.sin(t + ph) * dt * 0.3; }
      else if (m === 'ice') { arr[i + 1] -= dt * (0.7 + (i % 5) * 0.12); arr[i] += Math.sin(t * 0.8 + ph) * dt * 0.5; }
      else if (m === 'cactus') { arr[i] += dt * (1.6 + (i % 4) * 0.4); arr[i + 1] += Math.sin(t * 2 + ph) * dt * 0.2; }
      else if (m === 'crystal') { arr[i + 1] += Math.sin(t * 0.5 + ph) * dt * 0.15; }
      else { arr[i] += Math.sin(t * 0.6 + ph) * dt * 0.35; arr[i + 1] += Math.cos(t * 0.5 + ph) * dt * 0.2; }
      if (arr[i + 1] > 10) arr[i + 1] = 0.2; if (arr[i + 1] < 0) arr[i + 1] = 10;
      if (arr[i] > 15) arr[i] = -15; if (arr[i] < -15) arr[i] = 15;
    }
    pos.needsUpdate = true;
    this.ambMat.opacity = m === 'crystal' ? 0.5 + Math.sin(t * 3) * 0.3 : 0.8;
    this.punch = Math.max(0, this.punch - dt * 4);
  }
}

/** V17: мягкая светящаяся рамка клетки со скруглёнными углами (белая, тонируется цветом материала). */
function cellFrameTexture(): THREE.CanvasTexture {
  const n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const c = cv.getContext('2d')!;
  const rr = (x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  const g = c.createRadialGradient(n / 2, n / 2, n * 0.15, n / 2, n / 2, n * 0.62);
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0.22)');
  rr(10, 10, n - 20, n - 20, 18); c.fillStyle = g; c.fill();
  c.shadowColor = '#fff'; c.shadowBlur = 10; c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,0.95)';
  rr(10, 10, n - 20, n - 20, 18); c.stroke();
  c.shadowBlur = 0; c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,0.6)'; rr(17, 17, n - 34, n - 34, 13); c.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
