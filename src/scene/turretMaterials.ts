import * as THREE from 'three';

// V5: процедурная библиотека «мультяшно-реалистичных» материалов турелей.
// Маленькие канвасы 128×128 генерируются один раз при старте — бандл не растёт, FPS не страдает.
export type MatKey = 'gunmetal' | 'bronze' | 'frost' | 'magma' | 'toxic' | 'volt' | 'solar' | 'void' | 'plasma';

const S = 128;
function rnd(seed: number) { let x = seed; return () => (x = (x * 16807) % 2147483647) / 2147483647; }
function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = c.height = S;
  return [c, c.getContext('2d')!];
}
function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function noise(g: CanvasRenderingContext2D, r: () => number, n: number, a: number, light = true) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (r() * a).toFixed(3) + ')';
    g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
  }
}
function rivets(g: CanvasRenderingContext2D, step: number, rad = 2.6) {
  for (let y = step / 2; y < S; y += step) for (const x of [6, S - 6]) {
    const gr = g.createRadialGradient(x - 1, y - 1, 0.3, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(160,160,170,0.8)'); gr.addColorStop(1, 'rgba(20,20,25,0.7)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
}
/** Карта цвета + отдельная карта свечения (для жил, рун, катушек). */
function paint(key: MatKey): { map: THREE.Texture; emi?: THREE.Texture } {
  const r = rnd(1000 + key.length * 977 + key.charCodeAt(0) * 31);
  const [c, g] = canvas();
  let e: HTMLCanvasElement | undefined, ge: CanvasRenderingContext2D | undefined;
  const emiss = () => { const p = canvas(); e = p[0]; ge = p[1]; ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S); return ge; };
  switch (key) {
    case 'gunmetal': {
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#5d6878'); gr.addColorStop(1, '#3a414d'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y++) { g.fillStyle = 'rgba(255,255,255,' + (r() * 0.07).toFixed(3) + ')'; g.fillRect(0, y, S, 1); } // шлифовка
      g.strokeStyle = 'rgba(10,12,16,0.7)'; g.lineWidth = 2; g.strokeRect(3, 3, S - 6, S - 6); g.beginPath(); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.strokeRect(5, 5, S - 10, S - 10);
      rivets(g, 21); noise(g, r, 500, 0.12, false);
      for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(220,230,240,' + (0.1 + r() * 0.2).toFixed(2) + ')'; g.beginPath(); const x = r() * S, y = r() * S; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 30, y + (r() - 0.5) * 8); g.stroke(); }
      break;
    }
    case 'bronze': {
      g.fillStyle = '#b07a32'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, rr = 4 + r() * 9; const gr = g.createRadialGradient(x - rr * 0.3, y - rr * 0.3, 0, x, y, rr); gr.addColorStop(0, 'rgba(255,220,140,0.45)'); gr.addColorStop(1, 'rgba(90,50,10,0.35)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill(); } // чеканка
      for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(60,170,140,' + (r() * 0.35).toFixed(2) + ')'; g.beginPath(); g.arc(r() * S, r() * S, 1 + r() * 4, 0, Math.PI * 2); g.fill(); } // патина
      g.strokeStyle = 'rgba(70,40,10,0.8)'; g.lineWidth = 3; g.strokeRect(2, 2, S - 4, S - 4); rivets(g, 16, 3);
      break;
    }
    case 'frost': {
      const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#e8fbff'); gr.addColorStop(0.5, '#8fdcff'); gr.addColorStop(1, '#3a8fd8'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(' + (r() < 0.5 ? '255,255,255' : '40,120,220') + ',' + (0.12 + r() * 0.25).toFixed(2) + ')'; g.beginPath(); const x = r() * S, y = r() * S; g.moveTo(x, y); for (let k = 0; k < 3; k++) g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 60); g.fill(); } // грани
      g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1; for (let i = 0; i < 12; i++) { g.beginPath(); const x = r() * S, y = r() * S; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 50, y + (r() - 0.5) * 50); g.stroke(); }
      const ee = emiss(); ee.strokeStyle = '#4ab8ff'; ee.lineWidth = 1.5; for (let i = 0; i < 8; i++) { ee.beginPath(); const x = r() * S, y = r() * S; ee.moveTo(x, y); ee.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40); ee.stroke(); }
      break;
    }
    case 'magma': {
      g.fillStyle = '#231a1c'; g.fillRect(0, 0, S, S); noise(g, r, 900, 0.18);
      for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(70,52,52,' + (0.3 + r() * 0.4).toFixed(2) + ')'; g.beginPath(); const x = r() * S, y = r() * S; g.moveTo(x, y); for (let k = 0; k < 5; k++) g.lineTo(x + (r() - 0.5) * 34, y + (r() - 0.5) * 34); g.fill(); }
      const ee = emiss();
      const vein = (gg: CanvasRenderingContext2D, col: string, w: number) => { const rr = rnd(77); gg.strokeStyle = col; gg.lineWidth = w; gg.lineCap = 'round'; for (let i = 0; i < 9; i++) { let x = rr() * S, y = rr() * S; gg.beginPath(); gg.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rr() - 0.5) * 34; y += (rr() - 0.5) * 34; gg.lineTo(x, y); } gg.stroke(); } };
      vein(g, '#ff7a1a', 2.6); vein(ee, '#ff6a10', 3.2); vein(ee, '#ffe080', 1);
      break;
    }
    case 'toxic': {
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#3aff7a'); gr.addColorStop(1, '#0a6a3a'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      const ee = emiss();
      for (let i = 0; i < 40; i++) { const x = r() * S, y = r() * S, rr = 2 + r() * 8; g.strokeStyle = 'rgba(220,255,200,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.3, 0, Math.PI * 2); g.fill(); ee.fillStyle = 'rgba(80,255,120,' + (0.3 + r() * 0.5).toFixed(2) + ')'; ee.beginPath(); ee.arc(x, y, rr * 0.8, 0, Math.PI * 2); ee.fill(); }
      g.fillStyle = 'rgba(20,30,20,0.85)'; for (let x = 0; x < S; x += 32) g.fillRect(x, 0, 4, S); // каркас колбы
      break;
    }
    case 'volt': {
      g.fillStyle = '#7a3e1c'; g.fillRect(0, 0, S, S);
      for (let y = 0; y < S; y += 4) { const gr = g.createLinearGradient(0, y, 0, y + 4); gr.addColorStop(0, '#ffb070'); gr.addColorStop(0.5, '#c0703a'); gr.addColorStop(1, '#5a2a10'); g.fillStyle = gr; g.fillRect(0, y, S, 4); } // медная обмотка
      g.fillStyle = 'rgba(30,40,60,0.9)'; g.fillRect(0, 56, S, 16);
      const ee = emiss(); ee.fillStyle = '#3ad8ff'; ee.fillRect(0, 61, S, 6);
      ee.strokeStyle = '#bff4ff'; ee.lineWidth = 1.5; for (let i = 0; i < 4; i++) { let x = 0, y = 20 + i * 28; ee.beginPath(); ee.moveTo(x, y); while (x < S) { x += 8 + r() * 10; y += (r() - 0.5) * 14; ee.lineTo(x, y); } ee.stroke(); }
      g.fillStyle = '#3ad8ff'; g.fillRect(0, 61, S, 6);
      break;
    }
    case 'solar': {
      const gr = g.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S * 0.7); gr.addColorStop(0, '#fff6c8'); gr.addColorStop(0.5, '#f2c44a'); gr.addColorStop(1, '#b07818'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.beginPath(); g.moveTo(S / 2, S / 2); g.lineTo(S / 2 + Math.cos(a) * S, S / 2 + Math.sin(a) * S); g.stroke(); }
      g.strokeStyle = 'rgba(120,70,10,0.7)'; g.lineWidth = 2; g.strokeRect(4, 4, S - 8, S - 8); g.strokeRect(18, 18, S - 36, S - 36);
      const ee = emiss(); ee.strokeStyle = '#ffd34a'; ee.lineWidth = 2; ee.strokeRect(18, 18, S - 36, S - 36); ee.fillStyle = '#fff0a0'; ee.beginPath(); ee.arc(S / 2, S / 2, 9, 0, Math.PI * 2); ee.fill();
      break;
    }
    case 'void': {
      const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#2a0f4a'); gr.addColorStop(1, '#0a0418'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 18; i++) { const x = r() * S, y = r() * S, rr = 8 + r() * 22; const n = g.createRadialGradient(x, y, 0, x, y, rr); n.addColorStop(0, 'rgba(170,90,255,0.35)'); n.addColorStop(1, 'rgba(60,10,120,0)'); g.fillStyle = n; g.fillRect(x - rr, y - rr, rr * 2, rr * 2); } // туманность
      const ee = emiss(); for (let i = 0; i < 60; i++) { const x = r() * S, y = r() * S, s = r() < 0.1 ? 2 : 1; ee.fillStyle = r() < 0.5 ? '#e0c8ff' : '#ff8af0'; ee.fillRect(x, y, s, s); g.fillStyle = '#ffffff'; g.fillRect(x, y, s, s); }
      ee.strokeStyle = '#a05aff'; ee.lineWidth = 1.5; ee.beginPath(); ee.arc(S / 2, S / 2, 40, 0, Math.PI * 2); ee.stroke();
      break;
    }
    case 'plasma': {
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, '#ff9aff'); gr.addColorStop(1, '#6a1aa8'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.fillStyle = 'rgba(20,10,40,0.85)'; for (let y = 0; y < S; y += 16) g.fillRect(0, y, S, 5);
      const ee = emiss(); for (let y = 5; y < S; y += 16) { ee.fillStyle = '#ff6bff'; ee.fillRect(0, y + 2, S, 7); ee.fillStyle = '#ffffff'; ee.fillRect(0, y + 5, S, 1); }
      break;
    }
  }
  return { map: tex(c), emi: e ? tex(e) : undefined };
}


