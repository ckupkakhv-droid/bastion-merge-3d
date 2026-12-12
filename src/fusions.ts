// V5: Скрещивание (кросс-слияние) турелей разных архетипов → 32 гибрида.
import type { AttackKind } from './config';
import { unitDef } from './config';
import type { MatKey } from './scene/turretMaterials';

export type Arch = 'kinetic' | 'explosive' | 'pyro' | 'cryo' | 'volt' | 'plasma' | 'void' | 'solar';
export const ARCH_LIST: Arch[] = ['kinetic', 'explosive', 'pyro', 'cryo', 'volt', 'plasma', 'void', 'solar'];
export const ARCH: Record<Arch, { name: string; icon: string; color: number; kind: AttackKind; mat: MatKey }> = {
  kinetic: { name: 'Кинетика', icon: '🎯', color: 0xffc070, kind: 'bolt', mat: 'gunmetal' },
  explosive: { name: 'Взрывчатка', icon: '💣', color: 0xff8a3a, kind: 'shell', mat: 'bronze' },
  pyro: { name: 'Пламя', icon: '🔥', color: 0xff5a1a, kind: 'flame', mat: 'magma' },
  cryo: { name: 'Лёд', icon: '❄️', color: 0x8fe8ff, kind: 'frost', mat: 'frost' },
  volt: { name: 'Молния', icon: '⚡', color: 0x7ad0ff, kind: 'tesla', mat: 'volt' },
  plasma: { name: 'Плазма', icon: '🔮', color: 0xff6bff, kind: 'rail', mat: 'plasma' },
  void: { name: 'Пустота', icon: '🌀', color: 0xa070ff, kind: 'mortar', mat: 'void' },
  solar: { name: 'Свет', icon: '☀️', color: 0xffe27a, kind: 'solar', mat: 'solar' },
};
const KIND_ARCH: Record<AttackKind, Arch> = {
  bolt: 'kinetic', mech: 'kinetic', shell: 'explosive', rocket: 'explosive', flame: 'pyro', frost: 'cryo',
  tesla: 'volt', rail: 'plasma', archon: 'plasma', mortar: 'void', solar: 'solar', nova: 'solar',
};
export function archOfTier(tier: number): Arch { return KIND_ARCH[unitDef(tier).kind]; }

/** Стиль атаки гибрида: определяет поведение и профиль эффектов. */
export type HStyle = 'shrapnel' | 'ricochet' | 'cluster' | 'meteor' | 'homing' | 'cone' | 'chain' | 'beam' | 'nova' | 'puddle' | 'gravity' | 'orbital';
export const STYLE_LABEL: Record<HStyle, string> = {
  shrapnel: 'Шквал', ricochet: 'Рикошет', cluster: 'Кассета', meteor: 'Метеор', homing: 'Рой ракет', cone: 'Конус',
  chain: 'Цепь', beam: 'Луч', nova: 'Нова', puddle: 'Лужа', gravity: 'Гравитация', orbital: 'Орбита',
};

export interface HybridDef {
  id: string; name: string; icon: string;
  archA: Arch; archB: Arch;            // для легендарных — главные стихии родителей
  parents?: [string, string];          // легендарный рецепт: два гибрида
  legendary?: boolean;
  mat: MatKey; accent: MatKey;          // материал брони и акцентных деталей
  style: HStyle; c1: number; c2: number; // цвета эффекта
  rate: number; dmg: number;            // выстрелов/с, множитель урона выстрела
  splash?: number; slow?: number; burn?: number; chain?: number; pierce?: boolean; shred?: number; crit?: number; pull?: number; count?: number;
  desc: string;
  // V9: тройной синтез
  triple?: Arch[]; accent2?: MatKey; c3?: number; formula?: string;
}

const H = (id: string, name: string, icon: string, archA: Arch, archB: Arch, mat: MatKey, accent: MatKey, style: HStyle, c1: number, c2: number, rate: number, dmg: number, desc: string, o: Partial<HybridDef> = {}): HybridDef =>
  ({ id, name, icon, archA, archB, mat, accent, style, c1, c2, rate, dmg, desc, ...o });

