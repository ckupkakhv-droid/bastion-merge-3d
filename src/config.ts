// Игровые данные и баланс. Все числа здесь — их удобно подкручивать.
import { hpDifficulty, goldTrim, hpExtra, rangeHpMul } from './balance';

export type AttackKind =
  | 'bolt' | 'shell' | 'flame' | 'frost' | 'tesla' | 'rocket'
  | 'rail' | 'mortar' | 'solar' | 'mech' | 'nova' | 'archon';

export interface UnitDef {
  tier: number;
  name: string;
  short: string;
  icon: string;
  kind: AttackKind;
  color: number;      // основной цвет
  glow: number;       // свечение
  rate: number;       // выстрелов в секунду
  dmgMul: number;     // множитель урона внутри тира (компенсирует частоту)
  splash: number;     // радиус АоЕ
  knock: number;      // сила отброса
  desc: string;
}

export const UNITS: UnitDef[] = [
  { tier: 1, name: 'Бронзовый арбалет', short: 'Арбалет', icon: '🏹', kind: 'bolt', color: 0xc8843a, glow: 0xffc070, rate: 1.6, dmgMul: 1, splash: 0, knock: 1.2, desc: 'Быстрые болты' },
  { tier: 2, name: 'Двойная пушка', short: 'Пушка', icon: '💣', kind: 'shell', color: 0x5a6b7d, glow: 0xffa040, rate: 1.1, dmgMul: 1.1, splash: 1.4, knock: 2.2, desc: 'Сдвоенные снаряды по площади' },
  { tier: 3, name: 'Огнемётная башня', short: 'Огнемёт', icon: '🔥', kind: 'flame', color: 0xd2471f, glow: 0xff7a1a, rate: 1.0, dmgMul: 1.0, splash: 1.8, knock: 1.0, desc: 'Поджог: урон со временем' },
  { tier: 4, name: 'Ледяной кристалл', short: 'Лёд', icon: '❄️', kind: 'frost', color: 0x6fd4ff, glow: 0x9ff0ff, rate: 0.9, dmgMul: 1.1, splash: 1.5, knock: 0.8, desc: 'Замедляет и раскалывает' },
  { tier: 5, name: 'Тесла-катушка', short: 'Тесла', icon: '⚡', kind: 'tesla', color: 0x3c6cff, glow: 0x8fd0ff, rate: 0.9, dmgMul: 1.0, splash: 0, knock: 1.4, desc: 'Цепная молния по 3 врагам' },
  { tier: 6, name: 'Ракетная батарея', short: 'Ракеты', icon: '🚀', kind: 'rocket', color: 0x9b2f2f, glow: 0xff5a3a, rate: 0.55, dmgMul: 1.6, splash: 1.8, knock: 5.0, desc: 'Самонаводящийся залп' },
  { tier: 7, name: 'Плазменный рельсотрон', short: 'Рельса', icon: '🔮', kind: 'rail', color: 0xb62dff, glow: 0xff6bff, rate: 0.6, dmgMul: 1.4, splash: 0, knock: 3.0, desc: 'Луч пробивает всю линию' },
  { tier: 8, name: 'Грави-мортира', short: 'Грави', icon: '🌀', kind: 'mortar', color: 0x4b2a8a, glow: 0xa070ff, rate: 0.4, dmgMul: 2.4, splash: 3.2, knock: 7.0, desc: 'Воронка и мощный разлёт' },
  { tier: 9, name: 'Солнечный обелиск', short: 'Обелиск', icon: '☀️', kind: 'solar', color: 0xe8b537, glow: 0xffe27a, rate: 0.5, dmgMul: 2.0, splash: 2.4, knock: 4.0, desc: 'Орбитальный солнечный луч' },
  { tier: 10, name: 'Меха-титан', short: 'Титан', icon: '🤖', kind: 'mech', color: 0x7d8a99, glow: 0x5affc8, rate: 4.0, dmgMul: 0.32, splash: 0.6, knock: 1.6, desc: 'Автопушки и ракеты' },
  { tier: 11, name: 'Звёздный аннигилятор', short: 'Аннигилятор', icon: '💫', kind: 'nova', color: 0xe9f3ff, glow: 0x7ad8ff, rate: 0.45, dmgMul: 2.4, splash: 4.2, knock: 6.0, desc: 'Расширяющееся нова-кольцо' },
  { tier: 12, name: 'Квантовый архонт', short: 'Архонт', icon: '👑', kind: 'archon', color: 0xff4fd8, glow: 0xfff07a, rate: 0.8, dmgMul: 1.4, splash: 1.2, knock: 4.0, desc: 'Мульти-лучи, бесконечный рост' },
];