// ---------- V9: карты рельефа (bump) и шероховатости (roughness) для узнаваемых материалов ----------
// Ч/б канвасы 128×128: светлее = выше (bump) / матовее (roughness). Блики от карты окружения ложатся по этим картам.
function gray(g: CanvasRenderingContext2D, v: number, a = 1) { const k = Math.max(0, Math.min(255, Math.round(v))); g.fillStyle = 'rgba(' + k + ',' + k + ',' + k + ',' + a + ')'; }
function surface(key: MatKey, base: number): { bump: THREE.Texture; rough: THREE.Texture } {
  const r = rnd(5000 + key.length * 131 + key.charCodeAt(1) * 17);
  const [bc, b] = canvas(), [rc, q] = canvas();
  const R = base * 255;
  gray(b, 128); b.fillRect(0, 0, S, S); gray(q, R); q.fillRect(0, 0, S, S);
  const seams = (step: number) => { gray(b, 40); gray(q, Math.min(255, R + 110)); for (let v = 0; v <= S; v += step) { b.fillRect(0, v - 1, S, 2); b.fillRect(v - 1, 0, 2, S); q.fillRect(0, v - 1, S, 2); q.fillRect(v - 1, 0, 2, S); } };
  const dots = (step: number, rad: number) => { for (let y = step / 2; y < S; y += step) for (const x of [6, S - 6, S / 2 - 6]) { const gr = b.createRadialGradient(x - 0.6, y - 0.6, 0, x, y, rad); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(128,128,128,0)'); b.fillStyle = gr; b.beginPath(); b.arc(x, y, rad, 0, Math.PI * 2); b.fill(); gray(q, R * 0.5); q.beginPath(); q.arc(x, y, rad * 0.8, 0, Math.PI * 2); q.fill(); } };
  switch (key) {
    case 'gunmetal': // шлифованная сталь: продольная риска, швы панелей, заклёпки
      for (let y = 0; y < S; y++) { const v = (r() - 0.5) * 40; gray(b, 128 + v * 0.6); b.fillRect(0, y, S, 1); gray(q, R + v); q.fillRect(0, y, S, 1); }
      seams(64); dots(21, 3.2); break;
    case 'bronze': // чеканка: ямки молотка + шершавая патина
      for (let i = 0; i < 110; i++) { const x = r() * S, y = r() * S, rr = 4 + r() * 8; const gr = b.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(60,60,60,0.9)'); gr.addColorStop(0.8, 'rgba(170,170,170,0.5)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); b.fillStyle = gr; b.beginPath(); b.arc(x, y, rr, 0, Math.PI * 2); b.fill(); }
      for (let i = 0; i < 40; i++) { gray(q, 215, 0.8); q.beginPath(); q.arc(r() * S, r() * S, 1 + r() * 4, 0, Math.PI * 2); q.fill(); }
      gray(b, 50); b.fillRect(0, 0, S, 3); b.fillRect(0, S - 3, S, 3); dots(16, 3.4); break;
    case 'frost': // гранёный лёд: рёбра граней и трещины
      for (let i = 0; i < 34; i++) { gray(b, 80 + r() * 150, 0.8); b.beginPath(); const x = r() * S, y = r() * S; b.moveTo(x, y); for (let k = 0; k < 3; k++) b.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 60); b.fill(); }
      b.strokeStyle = '#fff'; b.lineWidth = 1.2; q.strokeStyle = 'rgb(140,140,140)'; q.lineWidth = 1.5;
      for (let i = 0; i < 14; i++) { const x = r() * S, y = r() * S, x2 = x + (r() - 0.5) * 50, y2 = y + (r() - 0.5) * 50; b.beginPath(); b.moveTo(x, y); b.lineTo(x2, y2); b.stroke(); q.beginPath(); q.moveTo(x, y); q.lineTo(x2, y2); q.stroke(); }
      break;
    case 'magma': { // обсидиан с провалами-жилами (жилы ниже и глаже)
      for (let i = 0; i < 900; i++) { gray(b, 100 + r() * 120, 0.5); b.fillRect(r() * S, r() * S, 2, 2); gray(q, R + (r() - 0.5) * 60, 0.6); q.fillRect(r() * S, r() * S, 2, 2); }
      const rr = rnd(77); b.strokeStyle = 'rgb(20,20,20)'; q.strokeStyle = 'rgb(90,90,90)'; b.lineWidth = 3.4; q.lineWidth = 3.4; b.lineCap = q.lineCap = 'round';
      for (let i = 0; i < 9; i++) { let x = rr() * S, y = rr() * S; b.beginPath(); q.beginPath(); b.moveTo(x, y); q.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rr() - 0.5) * 34; y += (rr() - 0.5) * 34; b.lineTo(x, y); q.lineTo(x, y); } b.stroke(); q.stroke(); }
      break;
    }
    case 'toxic': // пузыри в стекле + каркас колбы
      for (let i = 0; i < 46; i++) { const x = r() * S, y = r() * S, rr = 2 + r() * 8; b.strokeStyle = '#fff'; b.lineWidth = 1.4; b.beginPath(); b.arc(x, y, rr, 0, Math.PI * 2); b.stroke(); gray(q, 8, 0.9); q.beginPath(); q.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.35, 0, Math.PI * 2); q.fill(); }
      gray(b, 220); gray(q, 160); for (let x = 0; x < S; x += 32) { b.fillRect(x, 0, 4, S); q.fillRect(x, 0, 4, S); } break;
    case 'volt': // медная обмотка: валики проводов
      for (let y = 0; y < S; y += 4) { const gr = b.createLinearGradient(0, y, 0, y + 4); gr.addColorStop(0, '#606060'); gr.addColorStop(0.5, '#f0f0f0'); gr.addColorStop(1, '#505050'); b.fillStyle = gr; b.fillRect(0, y, S, 4); }
      gray(b, 70); b.fillRect(0, 56, S, 16); gray(q, 170); q.fillRect(0, 56, S, 16); break;
    case 'solar': // золотые радиальные канавки и гравировка
      b.strokeStyle = 'rgb(70,70,70)'; b.lineWidth = 1.2; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; b.beginPath(); b.moveTo(S / 2, S / 2); b.lineTo(S / 2 + Math.cos(a) * S, S / 2 + Math.sin(a) * S); b.stroke(); }
      gray(b, 210); b.fillRect(18, 18, S - 36, 3); b.fillRect(18, S - 21, S - 36, 3); b.fillRect(18, 18, 3, S - 36); b.fillRect(S - 21, 18, 3, S - 36);
      for (let i = 0; i < 300; i++) { gray(q, R + (r() - 0.5) * 50, 0.5); q.fillRect(r() * S, r() * S, 2, 2); } break;
    case 'void': // гладкий аметист с выпуклыми звёздами
      for (let i = 0; i < 14; i++) { const x = r() * S, y = r() * S, rr = 10 + r() * 20; const gr = b.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(180,180,180,0.6)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); b.fillStyle = gr; b.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
      for (let i = 0; i < 50; i++) { const x = r() * S, y = r() * S; gray(b, 255); b.fillRect(x, y, 2, 2); gray(q, 10); q.fillRect(x, y, 2, 2); } break;
    case 'plasma': // рёбра кристаллических колец
      for (let y = 0; y < S; y += 16) { gray(b, 230); b.fillRect(0, y + 5, S, 9); gray(b, 40); b.fillRect(0, y, S, 2); gray(q, Math.min(255, R + 100)); q.fillRect(0, y, S, 5); } break;
  }
  const t1 = tex(bc, false), t2 = tex(rc, false);
  return { bump: t1, rough: t2 };
}