export const HYBRIDS: HybridDef[] = [
  // ——— 28 пар архетипов ———
  H('shrapnel', 'Шрапнельная гаубица', '💥', 'kinetic', 'explosive', 'bronze', 'gunmetal', 'cluster', 0xffb040, 0xffe0a0, 0.8, 2.4, 'Снаряд рвётся кассетой из 5 осколочных бомб', { splash: 1.6, count: 5 }),
  H('incend', 'Зажигательный пулемёт', '🔥', 'kinetic', 'pyro', 'gunmetal', 'magma', 'shrapnel', 0xff7a1a, 0xffd080, 3.2, 0.62, 'Очереди трассеров поджигают врагов', { burn: 0.5, count: 2 }),
  H('cryosnipe', 'Крио-снайпер', '🎯', 'kinetic', 'cryo', 'gunmetal', 'frost', 'beam', 0x8fe8ff, 0xffffff, 0.55, 3.6, 'Пробивающий ледяной выстрел, замораживает линию', { pierce: true, slow: 2.5, crit: 0.15 }),
  H('stormgun', 'Грозовой пулемёт', '⚡', 'kinetic', 'volt', 'gunmetal', 'volt', 'ricochet', 0x7ad0ff, 0xffffff, 2.6, 0.75, 'Пули-разряды рикошетят по 3 целям', { chain: 3 }),
  H('plasgat', 'Плазменный гатлинг', '🔮', 'kinetic', 'plasma', 'plasma', 'gunmetal', 'shrapnel', 0xff6bff, 0xffc0ff, 3.6, 0.55, 'Ливень плазмы плавит броню', { shred: 0.2, count: 3 }),
  H('voidshot', 'Пустотный стрелок', '🕳️', 'kinetic', 'void', 'void', 'gunmetal', 'ricochet', 0xa070ff, 0xff8af0, 1.6, 1.25, 'Пустотные болты прошивают и прыгают дальше', { chain: 4, shred: 0.15 }),
  H('sunbow', 'Солнечный арбалет', '🏹', 'kinetic', 'solar', 'solar', 'bronze', 'ricochet', 0xffe27a, 0xffffff, 1.8, 1.1, 'Лучистые стрелы рикошетят и ослепляют', { chain: 3, crit: 0.2 }),
  H('napalm', 'Напалмовая мортира', '🌋', 'explosive', 'pyro', 'magma', 'bronze', 'meteor', 0xff6a1a, 0xffd04a, 0.5, 4.2, 'Огненный метеор и озеро лавы', { splash: 2.2, burn: 0.6 }),
  H('cryobomb', 'Криобомба', '🧊', 'explosive', 'cryo', 'frost', 'bronze', 'cluster', 0x9ff0ff, 0xffffff, 0.75, 2.6, 'Ледяная кассета: 5 осколков замораживают толпу', { splash: 1.7, slow: 2.5, count: 5 }),
  H('emp', 'ЭМИ-ракеты', '🚀', 'explosive', 'volt', 'volt', 'gunmetal', 'homing', 0x7ad0ff, 0xffffff, 0.7, 2.7, 'Рой ракет, каждый взрыв — цепная молния', { splash: 1.4, chain: 2, count: 4 }),
  H('plashow', 'Плазменная гаубица', '☄️', 'explosive', 'plasma', 'plasma', 'bronze', 'meteor', 0xff6bff, 0xffffff, 0.5, 4.4, 'Плазменный снаряд прожигает землю', { splash: 2.4, shred: 0.25 }),
  H('gravbomb', 'Гравибомба', '🌀', 'explosive', 'void', 'void', 'bronze', 'gravity', 0xa070ff, 0xffffff, 0.45, 4.6, 'Сингулярность стягивает толпу и взрывается', { splash: 2.6, pull: 0.6 }),
  H('supernova', 'Сверхновая', '🌟', 'explosive', 'solar', 'solar', 'bronze', 'nova', 0xffe27a, 0xff8a3a, 0.5, 4.2, 'Звёздный взрыв огромного радиуса', { splash: 3.4 }),
  H('thermo', 'Термошок', '♨️', 'pyro', 'cryo', 'frost', 'magma', 'cone', 0xff7a1a, 0x9ff0ff, 1.3, 1.7, 'Огонь и лёд по очереди: паровой взрыв ×2 урона', { burn: 0.4, slow: 1.5, splash: 2.2 }),
  H('arcfire', 'Плазменная дуга', '🔆', 'pyro', 'volt', 'volt', 'magma', 'chain', 0xff9a3a, 0x7ad0ff, 1.0, 2.0, 'Огненная молния поджигает всю цепь', { chain: 5, burn: 0.4 }),
  H('volcano', 'Вулканический лазер', '🌋', 'pyro', 'plasma', 'magma', 'plasma', 'beam', 0xff5a1a, 0xfff0a0, 0.7, 3.0, 'Раскалённый луч прожигает линию и поджигает', { pierce: true, burn: 0.5 }),
  H('plague', 'Чумной огонь', '☣️', 'pyro', 'void', 'toxic', 'void', 'puddle', 0x5aff7a, 0xc0ff60, 0.6, 2.0, 'Ядовитое пламя: лужа отравы с уроном', { splash: 2.0, burn: 0.8, shred: 0.15 }),
  H('sunforge', 'Солнечный горн', '🔥', 'pyro', 'solar', 'solar', 'magma', 'orbital', 0xff8a3a, 0xffe27a, 0.55, 3.8, 'Орбитальный столб огня с неба', { splash: 2.4, burn: 0.5 }),
  H('superc', 'Сверхпроводник', '🧲', 'cryo', 'volt', 'frost', 'volt', 'chain', 0x9ff0ff, 0xffffff, 1.0, 1.9, 'Ледяная молния: цепь замораживает', { chain: 5, slow: 2 }),
  H('cryolaser', 'Криолазер', '💠', 'cryo', 'plasma', 'frost', 'plasma', 'beam', 0x9ff0ff, 0xff9aff, 0.75, 2.8, 'Луч абсолютного холода по линии', { pierce: true, slow: 3, crit: 0.1 }),
  H('zero', 'Абсолютный ноль', '🥶', 'cryo', 'void', 'void', 'frost', 'gravity', 0x9ff0ff, 0xa070ff, 0.5, 3.6, 'Ледяная воронка: стягивает и замораживает', { splash: 2.4, slow: 3, pull: 0.5 }),
  H('aurora', 'Северное сияние', '🌌', 'cryo', 'solar', 'frost', 'solar', 'orbital', 0x7affc8, 0xbff4ff, 0.6, 3.2, 'Колонна сияния с неба: урон и заморозка', { splash: 2.2, slow: 2.5 }),
  H('ion', 'Ионный разрядник', '⚛️', 'volt', 'plasma', 'plasma', 'volt', 'beam', 0x7ad0ff, 0xff6bff, 0.8, 2.6, 'Ионный луч пробивает и бьёт цепью', { pierce: true, chain: 2 }),
  H('voidstorm', 'Пустотная буря', '🌩️', 'volt', 'void', 'void', 'volt', 'gravity', 0xa070ff, 0x7ad0ff, 0.5, 3.6, 'Чёрная воронка, бьющая молниями', { splash: 2.4, chain: 4, pull: 0.5 }),
  H('thundersun', 'Громовое солнце', '⛈️', 'volt', 'solar', 'solar', 'volt', 'nova', 0xffe27a, 0x7ad0ff, 0.6, 3.2, 'Солнечная нова с ветвящимися молниями', { splash: 2.8, chain: 3 }),
  H('acidcore', 'Кислотный реактор', '🧪', 'plasma', 'void', 'toxic', 'plasma', 'puddle', 0x7aff4a, 0xff6bff, 0.55, 2.4, 'Кислотные лужи разъедают броню', { splash: 2.2, burn: 0.6, shred: 0.3 }),
  H('prism', 'Призматический луч', '🌈', 'plasma', 'solar', 'solar', 'plasma', 'beam', 0xffffff, 0xff6bff, 0.75, 2.9, 'Радужный луч расщепляется на 3 цели', { pierce: true, count: 3, crit: 0.15 }),
  H('eclipse', 'Затмение', '🌑', 'void', 'solar', 'void', 'solar', 'orbital', 0xa070ff, 0xffe27a, 0.5, 4.0, 'Чёрное солнце обрушивается с орбиты', { splash: 2.6, shred: 0.2, pull: 0.3 }),
  // ——— 4 легендарных пробуждения: гибрид + гибрид ———
  H('armageddon', 'Армагеддон', '☄️', 'pyro', 'void', 'magma', 'void', 'meteor', 0xff4a1a, 0xa070ff, 0.6, 5.5, 'Дождь из 3 метеоров, лава и воронки', { splash: 2.6, burn: 0.8, count: 3, pull: 0.3, legendary: true, parents: ['thermo', 'voidstorm'] }),
  H('zeus', 'Громовержец', '🔱', 'volt', 'solar', 'volt', 'solar', 'chain', 0xbff4ff, 0xffe27a, 1.1, 3.4, 'Небесные молнии бьют 8 целей сразу', { chain: 8, splash: 1.2, crit: 0.2, legendary: true, parents: ['stormgun', 'supernova'] }),
  H('starforge', 'Звёздная кузня', '✨', 'plasma', 'pyro', 'solar', 'magma', 'beam', 0xfff0a0, 0xff5a1a, 0.9, 4.6, 'Веер из 5 пробивающих звёздных лучей', { pierce: true, count: 5, burn: 0.5, legendary: true, parents: ['volcano', 'prism'] }),
  H('quantumcold', 'Квантовый холод', '❄️', 'cryo', 'plasma', 'frost', 'void', 'nova', 0xbff4ff, 0xff6bff, 0.55, 5.0, 'Нова-стазис: заморозка и разлом брони', { splash: 3.6, slow: 4, shred: 0.35, legendary: true, parents: ['zero', 'ion'] }),
];
export const HYBRID_BY_ID: Record<string, HybridDef> = Object.fromEntries(HYBRIDS.map(h => [h.id, h]));
export function hybridById(id: string | undefined | null): HybridDef | null { return id ? HYBRID_BY_ID[id] || null : null; }