export function unitDef(tier: number): UnitDef {
  return UNITS[Math.min(tier, 12) - 1];
}

/** Базовый урон выстрела юнита тира t (до множителей). */
export function unitBaseDamage(tier: number): number {
  const d = unitDef(tier);
  return 5 * Math.pow(2.55, tier - 1) * d.dmgMul;
}

// --------- Синергии ---------
export interface SynergyDef { id: string; a: AttackKind; b: AttackKind; name: string; icon: string; desc: string; color: number; }
export const SYNERGIES: SynergyDef[] = [
  { id: 'cross', a: 'bolt', b: 'shell', name: 'Перекрёстный огонь', icon: '🎯', desc: '+20% скорострельность', color: 0xffc070 },
  { id: 'superc', a: 'frost', b: 'tesla', name: 'Сверхпроводимость', icon: '⚡', desc: '+25% шанс крита', color: 0x8fe8ff },
  { id: 'blast', a: 'flame', b: 'mortar', name: 'Взрывная волна', icon: '💥', desc: '+25% радиус', color: 0xff8a3a },
  { id: 'storm', a: 'rocket', b: 'mech', name: 'Ракетный шторм', icon: '🚀', desc: '+30% урон', color: 0xff5a3a },
  { id: 'focus', a: 'rail', b: 'solar', name: 'Фокус-луч', icon: '🔆', desc: '+30% урон', color: 0xffa0ff },
  { id: 'steam', a: 'flame', b: 'frost', name: 'Паровой взрыв', icon: '♨️', desc: '+20% урон', color: 0xffffff },
  { id: 'sing', a: 'nova', b: 'archon', name: 'Сингулярность', icon: '🕳️', desc: '+50% урон', color: 0xff7af0 },
];

// --------- Биомы ---------
export interface BiomeDef {
  name: string; fromWave: number; icon: string;
  skyTop: number; skyBottom: number; fog: number;
  ground: number; lane: number; accent: number;
  sun: number; sunI: number; hemiSky: number; hemiGround: number;
  prop: 'tree' | 'cactus' | 'lava' | 'ice' | 'crystal';
  monster: number[]; // палитра монстров
}
export const BIOMES: BiomeDef[] = [
  { name: 'Изумрудные рубежи', fromWave: 1, icon: '🌲', skyTop: 0x4fa8ff, skyBottom: 0xdaf4ff, fog: 0xbfe6ff, ground: 0x5fbf4a, lane: 0xc9a46a, accent: 0x2f8f3a, sun: 0xfff2d6, sunI: 3.0, hemiSky: 0xcfeaff, hemiGround: 0x4a7a30, prop: 'tree', monster: [0x7be04a, 0xb06cff, 0x4ac0ff] },
  { name: 'Выжженные дюны', fromWave: 11, icon: '🏜️', skyTop: 0xff9a4a, skyBottom: 0xffe2a8, fog: 0xffcf90, ground: 0xf2c47a, lane: 0xd39a5a, accent: 0xb5763a, sun: 0xffd9a0, sunI: 3.4, hemiSky: 0xffe0b0, hemiGround: 0xa86a30, prop: 'cactus', monster: [0xff8a3a, 0xd9c24a, 0x9a5a3a] },
  { name: 'Пепельный кратер', fromWave: 21, icon: '🌋', skyTop: 0x2a0a18, skyBottom: 0xff5a2a, fog: 0x7a2420, ground: 0x3a3034, lane: 0x4a3434, accent: 0xff5a1a, sun: 0xffa070, sunI: 2.5, hemiSky: 0xff8a5a, hemiGround: 0x2a1010, prop: 'lava', monster: [0xff4a2a, 0x2a2a2a, 0xffb02a] },
  { name: 'Ледяной предел', fromWave: 31, icon: '🏔️', skyTop: 0x3a8aff, skyBottom: 0xe2f6ff, fog: 0xcfeaff, ground: 0xf2f8ff, lane: 0xa8c8e8, accent: 0x7ac8ff, sun: 0xeaf6ff, sunI: 3.1, hemiSky: 0xd8f0ff, hemiGround: 0x8ab0d8, prop: 'ice', monster: [0x6ad8ff, 0x3a5aff, 0xffffff] },
  { name: 'Звёздная бездна', fromWave: 41, icon: '🌌', skyTop: 0x07041e, skyBottom: 0x7a3acf, fog: 0x24104e, ground: 0x2a2050, lane: 0x3a2a6a, accent: 0x8a4aff, sun: 0xe0c8ff, sunI: 2.4, hemiSky: 0xa080ff, hemiGround: 0x140830, prop: 'crystal', monster: [0xff4ad8, 0x4affe0, 0xfff04a] },
];
export function biomeIndexForWave(w: number): number {
  let idx = 0;
  for (let i = 0; i < BIOMES.length; i++) if (w >= BIOMES[i].fromWave) idx = i;
  return idx;
}