const PBR: Record<MatKey, { r: number; m: number; e: number; ei: number; bump: number; env?: number }> = {
  gunmetal: { r: 0.3, m: 0.92, e: 0x000000, ei: 0, bump: 1.6, env: 1.8 },
  bronze: { r: 0.26, m: 0.95, e: 0x000000, ei: 0, bump: 2.2, env: 1.9 },
  frost: { r: 0.06, m: 0.1, e: 0x7ad8ff, ei: 1.0, bump: 1.4, env: 2.2 },
  magma: { r: 0.55, m: 0.2, e: 0xffffff, ei: 2.2, bump: 2.6, env: 1.1 },
  toxic: { r: 0.06, m: 0.05, e: 0xffffff, ei: 1.4, bump: 1.2, env: 2.2 },
  volt: { r: 0.24, m: 0.95, e: 0xffffff, ei: 1.8, bump: 2.0, env: 1.8 },
  solar: { r: 0.14, m: 1.0, e: 0xffffff, ei: 1.0, bump: 1.4, env: 2.0 },
  void: { r: 0.18, m: 0.55, e: 0xffffff, ei: 1.6, bump: 1.0, env: 1.8 },
  plasma: { r: 0.16, m: 0.6, e: 0xffffff, ei: 1.6, bump: 1.4, env: 1.9 },
};

