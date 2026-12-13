// V18: одна компактная проверка — читаемость боя (тёплый блик вместо белой заливки) и живая смена 5 биомов. 390×844.
const { chromium } = require('/home/box/.local/lib/node_modules/playwright');
const fs = require('fs');
const SH = __dirname + '/../shots/';
(async () => {
  const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(1);
  const res = {}; const checks = []; const ck = (name, ok, info) => checks.push({ name, ok: !!ok, info });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs = [], shaderWarn = []; let maxCalls = 0;
  const p = await ctx.newPage();
  p.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(t.slice(0, 400)); if (/WebGLProgram|shader|GL_INVALID|ERROR: 0:/i.test(t) && m.type() !== 'log') shaderWarn.push(t.slice(0, 400)); });
  p.on('pageerror', e => errs.push('PAGEERR ' + String(e).slice(0, 400)));
  await p.goto('file:///workspace/bastion-merge-3d/bastion-merge-3d.html');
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
    // волна меняется напрямую (как при загрузке сохранения) — окружение должно догнать само
    window.__goWave = async w => { window.__clear(); S.wave = w; for (let i = 0; i < 400; i++) { await window.__frames(1); if (g.world.biomeK >= 1 && g.world.biomeIndex === B.bal.biomeIndexForWave(w)) break; } await window.__frames(4); };
    window.__snap = () => { const W = g.world, hex = c => '#' + c.getHexString(); const vis = W.biomeGroups.map((x, i) => x && x.visible ? i : -1).filter(i => i >= 0);
      return { idx: W.biomeIndex, ground: hex(W.groundMat.color), lane: hex(W.laneMat.color), cap: hex(W.capMat.color), hemi: hex(W.hemi.color), fog: hex(W.scene.fog.color), sky: hex(W.skyMat.uniforms.top.value),
        visible: vis, prop: vis.length === 1 ? W.biomeGroups[vis[0]].userData.prop : null, meshes: vis.length === 1 ? W.biomeGroups[vis[0]].children.length : 0, mem: { ...W.renderer.info.memory } }; };
    const sl = g.openSlots(); for (const i of sl) if (g.units[i]) g.removeUnit(i);
    const tiers = [1, 2, 3, 4, 5, 6, 7, 9, 11, 12, 8, 10];
    for (let k = 0; k < sl.length; k++) g.placeUnit(sl[k], tiers[k % tiers.length], false, false, '');
  });
  // ---------- 5 биомов: два прохода (второй проверяет отсутствие утечек), прыжки не по порядку ----------
  const waves = [3, 15, 25, 35, 45];
  const props = ['tree', 'cactus', 'lava', 'ice', 'crystal'];
  res.biomes = [];
  for (const w of waves) { await p.evaluate(w => window.__goWave(w), w); await poll(); res.biomes.push(await p.evaluate(() => window.__snap())); }
  const mem1 = res.biomes[4].mem;
  res.pass2 = [];
  for (const w of [45, 15, 35, 3, 25]) { await p.evaluate(w => window.__goWave(w), w); await poll(); res.pass2.push(await p.evaluate(() => window.__snap())); }
  const mem2 = res.pass2[4].mem;
  const B1 = res.biomes;
  ck('each wave picks its biome (0..4)', B1.every((s, i) => s.idx === i), B1.map(s => s.idx));
  ck('exactly one biome prop group visible, matching biome theme', B1.every((s, i) => s.visible.length === 1 && s.visible[0] === i && s.prop === props[i] && s.meshes >= 4), B1.map(s => s.prop + ':' + s.meshes));
  ck('ground / road / curb / light / fog / sky distinct for all 5 biomes', ['ground', 'lane', 'cap', 'hemi', 'fog', 'sky'].every(k => new Set(B1.map(s => s[k])).size === 5), B1.map(s => s.ground + ' ' + s.lane + ' ' + s.cap));
  ck('out-of-order jumps land on correct biome', res.pass2.every((s, i) => s.idx === [4, 1, 3, 0, 2][i] && s.visible.length === 1 && s.visible[0] === s.idx), res.pass2.map(s => s.idx));
  ck('no GPU leak on repeated switching (geometries/textures stable)', mem2.geometries <= mem1.geometries + 2 && mem2.textures <= mem1.textures + 1, { mem1, mem2 });
  // ---------- бой: волна 15, Песчаный колосс + эскорт под плотным огнём ----------
  await clean();
  await p.evaluate(w => window.__goWave(w), 15);
  res.combat = await p.evaluate(async () => {
    const B = window.__BASTION__, g = B.game;
    g.spawnMonster('boss', true, 1); const bs = g.monsters[g.monsters.length - 1]; bs.popIn = 1; bs.speed *= 0.001; g.boss = bs; bs.pos.set(0, 0, -7.5); bs.hp = bs.maxHp = 1e12;
    [['brute', -2.4, -6], ['golem', 2.4, -6], ['slime', -1.2, -9.5], ['shield', 1.3, -9.5], ['berserk', 0, -4.8]].forEach(([k, x, z]) => { g.spawnMonster(k, true, 1); const m = g.monsters[g.monsters.length - 1]; m.popIn = 1; m.speed *= 0.001; m.pos.set(x, 0, z); m.hp = m.maxHp = 1e12; });
    let hits = 0, maxFlash = 0; const oh = g.hit.bind(g); g.hit = (...a) => { hits++; return oh(...a); };
    for (let i = 0; i < 40; i++) { await window.__frames(1); for (const m of g.monsters) for (const fm of m.vis.flashMats) maxFlash = Math.max(maxFlash, fm.emissive.r, fm.emissive.g, fm.emissive.b); }
    g.hit = oh;
    return { hits, maxFlash: +maxFlash.toFixed(3), n: g.monsters.length, bossAlive: g.monsters.includes(bs), biome: g.world.biomeIndex, prop: window.__snap().prop };
  });
  await clean(); await poll(); await p.screenshot({ path: SH + 'v18-dunes-boss-combat.png' }); await poll(); console.log('shot dunes', T());
  ck('wave 15 combat runs in Выжженные дюны with desert props', res.combat.biome === 1 && res.combat.prop === 'cactus' && res.combat.bossAlive, res.combat);
  ck('dense fire is landing (>=8 hits)', res.combat.hits >= 8, res.combat.hits);
  ck('hit-flash stays a warm accent (emissive <= 0.42, no white washout)', res.combat.maxFlash > 0 && res.combat.maxFlash <= 0.42, res.combat.maxFlash);
  // ---------- витрина второго биома: Пепельный кратер ----------
  await p.evaluate(w => window.__goWave(w), 25);
  await p.evaluate(async () => { const g = window.__BASTION__.game; ['slime', 'brute', 'raider', 'golem'].forEach((k, i) => { g.spawnMonster(k, true, 1); const m = g.monsters[g.monsters.length - 1]; m.popIn = 1; m.speed *= 0.001; m.pos.set(-2 + i * 1.35, 0, -10 + (i % 2) * 2.5); m.hp = m.maxHp = 1e12; }); await window.__frames(20); });
  await clean(); await poll(); await p.screenshot({ path: SH + 'v18-biome-showcase.png' }); console.log('shot volcano', T());
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(250); await poll(); }
  res.attrs = await p.evaluate(() => { try { return (window.__BASTION__.world.renderer.info.programs || []).map(pr => Object.keys(pr.getAttributes()).length); } catch (e) { return null; } });
  res.peakCalls = maxCalls; res.errors = errs; res.shaderWarnings = shaderWarn;
  ck('peak draw calls <= 172', maxCalls > 0 && maxCalls <= 172, maxCalls);
  ck('vertex attributes <= 15', res.attrs && res.attrs.length && Math.max(...res.attrs) <= 15, res.attrs && Math.max(...res.attrs));
  ck('0 console/page/shader errors', errs.length === 0 && shaderWarn.length === 0, errs.concat(shaderWarn).slice(0, 4));
  res.fileBytes = fs.statSync('/workspace/bastion-merge-3d/bastion-merge-3d.html').size;
  res.failed = checks.filter(c => !c.ok); res.passed = checks.filter(c => c.ok).length + '/' + checks.length; res.sec = T();
  delete res.pass2; res.biomes = res.biomes.map(s => ({ idx: s.idx, prop: s.prop, meshes: s.meshes, ground: s.ground, lane: s.lane, cap: s.cap }));
  console.log(JSON.stringify(res, null, 1));
  await b.close();
  if (res.failed.length) process.exitCode = 1;
})();
