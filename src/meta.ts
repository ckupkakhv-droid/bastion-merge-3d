// Глобальная мета-прогрессия V3: территории, командир, сеты реликвий, Путь Бастиона, вехи перерождения.
import { RELICS, RELIC_SETS, RELIC_MAX, goldPerKill, type RelicId, type RelicSetId } from './config';
import { S } from './state';

// ---------- Карта мира ----------
export type TerritoryBonus = 'gold' | 'tile' | 'crit' | 'crystal' | 'speed';
export interface TerritoryDef { biome: number; name: string; icon: string; wave: number; bonus: TerritoryBonus; bonusText: string; color: string; }
export const TERRITORIES: TerritoryDef[] = [
  { biome: 0, name: 'Изумрудные рубежи', icon: '🌲', wave: 10, bonus: 'gold', bonusText: '+25% золота навсегда', color: '#3fd07a' },
  { biome: 1, name: 'Выжженные дюны', icon: '🏜️', wave: 20, bonus: 'tile', bonusText: '+1 бесплатная клетка сетки', color: '#e8b04a' },
  { biome: 2, name: 'Пепельный кратер', icon: '🌋', wave: 35, bonus: 'crit', bonusText: '+20% крит. урона', color: '#ff6a2a' },
  { biome: 3, name: 'Ледяной предел', icon: '🏔️', wave: 50, bonus: 'crystal', bonusText: '+25% кристаллов', color: '#7ad8ff' },
  { biome: 4, name: 'Звёздная бездна', icon: '🌌', wave: 70, bonus: 'speed', bonusText: '+15% скорострельности', color: '#c06aff' },
];
export function conquered(i: number): boolean { return S.conquered.includes(i); }
export function hasBonus(b: TerritoryBonus): boolean { return TERRITORIES.some((t, i) => t.bonus === b && conquered(i)); }
/** Новые завоевания по рекорду волны (цель — пройти волну). */
export function checkConquest(): TerritoryDef[] {
  const out: TerritoryDef[] = [];
  TERRITORIES.forEach((t, i) => {
    if (!conquered(i) && S.maxWave > t.wave) {
      if (!S.conquered.length) S.tributeAt = Date.now();
      S.conquered.push(i); out.push(t);
    }
  });
  return out;
}
export const TRIBUTE_CAP_H = 12;
export function tributeRate(): { gold: number; cry: number } {
  let gold = 0, cry = 0;
  const mul = (1 + 0.25 * node('tribute')) * (1 + 0.1 * (S.relics.sandglass || 0));
  TERRITORIES.forEach((t, i) => { if (conquered(i)) { gold += goldPerKill(Math.max(t.wave, S.maxWave)) * 90 * (1 + i * 0.5); cry += 0.6 * (i + 1); } });
  return { gold: gold * mul, cry: cry * mul };
}
export function tributePending(now = Date.now()): { gold: number; cry: number; hours: number } {
  if (!S.conquered.length) return { gold: 0, cry: 0, hours: 0 };
  const h = Math.min(TRIBUTE_CAP_H, Math.max(0, (now - S.tributeAt) / 3600000));
  const r = tributeRate();
  return { gold: r.gold * h, cry: Math.floor(r.cry * h), hours: h };
}