// --------- Монстры ---------
export type MonsterKind = 'slime' | 'brute' | 'golem' | 'flyer' | 'goblin' | 'boss' | 'shield' | 'shaman' | 'berserk' | 'titan' | 'matryoshka' | 'shellshed' | 'brood' | 'mite' | 'bomber' | 'blinker' | 'caster' | 'raider';
export interface MonsterDef { kind: MonsterKind; name: string; icon: string; hp: number; speed: number; mass: number; gold: number; dmg: number; size: number; fromWave: number; }
export const MONSTERS: Record<MonsterKind, MonsterDef> = {
  slime: { kind: 'slime', name: 'Слизень', icon: '🟢', hp: 1, speed: 1.6, mass: 1, gold: 1, dmg: 6, size: 0.55, fromWave: 1 },
  brute: { kind: 'brute', name: 'Рогатый громила', icon: '👹', hp: 2.6, speed: 1.25, mass: 2, gold: 2.2, dmg: 12, size: 0.75, fromWave: 3 },
  flyer: { kind: 'flyer', name: 'Летун', icon: '🦇', hp: 0.8, speed: 2.4, mass: 0.7, gold: 1.4, dmg: 8, size: 0.5, fromWave: 6 },
  golem: { kind: 'golem', name: 'Бронированный голем', icon: '🗿', hp: 6, speed: 0.8, mass: 5, gold: 4.5, dmg: 22, size: 0.95, fromWave: 8 },
  goblin: { kind: 'goblin', name: 'Золотой гоблин', icon: '💰', hp: 1.5, speed: 3.6, mass: 0.8, gold: 12, dmg: 0, size: 0.5, fromWave: 999 },
  shield: { kind: 'shield', name: 'Щитоносец', icon: '🛡️', hp: 2.0, speed: 1.15, mass: 2.2, gold: 2.4, dmg: 10, size: 0.7, fromWave: 3 },
  berserk: { kind: 'berserk', name: 'Берсерк', icon: '🔥', hp: 1.3, speed: 3.3, mass: 1, gold: 2, dmg: 11, size: 0.55, fromWave: 5 },
  shaman: { kind: 'shaman', name: 'Шаман-лекарь', icon: '🧙', hp: 1.6, speed: 1.0, mass: 1.2, gold: 3, dmg: 8, size: 0.6, fromWave: 7 },
  titan: { kind: 'titan', name: 'Бронированный титан', icon: '🦾', hp: 11, speed: 0.6, mass: 14, gold: 10, dmg: 32, size: 1.25, fromWave: 9 },
  matryoshka: { kind: 'matryoshka', name: 'Матрёшка', icon: '🪆', hp: 1, speed: 1.3, mass: 2, gold: 1.2, dmg: 9, size: 0.7, fromWave: 6 },
  shellshed: { kind: 'shellshed', name: 'Панцирник', icon: '🪲', hp: 3.4, speed: 1.0, mass: 5, gold: 4, dmg: 18, size: 0.85, fromWave: 9 },
  brood: { kind: 'brood', name: 'Матка роя', icon: '🕷️', hp: 3.0, speed: 0.85, mass: 4, gold: 5, dmg: 16, size: 0.9, fromWave: 13 },
  mite: { kind: 'mite', name: 'Клещ-малыш', icon: '🐜', hp: 0.25, speed: 3.4, mass: 0.4, gold: 0.4, dmg: 3, size: 0.32, fromWave: 999 },
  bomber: { kind: 'bomber', name: 'Подрывник', icon: '💣', hp: 2.2, speed: 1.9, mass: 1.6, gold: 2, dmg: 16, size: 0.6, fromWave: 8 },
  caster: { kind: 'caster', name: 'Рунный жрец', icon: '🔮', hp: 1.7, speed: 0.95, mass: 2, gold: 3.2, dmg: 12, size: 0.65, fromWave: 9 },
  raider: { kind: 'raider', name: 'Крылатый налётчик', icon: '🐲', hp: 1.5, speed: 3.0, mass: 0.9, gold: 2.6, dmg: 13, size: 0.7, fromWave: 11 },
  blinker: { kind: 'blinker', name: 'Мерцающий сталкер', icon: '🌀', hp: 1.7, speed: 1.15, mass: 2, gold: 2.6, dmg: 15, size: 0.6, fromWave: 12 },
  boss: { kind: 'boss', name: 'Босс', icon: '💀', hp: 40, speed: 0.55, mass: 25, gold: 40, dmg: 60, size: 1.9, fromWave: 5 },
};
export const BOSS_NAMES = ['Лесной Древень', 'Песчаный Колосс', 'Владыка Магмы', 'Ледяной Левиафан', 'Звёздный Пожиратель'];

