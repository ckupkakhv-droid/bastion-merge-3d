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
export function bossHpMul(w: number): number { return w >= 10 ? 1.35 * 1.2 : w >= 5 ? 1.3 : 1; }
/** V15: обычные враги с 6-й волны плотнее ещё на ×1.25 → ×1.35 к V14 (плавный вход 5→7). */
export function hpExtra(w: number): number {
  if (w <= 5) return 1;
  if (w <= 7) return 1 + 0.25 * (w - 5) / 2;
  return 1.25 + 0.1 * Math.min(1, (w - 7) / 43);
}
/** V15: урон по воротам +30%, чемпионы бьют ещё сильнее. */
export const GATE_DMG = 1.3;
export const GATE_TICKS = 3, GATE_TICK_FRAC = 0.4;
export const CHAMP = { hp: 2.8, scale: 1.28, gate: 1.6, gold: 3 };
/** Сколько элитных чемпионов в волне: с 6-й, каждая 3-я волна. */
export function champCount(w: number): number { return w >= 6 && w % 3 === 0 ? Math.min(3, 1 + Math.floor((w - 6) / 12)) : 0; }
/** Золото за убийство и бонус волны: с 6-й волны плавно до ~0.75 от прежнего. */
export function goldTrim(w: number): number { return (w <= 5 ? 1 : 1 - 0.25 * Math.min(1, (w - 5) / 3)) * (w >= 5 ? 0.85 : 1); } // V15: ещё −15% с 5-й волны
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
export function dustForWave(w: number): number { return w < 10 ? 0 : Math.pow(w - 9, 1.45); } // V15: перерождение окупается уже с 10-й волны, раз стена теперь ближе

// ---------------- V16: дальность турелей под экран телефона + «вёдра» бонусов ----------------
/** Линии вступления в бой по оси Z (стена = 1.2, точка появления = −25). На 390×844: −8 ≈ 355 px, −11 ≈ 320 px, −14 ≈ 289 px — ниже верхнего HUD (~215 px). */
export const ENGAGE_Z = { close: -8, mid: -11, long: -14 } as const;
export type EngageClass = keyof typeof ENGAGE_Z;
/** Ни одна атака (пушка цитадели, метеоры, цепи, навыки) не бьёт выше этой линии. */
export const ENGAGE_MIN_Z = -14;
/** Враги появляются чуть ближе (≈ 244 px), чтобы не было пустой дороги. Камера по-прежнему кадрируется по SPAWN_Z. */
export const SPAWN_AT = -19;
export function engageClassOfKind(kind: string): EngageClass {
  if (kind === 'flame' || kind === 'shell' || kind === 'frost') return 'close';
  if (kind === 'rocket' || kind === 'rail' || kind === 'solar' || kind === 'nova' || kind === 'archon') return 'long';
  return 'mid';
}
/** Более короткая дистанция = меньше времени под огнём: HP волн 4+ мягко снижено. */
export const RANGE_HP = 0.68;
export function rangeHpMul(w: number): number { return w <= 3 ? 0.9 : RANGE_HP; }
/** Звёздная кузня: убывающая отдача вместо ×1.5 / ×1.4 за уровень. */
export function starDmgBonus(lv: number): number { return 0.5 * lv / (1 + 0.04 * lv); }
export function starGoldBonus(lv: number): number { return 0.4 * lv / (1 + 0.05 * lv); }
/** Мета-ведро: всё постоянное складывается, затем мягкий потолок после +300%. */
export function metaBucket(sum: number): number { return sum <= 3 ? 1 + sum : 4 + Math.pow(sum - 3, 0.75); }
/** Крит: потолок 65%, каждый лишний 1% шанса = +1.5% крит-урона. */
export const CRIT_CAP = 0.65, CRIT_OVERFLOW = 1.5;
export function critResolve(chance: number, mul: number): { chance: number; mul: number } {
  const ex = Math.max(0, chance - CRIT_CAP); return { chance: Math.min(CRIT_CAP, chance), mul: mul * (1 + CRIT_OVERFLOW * ex) };
}
/** Скорострельность: потолок ×3.2, излишек переходит в урон (80%). */
export const RATE_CAP = 3.2, RATE_OVERFLOW = 0.8;
export function rateResolve(mult: number): { rate: number; dmg: number } {
  return mult <= RATE_CAP ? { rate: mult, dmg: 1 } : { rate: RATE_CAP, dmg: 1 + RATE_OVERFLOW * (mult / RATE_CAP - 1) };
}
export const GOLDEN_MUL = 1.5;
export const BOSS_RANGE = 0.7;
