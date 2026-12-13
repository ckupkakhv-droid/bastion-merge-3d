// V19: одна компактная проверка — точёные боссы и враги без единого куба. 390×844.
const { chromium } = require('/home/box/.local/lib/node_modules/playwright');
const fs = require('fs');
const ROOT = '/workspace/bastion-merge-3d/', SH = ROOT + 'shots/';
(async () => {
  const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(1);
  const res = {}; const checks = []; const ck = (name, ok, info) => checks.push({ name, ok: !!ok, info });
  // ---------- аудит исходников: ни одного BoxGeometry в геометрии монстров/боссов ----------
  const crowd = fs.readFileSync(ROOT + 'src/scene/crowdEnemies.ts', 'utf8'), models = fs.readFileSync(ROOT + 'src/scene/models.ts', 'utf8');
  const mon = models.slice(models.indexOf('export function makeMonster('), models.indexOf('// ---------- Ящик снабжения'));
  res.audit = { crowdBox: (crowd.match(/BoxGeometry|\bBOX\b/g) || []).length, monsterBox: (mon.match(/BoxGeometry|G\.box\(/g) || []).length, sculpted: (mon.match(/G\.(lathe|pill|tcyl)\(|limb\(/g) || []).length };
  ck('source audit: 0 BoxGeometry on enemies/bosses', res.audit.crowdBox === 0 && res.audit.monsterBox === 0 && res.audit.sculpted >= 30, res.audit);
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs = [], shaderWarn = []; let maxCalls = 0;
  const p = await ctx.newPage();
  p.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(t.slice(0, 400)); if (/WebGLProgram|shader|GL_INVALID|ERROR: 0:/i.test(t) && m.type() !== 'log') shaderWarn.push(t.slice(0, 400)); });
  p.on('pageerror', e => errs.push('PAGEERR ' + String(e).slice(0, 400)));
  await p.goto('file://' + ROOT + 'bastion-merge-3d.html');
  await p.waitForFunction(() => window.__BASTION__ && document.querySelector('#boot.hide'), null, { timeout: 60000 });
  await p.waitForTimeout(500);
  const poll = async () => { const c = await p.evaluate(() => window.__BASTION__.info().calls); maxCalls = Math.max(maxCalls, c); return c; };
  const clean = () => p.evaluate(() => { const B = window.__BASTION__; document.getElementById('draft')?.remove(); B.game.draftOpen = false; B.game.paused = false; B.ui.modalOpen = false; B.ui.modalQueue.length = 0; const m = document.getElementById('modal'); m.classList.remove('on'); m.innerHTML = ''; document.querySelectorAll('.banner,#banner,.toast').forEach(e => e.classList.remove('on')); });
  await clean();
  await p.evaluate(() => {
    const B = window.__BASTION__, g = B.game, S = B.state; B.ui.perkDraft = () => {}; g.waveCleared = () => {};
    S.ftue = 9; S.gold = 25000; S.upgrades.grid = 6; g.refreshStats(); g.world.setSlots(g.st.slots);
    window.__mute = setInterval(() => { S.bastionHp = g.st.maxHp; g.defeated = false; g.paused = false; B.ui.modalOpen = false; g.queue = []; }, 80);
    window.__frames = n => new Promise(res => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    window.__clear = () => { for (const m of g.monsters) g.dropVis(m); g.monsters = []; g.boss = null; g.queue = []; };
    window.__goWave = async w => { window.__clear(); S.wave = w; for (let i = 0; i < 400; i++) { await window.__frames(1); if (g.world.biomeK >= 1 && g.world.biomeIndex === B.bal.biomeIndexForWave(w)) break; } await window.__frames(4); };
    window.__put = (k, x, z) => { g.spawnMonster(k, true, 1); const m = g.monsters[g.monsters.length - 1]; m.popIn = 1; m.speed *= 0.001; m.pos.set(x, 0, z); m.hp = m.maxHp = 1e12; if (k === 'boss') g.boss = m; return m; };
    window.__boxes = root => { let n = 0; root.traverse(o => { if (o.geometry && o.geometry.type === 'BoxGeometry') n++; }); return n; };
    const sl = g.openSlots(); for (const i of sl) if (g.units[i]) g.removeUnit(i);
    const tiers = [1, 2, 3, 4, 5, 6, 7, 9, 11, 12, 8, 10];
    for (let k = 0; k < sl.length; k++) g.placeUnit(sl[k], tiers[k % tiers.length], false, false, '');
  });
  // ---------- все 5 боссов: спавн, анимация, фаза 2, крит-разлом, удар по воротам ----------
  res.bosses = [];
  for (const w of [3, 15, 25, 35, 45]) {
    await p.evaluate(w => window.__goWave(w), w);
    res.bosses.push(await p.evaluate(async () => {
      const g = window.__BASTION__.game; const bs = window.__put('boss', 0, -7.5); const v = bs.vis;
      let tris = 0, meshes = 0; v.root.traverse(o => { if (o.isMesh && o.visible) { meshes++; const gg = o.geometry; tris += (gg.index ? gg.index.count : gg.attributes.position.count) / 3; } });
      const y0 = []; await window.__frames(6);
      bs.phase = 2; if (v.weak) v.weak.visible = true; let slam = 'ok'; try { g.slam(bs); } catch (e) { slam = String(e).slice(0, 120); }
      let finite = true; for (let i = 0; i < 24; i++) { await window.__frames(1); const e = v.body.matrixWorld.elements; if (!e.every(Number.isFinite)) finite = false; y0.push(+v.body.scale.y.toFixed(3)); }
      return { biome: g.world.biomeIndex, name: bs.name, boxes: window.__boxes(v.root), meshes, tris: Math.round(tris), eyes: (v.eyeMats || []).length, weak: !!v.weak, finite, slam, animated: new Set(y0).size > 3, alive: g.monsters.includes(bs) };
    }));
    await poll();
  }
  const BS = res.bosses;
  ck('all 5 bosses spawn in their biome (0..4) with eyes + weak point', BS.every((s, i) => s.biome === i && s.alive && s.eyes > 0 && s.weak), BS.map(s => s.name));
  ck('bosses: 0 BoxGeometry meshes at runtime', BS.every(s => s.boxes === 0), BS.map(s => s.boxes));
  ck('bosses animate cleanly incl. phase 2 + gate slam', BS.every(s => s.finite && s.animated && s.slam === 'ok'), BS.map(s => s.slam + ':' + s.animated));
  ck('boss mesh budget (<= 14 meshes, <= 12000 tris each)', BS.every(s => s.meshes <= 14 && s.tris <= 12000), BS.map(s => s.meshes + '/' + s.tris));
  // ---------- все обычные архетипы ----------
  const KINDS = ['slime', 'brute', 'flyer', 'shield', 'golem', 'berserk', 'shaman', 'titan', 'goblin', 'matryoshka', 'shellshed', 'brood', 'mite', 'bomber', 'blinker', 'caster', 'raider'];
  await p.evaluate(w => window.__goWave(w), 12);
  res.crowd = await p.evaluate(async KINDS => {
    const g = window.__BASTION__.game; const out = { ok: [], bad: [] };
    KINDS.forEach((k, i) => { try { window.__put(k, -3 + (i % 6) * 1.2, -12 + Math.floor(i / 6) * 2.4); out.ok.push(k); } catch (e) { out.bad.push(k + ':' + String(e).slice(0, 80)); } });
    const t0 = g.monsters.map(m => m.vis.body.position.y + m.vis.body.rotation.z);
    await window.__frames(30);
    const moved = g.monsters.filter((m, i) => Math.abs(m.vis.body.position.y + m.vis.body.rotation.z - t0[i]) > 1e-4).length;
    let boxes = 0; for (const m of g.monsters) boxes += window.__boxes(m.vis.root);
    const sc = g.world.scene; let instBox = 0, inst = 0; sc.traverse(o => { if (o.isInstancedMesh && o.count > 0) { inst++; if (o.geometry.type === 'BoxGeometry' && /crowd|aegis/i.test(o.name || '')) instBox++; } });
    return { ...out, n: g.monsters.length, moved, boxes, inst, instBox };
  }, KINDS);
  await poll();
  ck('all 17 regular archetypes spawn', res.crowd.bad.length === 0 && res.crowd.ok.length === KINDS.length, res.crowd.bad);
  ck('regular enemies animate (walk/flap/hop)', res.crowd.moved >= 12, res.crowd.moved + '/' + res.crowd.n);
  ck('regular enemies: 0 BoxGeometry at runtime', res.crowd.boxes === 0 && res.crowd.instBox === 0, res.crowd);
  // ---------- скриншот 1: дюны, Песчаный колосс + точёный эскорт под огнём ----------
  await clean();
  await p.evaluate(w => window.__goWave(w), 15);
  res.dunes = await p.evaluate(async () => {
    const g = window.__BASTION__.game; const bs = window.__put('boss', 0, -7.6);
    [['brute', -2.4, -6], ['golem', 2.4, -6], ['shield', -1.3, -9.8], ['berserk', 1.3, -9.8], ['bomber', 0, -4.8], ['matryoshka', -2.9, -9], ['caster', 2.9, -9]].forEach(([k, x, z]) => window.__put(k, x, z));
    let hits = 0; const oh = g.hit.bind(g); g.hit = (...a) => { hits++; return oh(...a); };
    await window.__frames(40); g.hit = oh;
    return { name: bs.name, hits, n: g.monsters.length, biome: g.world.biomeIndex };
  });
  await clean(); await poll(); await p.screenshot({ path: SH + 'v19-sculpted-boss-dunes.png' }); await poll(); console.log('shot dunes', T());
  ck('wave 15: Песчаный Колосс + escorts under fire', res.dunes.biome === 1 && /Колосс/.test(res.dunes.name) && res.dunes.hits >= 8, res.dunes);
  // ---------- скриншот 2: волна 25, Владыка Магмы + пёстрая стая ----------
  await p.evaluate(w => window.__goWave(w), 25);
  res.pack = await p.evaluate(async () => {
    const g = window.__BASTION__.game; const bs = window.__put('boss', 0, -9.2);
    [['shellshed', -2.6, -6.2], ['brood', 2.6, -6.4], ['titan', -2.9, -10.2], ['raider', 2.4, -10.6], ['blinker', -1.2, -5.2], ['goblin', 1.2, -5.0], ['spider', 0, 0], ['shaman', 3.0, -8.2], ['flyer', -3.0, -8.4], ['slime', 0.4, -6.4]]
      .filter(([k]) => k !== 'spider').forEach(([k, x, z]) => window.__put(k, x, z));
    await window.__frames(24); return { name: bs.name, n: g.monsters.length, biome: g.world.biomeIndex };
  });
  await clean(); await poll(); await p.screenshot({ path: SH + 'v19-sculpted-enemies-pack.png' }); console.log('shot pack', T());
  ck('wave 25 pack: Владыка Магмы + 9 archetypes', res.pack.biome === 2 && /Магм/.test(res.pack.name) && res.pack.n >= 10, res.pack);
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(250); await poll(); }
  res.attrs = await p.evaluate(() => { try { return (window.__BASTION__.world.renderer.info.programs || []).map(pr => Object.keys(pr.getAttributes()).length); } catch (e) { return null; } });
  res.peakCalls = maxCalls; res.errors = errs; res.shaderWarnings = shaderWarn;
  ck('peak draw calls <= 172', maxCalls > 0 && maxCalls <= 172, maxCalls);
  ck('vertex attributes <= 15', res.attrs && res.attrs.length && Math.max(...res.attrs) <= 15, res.attrs && Math.max(...res.attrs));
  ck('0 console/page/shader errors', errs.length === 0 && shaderWarn.length === 0, errs.concat(shaderWarn).slice(0, 4));
  res.fileBytes = fs.statSync(ROOT + 'bastion-merge-3d.html').size;
  res.failed = checks.filter(c => !c.ok); res.passed = checks.filter(c => c.ok).length + '/' + checks.length; res.sec = T();
  console.log(JSON.stringify(res, null, 1));
  await b.close();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
