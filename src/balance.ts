// Баланс долгой игры: кривая сложности, броня, золото и кристаллы. Только чистые функции — удобно проверять расчётами.

const L = Math.log;
/** Опорные точки множителя HP относительно прежней кривой: волны 1–4 не трогаем, дальше плавный рост. */
const HP_ANCHORS: [number, number][] = [[4, 0], [10, L(1.55)], [15, L(2.3)], [25, L(3.8)], [50, L(3.8) + 25 * 0.04]];
export function hpDifficulty(w: number): number {
  if (w <= 4) return 1;
  for (let i = 1; i < HP_ANCHORS.length; i++) {
    const [w1, v1] = HP_ANCHORS[i];
    if (w <= w1) { const [w0, v0] = HP_ANCHORS[i - 1]; return Math.exp(v0 + (v1 - v0) * (w - w0) / (w1 - w0)); }
  }
  const [wl, vl] = HP_ANCHORS[HP_ANCHORS.length - 1];
  return Math.exp(vl + (w - wl) * 0.04);
}
/** Боссы с 10-й волны плотнее. */
export function bossHpMul(w: number): number { return w >= 10 ? 1.35 : 1; }
/** Золото за убийство и бонус волны: с 6-й волны плавно до ~0.75 от прежнего. */
export function goldTrim(w: number): number { return w <= 5 ? 1 : 1 - 0.25 * Math.min(1, (w - 5) / 3); }
/** Броня врагов: с 8-й волны растёт, и скачок на каждом новом ранге (10, 20, 30…). */
export function resistOf(w: number, elite = false): number {
  if (w < 8) return 0;
  return Math.min(0.6, 0.014 * (w - 7) + 0.035 * Math.floor(w / 10) + (elite ? 0.05 : 0));
}
/** Насколько броня пробивается: гибриды, золотые турели, лёд и разъедание лечат «стену». */
export function armorPierce(o: { hybrid: boolean; golden: boolean; noUnit: boolean; slowed: boolean; corroded: boolean }): number {
  let p = 1;
  if (o.hybrid) p *= 0.55;
  if (o.golden) p *= 0.75;
  if (o.noUnit) p *= 0.6;
  if (o.slowed) p *= 0.75;
  if (o.corroded) p *= 0.4;
  return p;
}
/** Темп и плотность волн с 10-й волны. */
export function enemyPace(w: number): number { return w >= 10 ? 1 + Math.min(0.2, 0.008 * (w - 9)) : 1; }
export function spawnGapMul(w: number): number { return w >= 10 ? Math.max(0.72, 1 - 0.012 * (w - 9)) : 1; }
export function waveCount(w: number): number { const c = Math.min(9 + Math.floor(w * 0.55), 30); return w >= 10 ? Math.min(34, Math.round(c * 1.08)) : c; }
/** Стоимости золота. */
export function upgradeCostCurve(id: string, base: number, growth: number, lv: number): number {
  if (id === 'grid' || id === 'spawnTier') return Math.ceil(base * Math.pow(growth, lv));
  return Math.ceil(base * Math.pow(growth * 0.93, Math.min(lv, 4)) * Math.pow(growth, Math.max(0, lv - 4)));
}
export function summonCostCurve(n: number, tierLv: number, eco: number): number {
  return Math.ceil(12 * Math.pow(1.12, Math.min(n, 12)) * Math.pow(1.17, Math.max(0, n - 12)) * Math.pow(1.7, tierLv) * Math.pow(0.92, eco));
}
/** Кристаллы. */
export function bossGems(wave: number, biome: number, difficulty: number, cryMul: number): number {
  return Math.max(1, Math.round((1 + wave / 14 + biome * 0.4 + difficulty * 1.5) * cryMul));
}
export function awakenCost(tier: number): number { return 18 + tier * 4; }
export const GEM_SURGE = 20, GEM_CRATE = 35, SURGE_SECONDS = 25;
/** Звёздная пыль за перерождение. */
export function dustForWave(w: number): number { return w < 15 ? 0 : Math.pow(w - 9, 1.45); }
