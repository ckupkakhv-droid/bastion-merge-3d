// V16: ОДНА компактная проверка: модель баланса (4 профиля) + дальность турелей на экране телефона + потолки крита/скорострельности. 390×844, 0 ошибок, 2 скриншота.
const { chromium } = require('/home/box/.local/lib/node_modules/playwright');
const SIM = require('./full-balance-sim.cjs');
const fs = require('fs');
const SH = __dirname + '/../shots/';
(async () => {
  const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(1);
  const res = {}; const checks = []; const ck = (name, ok, info) => { checks.push({ name, ok: !!ok, info }); };
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const B = SIM.B;
  // ---------- 1) модель: 4 профиля ----------
  const R = SIM.all();
  res.profiles = { casual: R.casual.map(r => r.wall), smart: R.smart.map(r => r.wall), active: R.active.map(r => r.wall), veteranRun5: R.veteran.wall, exposure: R.expo };
  for (const [n, ok, v] of SIM.assertions(R)) ck('sim: ' + n, ok, v);
  // ---------- 2) формулы потолков ----------
  const c1 = B.critResolve(0.75, 2.5), c2 = B.critResolve(0.4, 2.5), r1 = B.rateResolve(4), r2 = B.rateResolve(2);
  res.caps = { crit75: c1, crit40: c2, rate4: r1, rate2: r2 };
  ck('crit cap 65%, +10% excess -> +15% crit dmg', near(c1.chance, 0.65, 1e-9) && near(c1.mul, 2.5 * 1.15, 1e-9) && c2.chance === 0.4 && c2.mul === 2.5);
  ck('rate cap x3.2, excess -> damage', r1.rate === 3.2 && near(r1.dmg, 1 + 0.8 * (4 / 3.2 - 1), 1e-9) && r2.rate === 2 && r2.dmg === 1);
  ck('star talents diminishing (lv10 < x2 of lv5 bonus)', B.starDmgBonus(10) < 2 * B.starDmgBonus(5) && B.metaBucket(6) < 7);
  ck('engage lines close>mid>long>=min', B.ENGAGE_Z.close > B.ENGAGE_Z.mid && B.ENGAGE_Z.mid > B.ENGAGE_Z.long && B.ENGAGE_Z.long >= B.ENGAGE_MIN_Z);
  // ---------- 3) браузер ----------
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs = [], shaderWarn = []; let maxCalls = 0;
  const p = await ctx.newPage();
  p.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(t.slice(0, 400)); if (/WebGLProgram|shader|GL_INVALID|ERROR: 0:/i.test(t) && m.type() !== 'log') shaderWarn.push(t.slice(0, 400)); });
  p.on('pageerror', e => errs.push('PAGEERR ' + String(e).slice(0, 400)));
  await p.goto('file:///workspace/bastion-merge-3d/bastion-merge-3d.html'); await p.waitForFunction(() => window.__BASTION__ && document.querySelector('#boot.hide'), null, { timeout: 60000 });
  await p.waitForTimeout(500);
  const poll = async () => { const c = await p.evaluate(() => window.__BASTION__.info().calls); maxCalls = Math.max(maxCalls, c); return c; };
  const clean = () => p.evaluate(() => { const B = window.__BASTION__; document.getElementById('draft')?.remove(); B.game.draftOpen = false; B.game.paused = false; B.ui.modalOpen = false; B.ui.modalQueue.length = 0; const m = document.getElementById('modal'); m.classList.remove('on'); m.innerHTML = ''; document.querySelectorAll('.banner,#banner,.toast').forEach(e => e.classList.remove('on')); });
  await clean();
  res.range = await p.evaluate(async () => {
    const B = window.__BASTION__, g = B.game, S = B.state; B.ui.perkDraft = () => {}; g.waveCleared = () => {};
    for (const m of g.monsters) g.dropVis(m); g.monsters = []; g.queue = []; g.boss = null; S.wave = 12; S.gold = 25000; S.upgrades.grid = 6;
    window.__mute = setInterval(() => { S.bastionHp = g.st.maxHp; g.defeated = false; g.paused = false; B.ui.modalOpen = false; g.queue = []; }, 80);
    window.__wait = ms => new Promise(r => setTimeout(r, ms));
    window.__frames = n => new Promise(res => { let i = 0; const f = () => { if (++i >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    window.__clear = () => { for (const m of g.monsters) g.dropVis(m); g.monsters = []; g.boss = null; g.queue = []; };
    const cam = g.world.camera;
    window.__sy = m => { const v = m.pos.clone().setY(0.8).project(cam); return +((1 - v.y) / 2 * innerHeight).toFixed(0); };
    const sl = g.openSlots(); for (const i of sl) if (g.units[i]) g.removeUnit(i);
    const tiers = [1, 2, 3, 4, 5, 6, 7, 9, 11, 12, 8, 10];
    for (let k = 0; k < sl.length; k++) g.placeUnit(sl[k], tiers[k % tiers.length], false, false, '');
    const out = { fires: {}, hits: [] };
    const of = g.fire.bind(g); g.fire = (u, t) => { const cls = u.hybrid ? 'hybrid' : 'T' + u.tier; const z = t.pos.z; if (!(cls in out.fires) || z < out.fires[cls].z) out.fires[cls] = { z: +z.toFixed(2), y: window.__sy(t) }; return of(u, t); };
    const oh = g.hit.bind(g); g.hit = (m, ...a) => { if (out.hits.length < 400) out.hits.push({ z: m.pos.z, y: window.__sy(m) }); return oh(m, ...a); };
    // настоящий враг идёт со своей точки появления
    window.__clear(); g.spawnMonster('brute', true, 1); const m = g.monsters[g.monsters.length - 1]; m.hp = m.maxHp = 1e12; m.speed *= 3; m.mass = 1e9;
    out.spawnZ = +m.pos.z.toFixed(2); out.spawnY = window.__sy(m);
    for (let i = 0; i < 900 && m.pos.z < -5.5; i++) { await window.__frames(1); m.stagger = 0; }
    out.firstHit = out.hits.length ? out.hits.reduce((a, h) => h.z < a.z ? h : a) : null; out.nHits = out.hits.length;
    out.endZ = +m.pos.z.toFixed(2);
    delete out.hits; g.fire = of; g.hit = oh; window.__clear();
    return out;
  });
  const RG = res.range;
  ck('enemy spawns on screen (>=225px)', RG.spawnY >= 225, RG.spawnY);
  ck('turrets hit it before the wall', RG.nHits > 0 && RG.firstHit);
  ck('first hit screenY >= 230px (no off-screen shooting)', RG.firstHit && RG.firstHit.y >= 230 && RG.firstHit.z >= B.ENGAGE_MIN_Z - 0.6, RG.firstHit);
  const fz = RG.fires; const cls = t => B.ENGAGE_Z[B.engageClassOfKind(t)];
  ck('per-class reach: close turrets (T2/T3/T4) wait until z>=-8', ['T2', 'T3', 'T4'].every(k => !fz[k] || fz[k].z >= B.ENGAGE_Z.close - 0.6), ['T2', 'T3', 'T4'].map(k => fz[k] && fz[k].z));
  ck('per-class reach: long turrets fire first (upper-mid)', ['T6', 'T7', 'T9', 'T11', 'T12'].some(k => fz[k]) && ['T6', 'T7', 'T9', 'T11', 'T12'].every(k => !fz[k] || fz[k].z >= B.ENGAGE_Z.long - 0.6));
  // ---------- скриншот 1: бой в центре экрана ----------
  await clean();
  res.shot1 = await p.evaluate(async () => {
    const B = window.__BASTION__, g = B.game, S = B.state; S.wave = 12; window.__clear();
    const kinds = ['slime', 'brute', 'shield', 'berserk', 'golem', 'slime', 'brute', 'raider', 'slime', 'caster'];
    kinds.forEach((k, i) => { g.spawnMonster(k, true, 1); const m = g.monsters[g.monsters.length - 1]; m.popIn = 1; m.pos.set(-2.6 + (i % 5) * 1.3, 0, -12 + Math.floor(i / 5) * 3.2 + Math.random()); m.speed *= 0.001; m.hp = m.maxHp = 1e12; });
    await window.__frames(24);
    return { n: g.monsters.length, ys: g.monsters.map(window.__sy) };
  });
  await poll(); await p.screenshot({ path: SH + 'v16-center-combat.png' }); await poll(); console.log('shot 1', T());
  // ---------- скриншот 2: босс на средней дистанции ----------
  await clean();
  res.shot2 = await p.evaluate(async () => {
    const B = window.__BASTION__, g = B.game, S = B.state; S.wave = 15; window.__clear();
    g.spawnMonster('boss', true, 1); const bs = g.monsters[g.monsters.length - 1]; bs.popIn = 1; bs.speed *= 0.001; g.boss = bs; bs.pos.set(0, 0, -7); bs.hp = bs.maxHp = 1e12;
    for (const [k, x] of [['brute', -2.4], ['golem', 2.4]]) { g.spawnMonster(k, true, 1); const m = g.monsters[g.monsters.length - 1]; m.popIn = 1; m.speed *= 0.001; m.pos.set(x, 0, -5.5); m.hp = m.maxHp = 1e12; }
    await window.__frames(24);
    return { bossY: window.__sy(bs), bossZ: +bs.pos.z.toFixed(2) };
  });
  await clean(); await poll(); await p.screenshot({ path: SH + 'v16-boss-close-range.png' }); console.log('shot 2', T());
  for (let i = 0; i < 4; i++) { await p.waitForTimeout(250); await poll(); }
  res.attrs = await p.evaluate(() => { try { const progs = window.__BASTION__.world.renderer.info.programs || []; return progs.map(pr => Object.keys(pr.getAttributes()).length); } catch (e) { return null; } });
  res.peakCalls = maxCalls; res.errors = errs; res.shaderWarnings = shaderWarn;
  ck('peak draw calls <= 172', maxCalls > 0 && maxCalls <= 172, maxCalls);
  ck('vertex attributes <= 15', res.attrs && res.attrs.length && Math.max(...res.attrs) <= 15, res.attrs && Math.max(...res.attrs));
  ck('0 console/page/shader errors', errs.length === 0 && shaderWarn.length === 0);
  res.fileBytes = fs.statSync('/workspace/bastion-merge-3d/bastion-merge-3d.html').size;
  res.failed = checks.filter(c => !c.ok); res.passed = checks.filter(c => c.ok).length; res.sec = T();
  console.log(JSON.stringify(res, null, 1));
  await b.close();
  if (res.failed.length) process.exitCode = 1;
})();
