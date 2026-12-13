// V17: одна компактная проверка — умные подсказки слияния, живое превью результата и обучение первых 60 секунд. 390×844.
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
  await p.waitForTimeout(400);
  const poll = async () => { const c = await p.evaluate(() => window.__BASTION__.info().calls); maxCalls = Math.max(maxCalls, c); return c; };
  const until = (fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 }).catch(() => null);
  const onStep = n => until(k => { const e = document.querySelector('#ftue.on'); return !!e && e.dataset.step === k; }, String(n));
  const clean = () => p.evaluate(() => { const B = window.__BASTION__; document.getElementById('draft')?.remove(); B.game.draftOpen = false; B.game.paused = false; B.ui.modalOpen = false; B.ui.modalQueue.length = 0; const m = document.getElementById('modal'); m.classList.remove('on'); m.innerHTML = ''; document.querySelectorAll('.banner,#banner,.toast').forEach(e => e.classList.remove('on')); });
  await clean();
  res.fresh = await p.evaluate(() => {
    const B = window.__BASTION__, g = B.game, S = B.state; B.ui.perkDraft = () => {}; g.waveCleared = () => {};
    window.__noClear = false;
    window.__mute = setInterval(() => { S.bastionHp = g.st.maxHp; g.defeated = false; g.paused = false; B.ui.modalOpen = false; g.queue = []; if (!window.__noClear) { for (const m of g.monsters) g.dropVis(m); g.monsters = []; g.boss = null; S.wave = 1; } }, 80);
    // экранная точка клетки, которая точно попадает в неё лучом
    window.__pt = i => { for (const y of [0.96, 1.1, 0.8, 1.3, 0.6]) for (const dz of [0, -0.3, 0.3]) { const q = g.cellScreen(i, y, dz); if (g.tileAt(q.x, q.y) === i) { const el = document.elementFromPoint(q.x, q.y); return { x: Math.round(q.x), y: Math.round(q.y), canvas: !!el && el.tagName === 'CANVAS' }; } } return null; };
    window.__wipe = () => { for (const i of g.openSlots()) if (g.units[i]) g.removeUnit(i); g.select(-1); };
    window.__ft = () => { const e = document.getElementById('ftue'); return { on: !!e && e.classList.contains('on'), step: e ? e.dataset.step : null, txt: e ? e.textContent : '', guide: !!document.querySelector('#ftueGuide.on'), glow: document.getElementById('spawn').classList.contains('ftue-glow'), ftue: S.ftue }; };
    window.__mp = () => { const e = document.getElementById('mpv'); return { cls: e ? e.className : '', txt: e ? e.textContent : '', badges: [...document.querySelectorAll('.fz-badge')].map(x => x.className.replace('fz-badge ', '') + ':' + x.textContent), kinds: [...g.hintKinds.entries()], vis: [...g.hintKinds.keys()].every(i => g.world.tileHighlights[i].visible) }; };
    window.__wipe();
    return { ftue: S.ftue, slots: g.openSlots().length };
  });
  ck('fresh save starts onboarding (ftue=0)', res.fresh.ftue === 0, res.fresh);
  await p.waitForTimeout(300); await p.evaluate(() => window.__wipe()); await onStep(1);
  res.step1 = await p.evaluate(() => ({ ...window.__ft(), units: window.__BASTION__.game.units.filter(Boolean).map(u => u.tier) }));
  ck('Step 1: hint above ПРИЗВАТЬ + glow', res.step1.on && res.step1.step === '1' && /ПРИЗВАТЬ/.test(res.step1.txt) && res.step1.glow, res.step1);
  // ---- шаг 2: две одинаковые турели
  res.pair = await p.evaluate(() => { const g = window.__BASTION__.game, sl = g.openSlots(); g.placeUnit(sl[0], 1, false); g.placeUnit(sl[3], 1, false); return { a: sl[0], b: sl[3], pa: window.__pt(sl[3]), pb: window.__pt(sl[0]) }; });
  await onStep(2); await p.waitForTimeout(300);
  res.step2 = await p.evaluate(() => window.__ft());
  ck('Step 2: merge hint + drag-guide', res.step2.on && res.step2.step === '2' && /одинаковые/.test(res.step2.txt) && res.step2.guide && !res.step2.glow, res.step2);
  await poll(); await p.screenshot({ path: SH + 'v17-ftue-onboarding.png' }); console.log('shot ftue', T());
  const drag = async (from, to, hold) => { await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move(from.x + 4, from.y - 16, { steps: 3 }); await p.mouse.move(to.x, to.y, { steps: 10 }); await p.waitForTimeout(150); const s = hold ? await hold() : null; await p.mouse.up(); await p.waitForTimeout(150); return s; };
  ck('board cells are reachable by pointer', res.pair.pa && res.pair.pb && res.pair.pa.canvas && res.pair.pb.canvas, res.pair);
  res.dragMerge = await drag(res.pair.pa, res.pair.pb, () => p.evaluate(() => ({ mp: window.__mp(), ft: window.__ft() })));
  ck('during Step 2 drag: live preview shows merge, onboarding pill steps aside', /merge/.test(res.dragMerge.mp.cls) && /on/.test(res.dragMerge.mp.cls) && !res.dragMerge.ft.on, res.dragMerge);
  await p.waitForTimeout(350);
  res.afterMerge = await p.evaluate(() => { const S = window.__BASTION__.state; return { merges: S.stats.merges || 0, ftue: S.ftue, mp: window.__mp() }; });
  ck('first merge completes Step 2 (ftue=1), preview cleared', res.afterMerge.merges > 0 && res.afterMerge.ftue === 1 && res.afterMerge.mp.badges.length === 0 && res.afterMerge.mp.kinds.length === 0, res.afterMerge);
  // ---- шаг 3: пара для гибрида (проверка через существующую таблицу рецептов)
  res.hyb = await p.evaluate(() => {
    const g = window.__BASTION__.game; window.__wipe(); const sl = g.openSlots();
    for (let ta = 1; ta <= 4; ta++) for (let tb = 1; tb <= 4; tb++) { g.placeUnit(sl[0], ta, false); g.placeUnit(sl[1], tb, false); const h = g.crossOf(sl[0], sl[1]); if (h) return { a: sl[0], b: sl[1], ta, tb, h: h.name, pa: window.__pt(sl[0]), pb: window.__pt(sl[1]) }; g.removeUnit(sl[0]); g.removeUnit(sl[1]); }
    return null;
  });
  await clean(); await onStep(3);
  res.step3 = await p.evaluate(() => { const B = window.__BASTION__, g = B.game; return { ...window.__ft(), why: { modal: B.ui.modalOpen, tab: B.ui.tab, paused: g.paused, draft: g.draftOpen, drag: !!g.drag, sel: g.selected, units: g.units.filter(Boolean).map(u => u.tier) } }; });
  ck('Step 3: hybrid hint with golden pair', res.hyb && res.step3.on && res.step3.step === '3' && /гибрид/i.test(res.step3.txt) && res.step3.guide, { hyb: res.hyb && res.hyb.h, s: res.step3 });
  res.dragHyb = await drag(res.hyb.pa, res.hyb.pb, () => p.evaluate(() => window.__mp()));
  ck('Step 3 drag: preview names the hybrid + НОВЫЙ!', /hyb/.test(res.dragHyb.cls) && res.dragHyb.txt.includes(res.hyb.h) && /НОВЫЙ!/.test(res.dragHyb.txt) && /ГИБРИД/.test(res.dragHyb.txt), res.dragHyb.txt);
  await until(() => window.__BASTION__.state.ftue === 9 && !document.querySelector('#ftue.on'));
  res.afterHyb = await p.evaluate(() => ({ ftue: window.__BASTION__.state.ftue, hyb: window.__BASTION__.state.discoveredHybrids.length, ft: window.__ft() }));
  ck('first hybrid completes onboarding (ftue=9, hidden)', res.afterHyb.ftue === 9 && res.afterHyb.hyb > 0 && !res.afterHyb.ft.on && !res.afterHyb.ft.guide, res.afterHyb);
  // ---- «Пропустить»
  await p.evaluate(() => { const S = window.__BASTION__.state; S.ftue = 0; S.discoveredHybrids = []; window.__wipe(); });
  await onStep(1);
  const preSkip = await p.evaluate(() => window.__ft());
  await p.click('#ftue .ft-skip', { force: true }); await until(() => !document.querySelector('#ftue.on'));
  res.skip = await p.evaluate(() => ({ ...window.__ft(), saved: JSON.parse(localStorage.getItem('bastion-merge-3d-save') || '{}').ftue }));
  ck('Пропустить dismisses onboarding in 1 tap and saves', preSkip.on && res.skip.ftue === 9 && res.skip.saved === 9 && !res.skip.on && !res.skip.glow, { preSkip: preSkip.step, skip: res.skip });
  // ---- умные подсказки: слияние / гибрид / тройной синтез одновременно
  await clean();
  res.setup = await p.evaluate(() => {
    const B = window.__BASTION__, g = B.game, S = B.state; S.upgrades.grid = 6; g.refreshStats(); g.world.setSlots(g.st.slots); window.__wipe();
    S.discoveredHybrids = []; S.discoveredTriples = [];
    const r = g.debugTriple('plasmogrom'); const ta = g.units[r.a].tier; const free = () => g.openSlots().filter(i => !g.units[i]);
    let m = -1, h = -1;
    for (const f of free()) { g.placeUnit(f, ta, false); if (g.fusionOutcome(r.a, f)?.kind === 'merge') { m = f; break; } g.removeUnit(f); }
    outer: for (let t = Math.max(1, ta - 2); t <= ta + 2; t++) for (const f of free()) { g.placeUnit(f, t, false); const o = g.fusionOutcome(r.a, f); if (o && o.kind === 'hyb' && o.isNew) { h = f; break outer; } g.removeUnit(f); }
    const fin = {}; for (const i of g.openSlots()) { const o = g.fusionOutcome(r.a, i); if (o && !(o.kind in fin)) fin[o.kind] = i; }
    window.__T = { a: r.a, b: fin.tri ?? -1, m: fin.merge ?? -1, h: fin.hyb ?? -1 };
    return { ...r, fin, ta, slots: g.openSlots().length };
  });
  const pts = () => p.evaluate(() => { const T = window.__T, o = {}; for (const k in T) o[k] = T[k] >= 0 ? window.__pt(T[k]) : null; return o; });
  await p.waitForTimeout(1200); res.setup.P = await pts(); await p.evaluate(() => { 0;
  });
  const P = res.setup.P;
  ck('test board has triple, merge and hybrid targets', P.a && P.b && P.m && P.h, res.setup);
  await p.mouse.move(P.a.x, P.a.y); await p.mouse.down(); await p.mouse.move(P.a.x + 4, P.a.y - 18, { steps: 4 }); await p.waitForTimeout(150);
  res.pick = await p.evaluate(() => window.__mp());
  const kinds = new Set(res.pick.kinds.map(k => k[1]));
  ck('pickup highlights merge + hybrid + triple distinctly (cell frames visible)', kinds.has('merge') && kinds.has('hyb') && kinds.has('tri') && res.pick.vis, res.pick.kinds);
  ck('floating badges over targets + summary pill', res.pick.badges.length === res.pick.kinds.length && /sum/.test(res.pick.cls) && /on/.test(res.pick.cls), res.pick.badges);
  const hov = async (q) => { await p.mouse.move(q.x, q.y, { steps: 8 }); await p.waitForTimeout(200); await poll(); return p.evaluate(([x, y]) => ({ ...window.__mp(), to: window.__BASTION__.game.tileAt(x, y), T: window.__T }), [q.x, q.y]); };
  res.hovH = await hov(P.h);
  ck('hover hybrid: amber preview, name, ГИБРИД, НОВЫЙ!', /on hyb isnew/.test(res.hovH.cls) && /ГИБРИД/.test(res.hovH.txt) && /НОВЫЙ!/.test(res.hovH.txt), res.hovH.txt);
  const box = await p.evaluate(() => { const r = document.getElementById('mpv').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
  ck('preview pill sits above the finger and below the top HUD', box.bottom < P.h.y - 20 && box.top > 120 && box.left >= 0 && box.right <= 390, { box, finger: P.h });
  await p.screenshot({ path: SH + 'v17-merge-preview.png' }); console.log('shot preview', T());
  res.hovT = await hov(P.b);
  ck('hover triple: violet preview, ТРОЙНОЙ СИНТЕЗ, Плазмогром, НОВЫЙ!', /on tri isnew/.test(res.hovT.cls) && /ТРОЙНОЙ СИНТЕЗ/.test(res.hovT.txt) && /Плазмогром/.test(res.hovT.txt) && /НОВЫЙ!/.test(res.hovT.txt), res.hovT.txt);
  res.hovM = await hov(P.m);
  ck('hover same tier: emerald preview with next tier', /on merge/.test(res.hovM.cls) && new RegExp('T' + (res.setup.ta + 1)).test(res.hovM.txt), { txt: res.hovM.txt, to: res.hovM.to, T: res.hovM.T });
  // пиковая нагрузка: полная сетка + враги во время перетаскивания
  await p.evaluate(async () => { const g = window.__BASTION__.game, S = window.__BASTION__.state; window.__noClear = true; S.wave = 12; for (const f of g.openSlots()) if (!g.units[f]) g.placeUnit(f, 1 + (f % 9), false); for (let i = 0; i < 12; i++) { g.spawnMonster(['slime', 'brute', 'shield', 'golem'][i % 4], true, 1); const m = g.monsters[g.monsters.length - 1]; m.popIn = 1; m.pos.set(-2.6 + (i % 5) * 1.3, 0, -12 + Math.floor(i / 5) * 3); m.speed *= 0.001; m.hp = m.maxHp = 1e12; } });
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(200); await poll(); }
  const P2 = await pts(); res.P2a = P2.a; await p.mouse.move(P2.a.x, P2.a.y, { steps: 6 }); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(250);
  res.cancel = await p.evaluate(() => ({ mp: window.__mp(), u: !!window.__BASTION__.game.units[window.__BASTION__.game.drag ? -1 : 0] || true }));
  ck('release/cancel: preview, badges and highlights disappear', !/on/.test(res.cancel.mp.cls) && res.cancel.mp.badges.length === 0 && res.cancel.mp.kinds.length === 0, { mp: res.cancel.mp, Pa: P.a, P2a: res.P2a });
  for (let i = 0; i < 4; i++) { await p.waitForTimeout(200); await poll(); }
  res.attrs = await p.evaluate(() => { try { return (window.__BASTION__.world.renderer.info.programs || []).map(pr => Object.keys(pr.getAttributes()).length); } catch (e) { return null; } });
  res.peakCalls = maxCalls; res.errors = errs; res.shaderWarnings = shaderWarn;
  ck('peak draw calls <= 172', maxCalls > 0 && maxCalls <= 172, maxCalls);
  ck('vertex attributes <= 15', res.attrs && res.attrs.length && Math.max(...res.attrs) <= 15, res.attrs && Math.max(...res.attrs));
  ck('0 console/page/shader errors', errs.length === 0 && shaderWarn.length === 0, errs.slice(0, 3));
  res.fileBytes = fs.statSync('/workspace/bastion-merge-3d/bastion-merge-3d.html').size;
  const failed = checks.filter(c => !c.ok);
  console.log(JSON.stringify({ passed: checks.length - failed.length, total: checks.length, failed, peakCalls: maxCalls, maxAttrs: res.attrs && Math.max(...res.attrs), fileBytes: res.fileBytes, sec: T() }, null, 1));
  await b.close();
  if (failed.length) process.exitCode = 1;
})();
