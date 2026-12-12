import * as THREE from 'three';

// Процедурные текстуры на canvas — ничего не грузим из сети.
function canvas(size: number) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  return { c, g: c.getContext('2d')! };
}

export function noiseTexture(size = 256, contrast = 0.18, blotches = 60, repeat = 1): THREE.CanvasTexture {
  const { c, g } = canvas(size);
  g.fillStyle = '#fff'; g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 255 * (1 - Math.random() * contrast);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < blotches; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 6 + Math.random() * size * 0.12;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.05 + Math.random() * 0.12;
    grd.addColorStop(0, Math.random() < 0.5 ? 'rgba(0,0,0,' + a + ')' : 'rgba(255,255,255,' + a + ')');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function tileTexture(): THREE.CanvasTexture {
  const size = 256; const { c, g } = canvas(size);
  const grd = g.createLinearGradient(0, 0, size, size);
  grd.addColorStop(0, '#ffffff'); grd.addColorStop(1, '#cfd8e6');
  g.fillStyle = grd; g.fillRect(0, 0, size, size);
  g.strokeStyle = 'rgba(40,60,90,0.55)'; g.lineWidth = 14; g.strokeRect(10, 10, size - 20, size - 20);
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 4; g.strokeRect(26, 26, size - 52, size - 52);
  g.fillStyle = 'rgba(40,60,90,0.25)';
  for (const [x, y] of [[40, 40], [216, 40], [40, 216], [216, 216]]) { g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function brickTexture(): THREE.CanvasTexture {
  const size = 256; const { c, g } = canvas(size);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, size, size);
  const rows = 8, h = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 32;
    for (let x = -64; x < size; x += 64) {
      const v = 200 + Math.random() * 55;
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
      g.fillRect(x + off + 3, r * h + 3, 58, h - 6);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function labelTexture(text: string, color = '#ffffff', bg = 'rgba(10,16,30,0.82)', border = '#ffd34a'): THREE.CanvasTexture {
  const { c, g } = canvas(128);
  g.fillStyle = bg; g.strokeStyle = border; g.lineWidth = 8;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = color;
  g.font = '900 ' + (text.length > 2 ? 46 : 62) + 'px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glowTexture(): THREE.CanvasTexture {
  const { c, g } = canvas(128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Брусчатка для боевой дорожки: неровные камни со швами и сколами. */
export function cobbleTexture(): THREE.CanvasTexture {
  const size = 512; const { c, g } = canvas(size);
  g.fillStyle = '#4a4440'; g.fillRect(0, 0, size, size);
  const rows = 8, h = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = (r % 2) * -32;
    while (x < size) {
      const w = 48 + Math.random() * 40;
      const v = 175 + Math.random() * 70;
      const grd = g.createLinearGradient(0, r * h, 0, r * h + h);
      grd.addColorStop(0, 'rgb(' + (v + 20) + ',' + (v + 18) + ',' + (v + 14) + ')');
      grd.addColorStop(1, 'rgb(' + (v - 30) + ',' + (v - 32) + ',' + (v - 36) + ')');
      g.fillStyle = grd;
      const rr = 10;
      const x0 = x + 3, y0 = r * h + 3, ww = w - 6, hh = h - 6;
      g.beginPath();
      g.moveTo(x0 + rr, y0); g.lineTo(x0 + ww - rr, y0); g.quadraticCurveTo(x0 + ww, y0, x0 + ww, y0 + rr);
      g.lineTo(x0 + ww, y0 + hh - rr); g.quadraticCurveTo(x0 + ww, y0 + hh, x0 + ww - rr, y0 + hh);
      g.lineTo(x0 + rr, y0 + hh); g.quadraticCurveTo(x0, y0 + hh, x0, y0 + hh - rr);
      g.lineTo(x0, y0 + rr); g.quadraticCurveTo(x0, y0, x0 + rr, y0); g.fill();
      // блик и мелкие трещинки
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(x0 + 6, y0 + 4, ww - 12, 4);
      if (Math.random() < 0.3) { g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + ww * 0.3, y0 + 6); g.lineTo(x0 + ww * 0.5, y0 + hh * 0.6); g.stroke(); }
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Мягкая круглая тень-«блоб» под монстрами. */
export function blobTexture(): THREE.CanvasTexture {
  const { c, g } = canvas(128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,0.6)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.3)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Руна для светящихся маркеров на дорожке. */
export function runeTexture(): THREE.CanvasTexture {
  const { c, g } = canvas(256);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.arc(128, 128, 92, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 12;
  g.beginPath(); g.moveTo(128, 50); g.lineTo(128, 206); g.moveTo(78, 90); g.lineTo(178, 166); g.moveTo(178, 90); g.lineTo(78, 166); g.stroke();
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.fillStyle = '#fff'; g.beginPath(); g.arc(128 + Math.cos(a) * 101, 128 + Math.sin(a) * 101, 7, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