/** Модель-основа гибрида: корпус по архетипу A. */
export function hybridKind(h: HybridDef): AttackKind { return ARCH[h.archA].kind; }

/** Рецепт для двух юнитов (tier + hybridId). null — скрещивание невозможно. */
export function crossRecipe(ta: number, ha: string, tb: number, hb: string): HybridDef | null {
  if (ta > 12 || tb > 12 || Math.abs(ta - tb) > 2) return null;
  if (ha && hb) {
    if (ha === hb) return null;
    return HYBRIDS.find(h => h.parents && ((h.parents[0] === ha && h.parents[1] === hb) || (h.parents[0] === hb && h.parents[1] === ha))) || null;
  }
  if (ha || hb) return null;
  const a = archOfTier(ta), b = archOfTier(tb);
  if (a === b) return null;
  return HYBRIDS.find(h => !h.legendary && ((h.archA === a && h.archB === b) || (h.archA === b && h.archB === a))) || null;
}
export function crossTier(ta: number, tb: number): number { return Math.min(12, Math.max(ta, tb) + 1); }
/** Все архетипы, участвующие в гибриде (для навесного оборудования модели). */
export function hybridArchs(h: HybridDef): Arch[] {
  if (h.triple) return [...new Set(h.triple)];
  if (!h.parents) return [h.archA, h.archB];
  const s = new Set<Arch>(); for (const p of h.parents) { const ph = HYBRID_BY_ID[p]; if (ph) { s.add(ph.archA); s.add(ph.archB); } }
  return [...s];
}