const cache = new Map<MatKey, THREE.MeshStandardMaterial>();
/** Материал с процедурной текстурой (кэшируется). */
export function turretMat(key: MatKey): THREE.MeshStandardMaterial {
  let m = cache.get(key);
  if (!m) {
    const p = paint(key), c = PBR[key];
    const sf = surface(key, c.r);
    m = new THREE.MeshStandardMaterial({ map: p.map, roughness: 1, roughnessMap: sf.rough, metalness: c.m, bumpMap: sf.bump, bumpScale: c.bump, envMapIntensity: c.env ?? 1.5, flatShading: true });
    if (p.emi) { m.emissive.set(c.e || 0xffffff); m.emissiveMap = p.emi; m.emissiveIntensity = c.ei; }
    else if (c.e) { m.emissive.set(c.e); m.emissiveIntensity = c.ei * 0.3; }
    cache.set(key, m);
  }
  return m;
}

/** Общая «деталь» для запечённых турелей: панели, заклёпки, потёртости (почти белая — умножается на цвет вершин). */
let detail: { metal: THREE.Texture; paint: THREE.Texture } | null = null;
export function detailTextures() {
  if (detail) return detail;
  const r = rnd(4242);
  const [a, ga] = canvas();
  ga.fillStyle = '#e6e9ee'; ga.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) { ga.fillStyle = 'rgba(255,255,255,' + (r() * 0.25).toFixed(2) + ')'; ga.fillRect(0, y, S, 1); }
  ga.strokeStyle = 'rgba(40,46,56,0.55)'; ga.lineWidth = 2; ga.strokeRect(1, 1, S - 2, S - 2); ga.beginPath(); ga.moveTo(0, 64); ga.lineTo(S, 64); ga.stroke();
  rivets(ga, 32, 2.4); noise(ga, r, 400, 0.16, false);
  const [b, gb] = canvas();
  gb.fillStyle = '#f2f2f2'; gb.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) { gb.fillStyle = 'rgba(' + (r() < 0.5 ? '255,255,255' : '90,80,70') + ',' + (r() * 0.16).toFixed(2) + ')'; gb.beginPath(); gb.arc(r() * S, r() * S, 2 + r() * 10, 0, Math.PI * 2); gb.fill(); }
  gb.strokeStyle = 'rgba(60,50,40,0.35)'; gb.lineWidth = 1.5; gb.strokeRect(2, 2, S - 4, S - 4);
  for (let i = 0; i < 10; i++) { gb.strokeStyle = 'rgba(255,255,255,0.4)'; gb.beginPath(); const x = r() * S, y = r() * S; gb.moveTo(x, y); gb.lineTo(x + r() * 16, y + r() * 4); gb.stroke(); } // сколы краски
  detail = { metal: tex(a), paint: tex(b) };
  return detail;
}

export const MAT_LABEL: Record<MatKey, string> = {
  gunmetal: 'Воронёная сталь', bronze: 'Чеканная бронза', frost: 'Вечный лёд', magma: 'Магмовый обсидиан', toxic: 'Токсичное стекло',
  volt: 'Медь и ток', solar: 'Солнечное золото', void: 'Астральный аметист', plasma: 'Плазменный кристалл',
};