// ---------- Командир ----------
export function xpNeed(lvl: number): number { return Math.round(120 * Math.pow(1.3, lvl - 1)); }
export function cmdLevel(): { lvl: number; cur: number; need: number } {
  let lvl = 1, xp = S.cmdXp;
  while (xp >= xpNeed(lvl) && lvl < 200) { xp -= xpNeed(lvl); lvl++; }
  return { lvl, cur: xp, need: xpNeed(lvl) };
}
export function cmdSpent(): number { return Object.values(S.cmdNodes).reduce((a, b) => a + b, 0); }
export function cmdPoints(): number { return cmdLevel().lvl - 1 - cmdSpent(); }
export function addXp(n: number): boolean {
  const before = cmdLevel().lvl;
  S.cmdXp += n * (1 + 0.1 * (S.relics.sandglass || 0));
  return cmdLevel().lvl > before;
}
export interface CmdNode { id: string; name: string; icon: string; desc: string; max: number; }
export const CMD_BRANCHES: { id: string; name: string; icon: string; color: string; nodes: CmdNode[] }[] = [
  { id: 'assault', name: 'Штурм', icon: '🔥', color: '#ff7a3a', nodes: [
    { id: 'twin', name: 'Двуствольная пушка', icon: '💥', desc: '2-й светящийся ствол на пушке цитадели: двойной залп', max: 1 },
    { id: 'slayer', name: 'Убийца боссов', icon: '👑', desc: '+15% урона по боссам за ур.', max: 5 },
    { id: 'execute', name: 'Казнь', icon: '🗡️', desc: 'Враги ниже 4% HP за ур. рассыпаются (макс 12%)', max: 3 },
    { id: 'adrenal', name: 'Мастер ярости', icon: '😤', desc: 'АДРЕНАЛИН дольше на 2 с и сильнее на 10% за ур.', max: 3 },
  ] },
  { id: 'forge', name: 'Кузня', icon: '⚒️', color: '#5ae0ff', nodes: [
    { id: 'leap', name: 'Двойной скачок', icon: '⏫', desc: '3% за ур.: слияние прыгает на +2 уровня', max: 5 },
    { id: 'eco', name: 'Экономный призыв', icon: '🪙', desc: '−8% цены призыва за золото за ур.', max: 5 },
    { id: 'reinf', name: 'Подкрепление', icon: '🎖️', desc: 'Босс оставляет бесплатного юнита (+1 тир за ур.)', max: 3 },
    { id: 'synov', name: 'Разгон синергий', icon: '🔗', desc: '+15% силы соседских связок за ур.', max: 3 },
  ] },
  { id: 'empire', name: 'Империя', icon: '🏛️', color: '#ffd34a', nodes: [
    { id: 'tribute', name: 'Казна дани', icon: '💰', desc: '+25% дани территорий за ур.', max: 5 },
    { id: 'hyper', name: 'Гипер-слияние', icon: '♻️', desc: 'Авто-слияние на 15% быстрее за ур.', max: 3 },
    { id: 'fortune', name: 'Удача реликвий', icon: '🍀', desc: '+10% шанс реликвий и осколков за ур.', max: 5 },
    { id: 'adamp', name: 'Усилитель лояльности', icon: '📺', desc: 'Бонус за рекламу +50% за ур.', max: 3 },
  ] },
];
export function node(id: string): number { return S.cmdNodes[id] || 0; }
export function nodeDef(id: string): { b: typeof CMD_BRANCHES[number]; n: CmdNode; i: number } {
  for (const b of CMD_BRANCHES) { const i = b.nodes.findIndex(n => n.id === id); if (i >= 0) return { b, n: b.nodes[i], i }; }
  throw new Error('node ' + id);
}
export function nodeUnlocked(id: string): boolean { const { b, i } = nodeDef(id); return i === 0 || node(b.nodes[i - 1].id) > 0; }
export function buyNode(id: string): boolean {
  const { n } = nodeDef(id);
  if (cmdPoints() <= 0 || node(id) >= n.max || !nodeUnlocked(id)) return false;
  S.cmdNodes[id] = node(id) + 1; return true;
}

// ---------- Реликвии и сеты ----------
export function setActive(id: RelicSetId): boolean { return RELICS.filter(r => r.set === id).every(r => (S.relics[r.id] || 0) > 0); }
export function setProgress(id: RelicSetId): number { return RELICS.filter(r => r.set === id && (S.relics[r.id] || 0) > 0).length; }
export function relicUpCost(id: RelicId): number { return 3 + 2 * (S.relics[id] || 0); }
const SHARDS = { rare: 3, epic: 5, legendary: 8 };
/** Выдать реликвию: новая — ур. 1, дубликат — осколки. */
export function grantRelic(id: RelicId): { isNew: boolean; shards: number; setDone: RelicSetId | null } {
  const r = RELICS.find(x => x.id === id)!;
  if (!(S.relics[id] > 0)) {
    S.relics[id] = 1;
    const done = setActive(r.set) ? r.set : null;
    return { isNew: true, shards: 0, setDone: done };
  }
  const sh = Math.round(SHARDS[r.rarity] * (1 + 0.1 * node('fortune')));
  S.relicShards += sh;
  return { isNew: false, shards: sh, setDone: null };
}
export function upgradeRelic(id: RelicId): boolean {
  const lv = S.relics[id] || 0; const cost = relicUpCost(id);
  if (lv <= 0 || lv >= RELIC_MAX || S.relicShards < cost) return false;
  S.relicShards -= cost; S.relics[id] = lv + 1; return true;
}
export { RELIC_SETS };

