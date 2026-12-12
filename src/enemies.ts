// V11: бесконечная эволюция монстров — ранги, палитры, горящие глаза, матрёшки.
export const RANK_WAVES = 10;
export function rankOf(wave: number): number { return Math.max(0, Math.floor(wave / RANK_WAVES)); }
/** Плавный рост размера: 1.00 → 1.07 → 1.14 → 1.21 → 1.28 … потолок 1.34 (чтобы не вылезать за дорогу). */
export function rankScale(rank: number): number { return rank <= 0 ? 1 : Math.min(1.34, 1 + 0.07 * rank); }
/** Мягкий рост HP / золота по рангам поверх экспоненты волн. */
export function rankHpMul(wave: number): number { return 1 + 0.05 * (wave / RANK_WAVES); }
export function rankGoldMul(wave: number): number { return 1 + 0.07 * (wave / RANK_WAVES); }
/** Основной цвет тела по рангу: Природный → Багровый ветеран → Аметист бездны → Магма-обсидиан → Ледяной астрал → Солнечное золото. */
export const RANK_COLOR = [0xffffff, 0xff5a4a, 0xb070ff, 0x7a4a3c, 0x6ae0ff, 0xffd24a];
export const RANK_EYE = [0xffffff, 0xffb02a, 0xff4ad8, 0xff6a1a, 0xa0ffff, 0xfff4b0];
export const RANK_NAME = ['Природный', 'Багровый ветеран', 'Аметист бездны', 'Магма-обсидиан', 'Ледяной астрал', 'Солнечный апекс'];
/** Ранги 6+ циклически повторяют палитры 1–5 (эпохи Апекса) — с растущей яркостью глаз. */
export function rankIndex(rank: number): number { return rank <= 0 ? 0 : 1 + ((rank - 1) % 5); }
export function eyeIntensity(rank: number): number { return 1.7 + 0.32 * Math.min(rank, 9); }
/** Матрёшки: стадия → размер, HP, золото. */
export const STAGES: Record<number, { scale: number; hp: number; gold: number; name: string }> = {
  1: { scale: 0.55, hp: 0.22, gold: 0.35, name: 'Малая Матрёшка' },
  2: { scale: 0.78, hp: 0.35, gold: 0.5, name: 'Средняя Матрёшка' },
  3: { scale: 1.0, hp: 0.6, gold: 1.0, name: 'Большая Матрёшка' },
  4: { scale: 1.35, hp: 1.2, gold: 3.0, name: 'Мега-Матрёшка' },
};