// ================= V9: ТРОЙНОЙ СИНТЕЗ — 20 эксклюзивных турелей =================
// Только через слияние трёх соседних турелей (мультимножество из 3 стихий, порядок не важен).
// ☠️ «кислотные» рецепты используют стихию Плазмы 🔮 в токсичной оболочке, 🏹 — Кинетика 🎯.
export function tripleFormula(t: Arch[]): string {
  const cnt = new Map<Arch, number>(); for (const a of t) cnt.set(a, (cnt.get(a) || 0) + 1);
  const e = [...cnt.entries()].sort((x, y) => y[1] - x[1]);
  if (e.length === 3) return e.map(([a]) => ARCH[a].icon).join(' + ');
  return e.map(([a, n]) => n + ARCH[a].icon).join(' + ');
}
const T3 = (id: string, name: string, icon: string, triple: Arch[], mat: MatKey, accent: MatKey, accent2: MatKey, style: HStyle, c1: number, c2: number, c3: number, rate: number, dmg: number, desc: string, o: Partial<HybridDef> = {}): HybridDef =>
  ({ id, name, icon, archA: triple[0], archB: triple.find(a => a !== triple[0]) || triple[0], triple, mat, accent, accent2, style, c1, c2, c3, rate, dmg, desc, formula: tripleFormula(triple), ...o });