export function monsterHp(wave: number): number {
  // плавная экспонента + лёгкое ускорение в поздней игре
  // V8: 1–4 — быстрый онбординг; 5–9 — плавный разгон (×1.2); 10+ — экспонента ×1.245/волна,
  // где Мега-ящик, Турбо, Колесо удачи и перки ощутимо спасают в «почти проигрыше».
  const onboard = wave <= 4 ? 0.62 + wave * 0.06 : 1;
  let hp = 8 * Math.pow(1.2, Math.min(wave, 9) - 1);
  if (wave > 9) hp *= Math.pow(1.245, wave - 9);
  return hp * onboard * (1 + wave * 0.012) * hpDifficulty(wave) * hpExtra(wave) * rangeHpMul(wave); // V16: короче дальность → HP ×0.8; V15: ×1.25→1.35 к V14; V14: волны 5+ заметно плотнее
}
export function goldPerKill(wave: number): number {
  return 2 * Math.pow(1.152, wave - 1) * (wave <= 4 ? 1.25 : 1) * goldTrim(wave); // V12: щедрый старт 1–4; V14: с 6-й волны ~0.75×
}

// --------- Апгрейды (золото) ---------
export type UpgradeId = 'spawnTier' | 'spawnSpeed' | 'grid' | 'damage' | 'crit' | 'hp' | 'gold';
export interface UpgradeDef { id: UpgradeId; name: string; icon: string; base: number; growth: number; max: number; }
export const UPGRADES: UpgradeDef[] = [
  { id: 'damage', name: 'Мощь залпа', icon: '⚔️', base: 15, growth: 1.52, max: 999 },
  { id: 'spawnSpeed', name: 'Скорость призыва', icon: '⏱️', base: 20, growth: 1.62, max: 25 },
  { id: 'grid', name: 'Новая клетка', icon: '🧱', base: 120, growth: 3.6, max: 6 },
  { id: 'spawnTier', name: 'Уровень призыва', icon: '⭐', base: 400, growth: 8, max: 9 },
  { id: 'crit', name: 'Шанс крита', icon: '🎯', base: 60, growth: 1.75, max: 20 },
  { id: 'hp', name: 'Стены бастиона', icon: '🛡️', base: 40, growth: 1.56, max: 999 },
  { id: 'gold', name: 'Добыча золота', icon: '🪙', base: 80, growth: 1.66, max: 999 },
];