// ---------- Путь Бастиона ----------
export type PassRewardType = 'cry' | 'shards' | 'mega' | 'dust' | 'chest' | 'skin';
export interface PassStep { t: PassRewardType; n: number; skin?: string; major?: boolean; }
export const SKINS: Record<string, { name: string; color: number; css: string }> = {
  emerald: { name: 'Изумрудный страж', color: 0x3affa0, css: '#3affa0' },
  fire: { name: 'Огненный бастион', color: 0xff6a2a, css: '#ff6a2a' },
  neon: { name: 'Неоновая цитадель', color: 0xff4fd8, css: '#ff4fd8' },
  cosmic: { name: 'Космический бастион', color: 0xb06aff, css: '#b06aff' },
};
export const PASS: PassStep[] = [
  { t: 'cry', n: 10 }, { t: 'shards', n: 4 }, { t: 'mega', n: 1 }, { t: 'dust', n: 3 }, { t: 'skin', n: 25, skin: 'emerald', major: true },
  { t: 'cry', n: 20 }, { t: 'shards', n: 6 }, { t: 'chest', n: 1 }, { t: 'mega', n: 1 }, { t: 'skin', n: 30, skin: 'fire', major: true },
  { t: 'cry', n: 30 }, { t: 'dust', n: 6 }, { t: 'shards', n: 10 }, { t: 'mega', n: 2 }, { t: 'chest', n: 2, major: true },
  { t: 'cry', n: 45 }, { t: 'dust', n: 10 }, { t: 'shards', n: 15 }, { t: 'mega', n: 2 }, { t: 'skin', n: 60, skin: 'neon', major: true },
];
export function passNeed(i: number): number { let s = 0; for (let k = 0; k <= i; k++) s += 100 + k * 40; return s; }
export function passReady(i: number): boolean { return S.passPts >= passNeed(i) && !S.passClaimed.includes(i); }
export function passClaimable(): number { return PASS.filter((_, i) => passReady(i)).length; }
export function passLabel(st: PassStep): string {
  switch (st.t) {
    case 'cry': return '💎 ' + st.n; case 'shards': return '🔷 ' + st.n + ' осколков'; case 'mega': return '🎟️ ' + st.n + ' мега-жетон' + (st.n > 1 ? 'а' : '');
    case 'dust': return '✨ ' + st.n; case 'chest': return '🧰 Сундук реликвий' + (st.n > 1 ? ' x' + st.n : ''); case 'skin': return '🎨 ' + SKINS[st.skin!].name + ' + 💎 ' + st.n;
  }
}
export function addPass(n: number) { S.passPts += n; }
export function rollRelicId(): RelicId {
  const r = Math.random();
  const pool = RELICS.filter(x => r < 0.6 ? x.rarity === 'rare' : r < 0.92 ? x.rarity === 'epic' : x.rarity === 'legendary');
  return pool[Math.floor(Math.random() * pool.length)].id;
}

// ---------- Вехи перерождения ----------
export const PRESTIGE_MILESTONES = [
  { p: 1, icon: '🏰', name: 'Золотая цитадель', desc: 'Золотая отделка + авто-призыв с 1-й волны' },
  { p: 2, icon: '🔷', name: 'Орбитальные пилоны', desc: '2 парящих кристалла бьют лазерами по врагам' },
  { p: 3, icon: '🃏', name: '4-я карта и «Бездна»', desc: 'Выбор из 4 перков · угроза Бездна (HP x4.5, награды x4)' },
  { p: 5, icon: '🌌', name: 'Вознесение', desc: 'Космическая аура + +1 тир призыва за каждое перерождение' },
];
export function pm(p: number): boolean { return S.prestiges >= p; }