export const TRIPLES: HybridDef[] = [
  // ——— 10 доминантных 2×A + 1×B ———
  T3('plasmogrom', 'Плазмогром', '🌩️', ['pyro', 'pyro', 'volt'], 'magma', 'volt', 'magma', 'chain', 0xff7a2a, 0x9fe0ff, 0xffffff, 1.1, 3.0, 'Перегретые плазменные дуги по 6 целям + огненная шок-нова', { chain: 6, burn: 0.6, splash: 1.6 }),
  T3('steamcat', 'Паровой Катаклизм', '♨️', ['cryo', 'cryo', 'pyro'], 'frost', 'magma', 'gunmetal', 'nova', 0xeaf8ff, 0xff7a1a, 0x9ff0ff, 0.6, 4.6, 'Обжигающий паровой взрыв и термический раскол брони', { splash: 3.0, slow: 2.5, burn: 0.4, shred: 0.2 }),
  T3('supercond', 'Абсолютный Сверхпроводник', '🧲', ['volt', 'volt', 'cryo'], 'volt', 'frost', 'gunmetal', 'chain', 0x9fe8ff, 0xffffff, 0x7ad0ff, 1.4, 2.6, 'Сверхбыстрая криогенная рельс-цепь: 7 целей и заморозка', { chain: 7, slow: 2.5, crit: 0.15 }),
  T3('thermobar', 'Термобарический Титан', '💥', ['explosive', 'explosive', 'pyro'], 'bronze', 'magma', 'gunmetal', 'meteor', 0xff8a1a, 0xffe080, 0xff3a1a, 0.5, 6.0, 'Объёмно-детонирующий огненный шторм и гигантская ударная волна', { splash: 3.4, burn: 0.7, count: 2 }),
  T3('plaguesiege', 'Чумной Осадник', '☣️', ['plasma', 'plasma', 'explosive'], 'toxic', 'bronze', 'plasma', 'puddle', 0x7aff4a, 0xc0ff60, 0xff6bff, 0.75, 3.4, 'Кассетный залп кислотных мин: 3 бурлящие ядовитые зоны', { splash: 2.6, burn: 0.8, shred: 0.3, count: 3 }),
  T3('gaussvulcan', 'Гаусс-Вулкан', '🔩', ['kinetic', 'kinetic', 'volt'], 'gunmetal', 'volt', 'bronze', 'ricochet', 0x7ad0ff, 0xffffff, 0xffc070, 3.2, 1.0, 'Трёхствольный роторный рельсотрон: пробивные электро-пули', { chain: 3, count: 3, pierce: true }),
  T3('helios', 'Гелиос-Испепелитель', '🔆', ['solar', 'solar', 'pyro'], 'solar', 'magma', 'solar', 'beam', 0xffe27a, 0xff6a1a, 0xffffff, 0.9, 4.2, 'Сдвоенный солнечно-огненный луч выжигает землю', { pierce: true, count: 2, burn: 0.7 }),
  T3('quasar', 'Квазарная Буря', '🌀', ['void', 'void', 'volt'], 'void', 'volt', 'void', 'gravity', 0xa070ff, 0x7ad0ff, 0xffffff, 0.55, 5.2, 'Гравитационный вихрь стягивает толпу и бьёт дугами', { splash: 2.8, chain: 5, pull: 0.7 }),
  T3('permafrost', 'Вечная Мерзлота', '🧊', ['cryo', 'cryo', 'plasma'], 'frost', 'toxic', 'frost', 'nova', 0x9ff0ff, 0x7aff4a, 0xffffff, 0.6, 4.4, 'Волна ядовитых ледяных шипов: заморозка и разлом брони', { splash: 3.0, slow: 3.5, shred: 0.35 }),
  T3('gravmortar', 'Грави-Мортира', '🕳️', ['explosive', 'explosive', 'void'], 'bronze', 'void', 'gunmetal', 'gravity', 0xa070ff, 0xff8a3a, 0xffffff, 0.5, 5.6, 'Имплозивные снаряды стягивают врагов и детонируют', { splash: 3.0, pull: 0.8, count: 2 }),
  // ——— 8 чистых вершинных 3×A ———
  T3('soldragon', 'Солнечный Дракон', '🐉', ['pyro', 'pyro', 'pyro'], 'magma', 'solar', 'magma', 'meteor', 0xff5a1a, 0xffd04a, 0xffffff, 0.55, 6.2, 'Тройное магмовое дыхание и дождь метеоров', { splash: 2.8, burn: 0.9, count: 3 }),
  T3('glacier', 'Сердце Ледника', '💎', ['cryo', 'cryo', 'cryo'], 'frost', 'gunmetal', 'frost', 'nova', 0xbff4ff, 0x6ad8ff, 0xffffff, 0.5, 6.0, 'Колоссальная волна ледяных шипов и глубокая заморозка', { splash: 3.8, slow: 4.5 }),
  T3('lightlord', 'Владыка Молний', '⚡', ['volt', 'volt', 'volt'], 'volt', 'solar', 'volt', 'chain', 0xbff4ff, 0x7ad0ff, 0xffffff, 1.2, 3.6, 'Небесная гроза: цепная молния по 6 целям', { chain: 6, splash: 1.2, crit: 0.2 }),
  T3('imperial', 'Имперская Гаубица', '🎖️', ['explosive', 'explosive', 'explosive'], 'bronze', 'gunmetal', 'bronze', 'cluster', 0xffb040, 0xffe0a0, 0xff5a1a, 0.6, 5.0, 'Тяжёлый тройной залп: 7 осколочных бомб и кратер дыма', { splash: 2.4, count: 7 }),
  T3('blackalch', 'Чёрная Алхимия', '⚗️', ['plasma', 'plasma', 'plasma'], 'toxic', 'void', 'plasma', 'puddle', 0x5aff7a, 0xa070ff, 0xc0ff60, 0.6, 4.8, 'Чумная нова и плавящие броню кислотные озёра', { splash: 3.0, burn: 1.0, shred: 0.4, count: 2 }),
  T3('valkyrie', 'Шквал Валькирии', '🪽', ['kinetic', 'kinetic', 'kinetic'], 'gunmetal', 'solar', 'gunmetal', 'shrapnel', 0xffe27a, 0xffffff, 0xffc070, 5.0, 0.85, 'Трёхствольный шквал пробивных золото-стальных пуль', { count: 3, crit: 0.25, pierce: true }),
  T3('dawnspear', 'Копьё Рассвета', '🔱', ['solar', 'solar', 'solar'], 'solar', 'solar', 'plasma', 'orbital', 0xfff0a0, 0xffe27a, 0xffffff, 0.5, 7.0, 'Орбитальное солнечное копьё с небес', { splash: 3.2, crit: 0.2 }),
  T3('worldeater', 'Пожиратель Миров', '🌑', ['void', 'void', 'void'], 'void', 'plasma', 'void', 'gravity', 0x8a4aff, 0xff6bff, 0xffffff, 0.45, 7.2, 'Чёрная дыра: залп сингулярностей и пустотные ударные волны', { splash: 3.4, pull: 1.0, shred: 0.3 }),
  // ——— 2 легендарных трёхстихийных ———
  T3('prismel', 'Призма Стихий', '🌈', ['pyro', 'cryo', 'volt'], 'magma', 'frost', 'volt', 'beam', 0xff6a1a, 0x9ff0ff, 0x7ad0ff, 0.85, 4.6, 'Тройной луч огня, льда и молнии + радужная ударная волна', { pierce: true, count: 3, burn: 0.5, slow: 2, chain: 3 }),
  T3('chaos', 'Хаос-Аннигилятор', '☄️', ['explosive', 'plasma', 'void'], 'bronze', 'toxic', 'void', 'cluster', 0xa070ff, 0x7aff4a, 0xff8a3a, 0.55, 5.4, 'Хаотичный рой грави-кислотных боеголовок и мульти-взрыв', { splash: 2.6, count: 6, pull: 0.5, shred: 0.3, burn: 0.5 }),
];
for (const t of TRIPLES) HYBRID_BY_ID[t.id] = t;
const tkey = (a: Arch[]) => [...a].sort().join('+');
const TRIPLE_BY_KEY: Record<string, HybridDef> = Object.fromEntries(TRIPLES.map(t => [tkey(t.triple!), t]));
/** Рецепт тройного синтеза по трём стихиям (порядок не важен). */
export function tripleRecipe(a: Arch[]): HybridDef | null { return a.length === 3 ? TRIPLE_BY_KEY[tkey(a)] || null : null; }
export function tripleTier(ta: number, tb: number, tc: number): number { return Math.min(12, Math.max(ta, tb, tc) + 2); }
export const TRIPLE_DPS_BONUS = 1.75;
