// V16: полная модель баланса — 4 профиля игроков × забеги 1–5, волны 1–60.
// Формулы HP/золота/брони/стоимостей/меты берутся прямо из src/balance.ts и src/config.ts; поведение игрока — модель (не замер).
const esbuild = require('/workspace/bastion-merge-3d/node_modules/esbuild');
const path = require('path');
function load() {
  const out = esbuild.buildSync({ stdin: { contents: "export * from './balance'; export { monsterHp, goldPerKill, UPGRADES } from './config';", resolveDir: path.join(__dirname, '../src'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' });
  const m = { exports: {} }; new Function('module', 'exports', out.outputFiles[0].text)(m, m.exports); return m.exports;
}
const B = load();
const G = id => B.UPGRADES.find(u => u.id === id).growth;
const K = 0.4;                 // калибровка урона турели (та же, что в V15)
const TW_OLD = 34;             // секунд огня на волну при старой «бесконечной» дальности
// Доля дороги под огнём: раньше ~25 ед. (от −24 до стены), теперь линии −8/−11/−14 и появление на −19.
const EXPO = (() => { const wall = 1.2, avgReach = (B.ENGAGE_Z.close + B.ENGAGE_Z.mid * 2 + B.ENGAGE_Z.long) / 4; return Math.sqrt((wall - avgReach) / 25.2); })();
const TW = TW_OLD * EXPO;
// КРИТ-РАЗЛОМ: каждый тап по слабому месту снимает 12% HP босса (казуал ~1 раз за бой, внимательный игрок ~3).

const PROFILES = {
  casual:   { name: 'Казуал F2P', perkVal: 0.06, perkPicks: 1, breaks: 1, hybrid: false, triple: false, gems: false, ads: false },
  smart:    { name: 'Стратег', perkVal: 0.09, perkPicks: 1, breaks: 3, hybrid: true, triple: true, gems: true, ads: false },
  active:   { name: 'Реклама + кристаллы', perkVal: 0.11, perkPicks: 1, breaks: 3, hybrid: true, triple: true, gems: true, ads: true },
};
function runOnce(P, meta) {
  let gold = 140, L = { damage: 0, gold: 0, spawnTier: 0 }, V = 3, n = 3, wall = null, t = 0; const rows = [];
  const metaD = B.metaBucket(B.starDmgBonus(meta.starDmg) + meta.relicDmg + meta.cmd);
  const metaG = B.metaBucket(B.starGoldBonus(meta.starGold) + meta.relicGold);
  const goldMulF = () => (1 + 0.2 * L.gold) * Math.pow(1.05, L.gold) * metaG * (P.ads ? 1.35 : 1);
  const dmgMulF = () => (1 + 0.25 * L.damage) * Math.pow(1.045, L.damage) * metaD;
  const N = w => Math.min(12, 6 + Math.floor(w / 5));
  const unitVal = tl => Math.pow(2, Math.min(11, tl + meta.startTier));
  for (let w = 1; w <= 200; w++) {
    const isBoss = w % 5 === 0, cnt = isBoss ? Math.floor(B.waveCount(w) * 0.5) + 1 : B.waveCount(w); // как в игре: босс-волна = половина отряда + босс
    const hpEach = B.monsterHp(w) * (1 + 0.05 * (w / 10));
    const champN = B.champCount(w);
    const casters = w >= 9 ? cnt * Math.min(0.07, 0.03 + 0.004 * (w - 9)) : 0;
    const totalHp = cnt * hpEach * 1.35 + champN * hpEach * 1.8 + casters * 3.0 * hpEach + (isBoss ? 40 * hpEach * B.bossHpMul(w) / B.hpExtra(w) * 0.6 * B.BOSS_RANGE * (1 - 0.12 * P.breaks) : 0);
    const gEach = B.goldPerKill(w) * (1 + 0.07 * (w / 10));
    const pierce = P.hybrid ? (w < 12 ? 1 : w < 20 ? 0.8 : 0.62) : (w < 20 ? 1 : 0.9);
    const eff = 1 - B.resistOf(w) * pierce;
    const perks = Math.floor((w - 1) / 5) * P.perkPicks;
    const perkB = 1 + P.perkVal * Math.min(perks, 24);                      // перки складываются в одном ведре
    let tac = 1;
    if (P.hybrid && w >= 8) tac *= 1 + 0.3 * 0.5;                            // пары-гибриды ×1.30 на половине сетки
    if (P.hybrid) tac *= 1.12;                                               // соседские связки
    if (P.triple && w >= 20) tac *= 1 + 0.55 * 0.25;                         // тройной синтез ×1.55 на четверти сетки
    if (P.triple && meta.veteran) tac *= 1.2;                                // ветеран: больше троек и золотых
    if (P.ads && w >= 5) tac *= 1 + (B.GOLDEN_MUL - 1) / N(w);              // Золотой груз
    const boost = P.gems && (isBoss || w % 5 === 4) ? 1.37 : 1;             // ⚡ Усиление волны
    const rate = B.rateResolve(1 + 0.15 * Math.min(5, Math.floor(perks / 3)) + (meta.veteran ? 0.5 : 0));
    const dps = N(w) * 5 * Math.pow(Math.max(1, V) / N(w), 1.35) * dmgMulF() * K * 1.2 * (w >= 10 ? 1.15 : 1) * perkB * tac * boost * rate.rate * rate.dmg;
    let spent = true, guard = 0;
    while (spent && guard++ < 200) {
      spent = false;
      const cD = B.upgradeCostCurve('damage', 15, G('damage'), L.damage), cG = B.upgradeCostCurve('gold', 80, G('gold'), L.gold);
      const cS = B.summonCostCurve(n, L.spawnTier, 0), cT = B.upgradeCostCurve('spawnTier', 400, G('spawnTier'), L.spawnTier);
      const d0 = dmgMulF(); L.damage++; const gainD = dmgMulF() / d0 - 1; L.damage--;
      const gainS = Math.pow(V + unitVal(L.spawnTier), 1.35) / Math.pow(Math.max(1, V), 1.35) - 1;
      const g0 = goldMulF(); L.gold++; const gainG = (goldMulF() / g0 - 1) * 0.35; L.gold--;
      const gainT = L.spawnTier < 9 ? 0.02 + 0.25 / (1 + L.spawnTier) : 0;
      const opts = [['D', gainD / cD, cD], ['S', gainS / cS, cS], ['G', gainG / cG, cG], ['T', gainT / cT, cT]].sort((a, b) => b[1] - a[1]);
      for (const o of opts) if (gold >= o[2]) { gold -= o[2]; if (o[0] === 'D') L.damage++; else if (o[0] === 'S') { V += unitVal(L.spawnTier); n++; } else if (o[0] === 'G') L.gold++; else L.spawnTier++; spent = true; break; }
    }
    const need = totalHp / (dps * eff);
    rows.push({ w, need: +need.toFixed(1) });
    if (need > TW * (P.ads ? 1.2 : 1)) { wall = w; break; }               // ▶ Второй шанс = +20% запаса
    t += Math.max(18, need) + 6;
    gold += (cnt * gEach + gEach * 4 + (isBoss ? gEach * 40 * (P.ads ? 2 : 1) : 0)) * goldMulF();
  }
  return { wall: wall || 200, minutes: +(t / 60).toFixed(1), rows, dust: Math.floor(B.dustForWave(wall || 200)) };
}
function campaign(P, runs) {
  const out = []; const meta = { starDmg: 0, starGold: 0, startTier: 0, relicDmg: 0, relicGold: 0, cmd: 0, veteran: false }; let dust = 0;
  for (let r = 1; r <= runs; r++) {
    if (r === runs && runs >= 5) meta.veteran = true;
    const res = runOnce(P, meta); out.push({ run: r, wall: res.wall, minutes: res.minutes, dust: res.dust, meta: { ...meta } });
    dust += res.dust;
    for (let g = 0; g < 200; g++) { const cD = Math.ceil(Math.pow(1.8, meta.starDmg)), cG = Math.ceil(Math.pow(1.8, meta.starGold)); if (meta.starDmg <= meta.starGold + 1 && dust >= cD) { dust -= cD; meta.starDmg++; } else if (dust >= cG) { dust -= cG; meta.starGold++; } else if (dust >= cD) { dust -= cD; meta.starDmg++; } else break; }
    meta.relicDmg += 0.2; meta.relicGold += 0.15; meta.cmd += 0.1;          // реликвии (+2 ур./забег) и древо командира
    if (r === 2) meta.startTier = 1;
  }
  return out;
}
function all() {
  const c = campaign(PROFILES.casual, 5), s = campaign(PROFILES.smart, 5), a = campaign(PROFILES.active, 5);
  return { casual: c, smart: s, active: a, veteran: a[4], expo: +EXPO.toFixed(3), tw: +TW.toFixed(1) };
}
function assertions(R) {
  const ck = [];
  ck.push(['Казуал: 1-й забег стена w11–14', R.casual[0].wall >= 11 && R.casual[0].wall <= 14, R.casual[0].wall]);
  ck.push(['Казуал: волны 1–9 без стены', R.casual[0].wall > 9, R.casual[0].wall]);
  ck.push(['Стратег: забег 1 w16–20', R.smart[0].wall >= 16 && R.smart[0].wall <= 20, R.smart[0].wall]);
  ck.push(['Стратег: забег 2 w28–34', R.smart[1].wall >= 28 && R.smart[1].wall <= 34, R.smart[1].wall]);
  ck.push(['Реклама+кристаллы: +3…+6 волн к стратегу в каждом забеге', R.active.slice(0, 4).every((r, i) => r.wall - R.smart[i].wall >= 3 && r.wall - R.smart[i].wall <= 6), R.active.map((r, i) => r.wall - R.smart[i].wall).join(',')]);
  ck.push(['Ветеран (забег 5): стена w50–65', R.veteran.wall >= 50 && R.veteran.wall <= 65, R.veteran.wall]);
  return ck;
}
module.exports = { B, PROFILES, runOnce, campaign, all, assertions };
if (require.main === module) {
  const R = all();
  for (const k of ['casual', 'smart', 'active']) console.log(k.padEnd(8), R[k].map(r => 'з' + r.run + ':w' + r.wall).join(' '));
  console.log('veteran', R.veteran.wall, 'expo', R.expo, 'TW', R.tw);
  for (const [n, ok, v] of assertions(R)) console.log(ok ? 'OK ' : 'FAIL', n, v);
}