// --------- Технологии (кристаллы) ---------
export type TechId = 'synergy' | 'blast' | 'luck' | 'skillOrbital' | 'skillStasis' | 'skillRush' | 'autoSpawn' | 'autoMerge' | 'autoCast' | 'mergeSpeed';
export interface TechDef { id: TechId; name: string; icon: string; desc: string; base: number; growth: number; max: number; fromWave: number; }
export const TECHS: TechDef[] = [
  { id: 'autoSpawn', name: 'Авто-призыв', icon: '🤖', desc: 'Призывает сам, когда есть заряд', base: 5, growth: 1, max: 1, fromWave: 5 },
  { id: 'skillOrbital', name: 'Орбитальный удар', icon: '☄️', desc: 'Навык: удар с орбиты по всем', base: 6, growth: 1.8, max: 10, fromWave: 5 },
  { id: 'synergy', name: 'Сила синергий', icon: '🔗', desc: '+20% к бонусам связок', base: 4, growth: 1.6, max: 15, fromWave: 5 },
  { id: 'autoMerge', name: 'Авто-слияние', icon: '♻️', desc: 'Сливает пары автоматически', base: 15, growth: 1, max: 1, fromWave: 7 },
  { id: 'mergeSpeed', name: 'Темп слияния', icon: '⏩', desc: 'Авто-слияние чаще', base: 6, growth: 1.7, max: 8, fromWave: 7 },
  { id: 'skillStasis', name: 'Ледяной стазис', icon: '🧊', desc: 'Навык: заморозка волны', base: 10, growth: 1.8, max: 10, fromWave: 10 },
  { id: 'blast', name: 'Сила разлёта', icon: '💥', desc: '+15% отброс и урон по площади', base: 5, growth: 1.6, max: 15, fromWave: 8 },
  { id: 'luck', name: 'Удача трофеев', icon: '🍀', desc: '+шанс реликвий из сундуков', base: 8, growth: 1.7, max: 10, fromWave: 10 },
  { id: 'skillRush', name: 'Золотая лихорадка', icon: '🤑', desc: 'Навык: x3 золото на 15 с', base: 12, growth: 1.8, max: 10, fromWave: 12 },
  { id: 'autoCast', name: 'Авто-навыки', icon: '🧠', desc: 'Навыки срабатывают сами', base: 30, growth: 1, max: 1, fromWave: 15 },
];

// --------- Реликвии ---------
export type RelicId = 'volcano' | 'magma' | 'magnet' | 'crown' | 'storm' | 'thunder' | 'chronos' | 'compass' | 'sandglass';
export type RelicSetId = 'vulcan' | 'storm' | 'chronos';
export interface RelicDef { id: RelicId; name: string; icon: string; rarity: 'rare' | 'epic' | 'legendary'; desc: string; per: number; set: RelicSetId; }
export const RELICS: RelicDef[] = [
  { id: 'volcano', name: 'Сердце вулкана', icon: '❤️‍🔥', rarity: 'rare', desc: '+10% урона за уровень', per: 0.10, set: 'vulcan' },
  { id: 'magma', name: 'Магмовый молот', icon: '🔨', rarity: 'epic', desc: '+8% урона по площади и отброса', per: 0.08, set: 'vulcan' },
  { id: 'magnet', name: 'Магнит душ', icon: '🧲', rarity: 'rare', desc: '+12% золота за уровень', per: 0.12, set: 'vulcan' },
  { id: 'crown', name: 'Корона крита', icon: '👑', rarity: 'epic', desc: '+15% крит. урона за уровень', per: 0.15, set: 'storm' },
  { id: 'storm', name: 'Око бури', icon: '🌩️', rarity: 'rare', desc: '+1.5% шанс крита за уровень', per: 0.015, set: 'storm' },
  { id: 'thunder', name: 'Громовой рог', icon: '📯', rarity: 'legendary', desc: '+5% скорострельности за уровень', per: 0.05, set: 'storm' },
  { id: 'chronos', name: 'Часы Хроноса', icon: '⏳', rarity: 'epic', desc: '+6% скорость призыва за уровень', per: 0.06, set: 'chronos' },
  { id: 'compass', name: 'Звёздный компас', icon: '🧭', rarity: 'legendary', desc: '+8% звёздной пыли за уровень', per: 0.08, set: 'chronos' },
  { id: 'sandglass', name: 'Песок вечности', icon: '⌛', rarity: 'rare', desc: '+10% опыта командира и дани', per: 0.10, set: 'chronos' },
];
export const RELIC_SETS: { id: RelicSetId; name: string; icon: string; bonus: string; desc: string; color: string }[] = [
  { id: 'vulcan', name: 'Сет Вулкана', icon: '🌋', bonus: 'Вулканический импульс', desc: 'Каждые 8 с бастион выпускает огненную волну: поджог и отброс', color: '#ff6a2a' },
  { id: 'storm', name: 'Сет Бури', icon: '⛈️', bonus: 'Небесная гроза', desc: 'Каждая 6-я атака вызывает цепную молнию по 3 врагам', color: '#5ae0ff' },
  { id: 'chronos', name: 'Сет Хроноса', icon: '🕰️', bonus: 'Искажение времени', desc: '+20% скорость атаки и призыва, враги на 15% медленнее', color: '#c08aff' },
];
export const RELIC_MAX = 10;

// --------- Звёздная кузня (престиж) ---------
export type TalentId = 'startTier' | 'permMerge' | 'starDmg' | 'starGold' | 'aura';
export interface TalentDef { id: TalentId; name: string; icon: string; desc: string; base: number; growth: number; max: number; }
export const TALENTS: TalentDef[] = [
  { id: 'starDmg', name: 'Звёздная ярость', icon: '🌟', desc: '+урон (каждый уровень чуть меньше, ур.10 ≈ +360%)', base: 1, growth: 1.8, max: 99 },
  { id: 'starGold', name: 'Звёздная казна', icon: '💎', desc: '+золото (каждый уровень чуть меньше, ур.10 ≈ +270%)', base: 1, growth: 1.8, max: 99 },
  { id: 'startTier', name: 'Старт выше', icon: '⏫', desc: '+1 уровень призыва навсегда', base: 3, growth: 2.5, max: 6 },
  { id: 'permMerge', name: 'Вечное слияние', icon: '♾️', desc: 'Авто-слияние с первой волны', base: 5, growth: 1, max: 1 },
  { id: 'aura', name: 'Золотая цитадель', icon: '🏰', desc: 'Золотая аура: +25% всё', base: 12, growth: 1, max: 1 },
];

export const DIFFICULTIES: { id: number; name: string; icon: string; hp: number; reward: number; unlock: number; prestige?: number }[] = [
  { id: 0, name: 'Обычный', icon: '🟢', hp: 1, reward: 1, unlock: 0 },
  { id: 1, name: 'Ветеран', icon: '🟠', hp: 1.8, reward: 1.5, unlock: 10 },
  { id: 2, name: 'Кошмар', icon: '🔴', hp: 3, reward: 2.5, unlock: 20 },
  { id: 3, name: 'Бездна', icon: '🟣', hp: 4.5, reward: 4, unlock: 0, prestige: 3 },
];

export const PRESTIGE_WAVE = 15;

// --------- Квесты ---------
export type QuestStat = 'kills' | 'merges' | 'spawns' | 'bosses' | 'ads' | 'skills' | 'taps' | 'waves';
export interface QuestTpl { stat: QuestStat; text: string; goal: number; reward: number; icon: string; }
export const QUEST_POOL: QuestTpl[] = [
  { stat: 'kills', text: 'Победи монстров', goal: 150, reward: 4, icon: '💀' },
  { stat: 'merges', text: 'Сделай слияний', goal: 40, reward: 4, icon: '♻️' },
  { stat: 'spawns', text: 'Призови юнитов', goal: 60, reward: 3, icon: '✨' },
  { stat: 'bosses', text: 'Победи боссов', goal: 2, reward: 6, icon: '👑' },
  { stat: 'ads', text: 'Получи бонус за рекламу', goal: 1, reward: 4, icon: '📺' },
  { stat: 'skills', text: 'Используй навыки', goal: 5, reward: 4, icon: '☄️' },
  { stat: 'taps', text: 'Нанеси удары пальцем', goal: 100, reward: 3, icon: '👆' },
  { stat: 'waves', text: 'Пройди волн', goal: 8, reward: 5, icon: '🌊' },
];

// --------- Достижения ---------
export interface AchDef { id: string; stat: string; name: string; icon: string; tiers: number[]; reward: number; }
export const ACHIEVEMENTS: AchDef[] = [
  { id: 'kills', stat: 'kills', name: 'Истребитель', icon: '💀', tiers: [50, 500, 5000, 50000, 500000], reward: 5 },
  { id: 'merges', stat: 'merges', name: 'Мастер слияния', icon: '♻️', tiers: [10, 100, 1000, 10000], reward: 5 },
  { id: 'tier', stat: 'maxTier', name: 'Арсенал', icon: '⭐', tiers: [4, 7, 10, 12, 15], reward: 8 },
  { id: 'wave', stat: 'maxWave', name: 'Покоритель волн', icon: '🌊', tiers: [10, 25, 50, 75, 100], reward: 8 },
  { id: 'bosses', stat: 'bosses', name: 'Убийца боссов', icon: '👑', tiers: [1, 10, 50, 200], reward: 6 },
  { id: 'ads', stat: 'ads', name: 'Спонсор бастиона', icon: '📺', tiers: [1, 10, 50], reward: 5 },
  { id: 'prestige', stat: 'prestiges', name: 'Перерождённый', icon: '🌟', tiers: [1, 5, 20], reward: 15 },
  { id: 'taps', stat: 'taps', name: 'Быстрые пальцы', icon: '👆', tiers: [100, 1000, 10000], reward: 4 },
];

export const AD_LOYALTY_STEP = 3; // реклам до следующего бонуса
