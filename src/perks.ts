// Roguelite-перки: выбор из 3 карт каждые 5 волн. Действуют до перерождения.
export type PerkRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type PerkId =
  | 'chain' | 'seismic' | 'ricochet' | 'double' | 'cryo' | 'lava' | 'gravity' | 'critres'
  | 'alchemy' | 'synergy2' | 'shrapnel' | 'shield' | 'meteor' | 'mpulse' | 'overclock' | 'bounty';

export interface PerkDef { id: PerkId; name: string; icon: string; rarity: PerkRarity; desc: string; max: number; color: string; }

export const PERKS: PerkDef[] = [
  { id: 'chain', name: 'Цепная буря', icon: '⚡', rarity: 'rare', desc: '+2 цели для молний и мульти-лучей', max: 5, color: '#7ad8ff' },
  { id: 'seismic', name: 'Сейсмический взрыв', icon: '💥', rarity: 'rare', desc: '+45% радиус и сила разлёта взрывов', max: 5, color: '#ff8a3a' },
  { id: 'ricochet', name: 'Рикошет', icon: '↪️', rarity: 'common', desc: 'Снаряды отскакивают в соседа (+1)', max: 4, color: '#ffd34a' },
  { id: 'double', name: 'Двойной залп', icon: '🔫', rarity: 'rare', desc: '+25% шанс выстрелить дуплетом', max: 4, color: '#ffe07a' },
  { id: 'cryo', name: 'Крио-раскол', icon: '🧊', rarity: 'rare', desc: 'Замедленные враги взрываются льдом', max: 3, color: '#9ff0ff' },
  { id: 'lava', name: 'Лавовый след', icon: '🌋', rarity: 'epic', desc: 'Поджог оставляет огненную зону', max: 3, color: '#ff5a1a' },
  { id: 'gravity', name: 'Грави-воронка', icon: '🌀', rarity: 'epic', desc: 'Взрывы стягивают врагов к центру', max: 3, color: '#b080ff' },
  { id: 'critres', name: 'Резонанс крита', icon: '🎯', rarity: 'epic', desc: 'Крит: −0.4 с отката навыков', max: 3, color: '#ff6a8a' },
  { id: 'alchemy', name: 'Алхимия призыва', icon: '⚗️', rarity: 'common', desc: '+15% шанс призыва на +1 уровень', max: 4, color: '#7affb0' },
  { id: 'synergy2', name: 'Сила синергий', icon: '🔗', rarity: 'rare', desc: 'Бонусы соседних связок +50% за уровень', max: 3, color: '#ff9af0' },
  { id: 'shrapnel', name: 'Золотая шрапнель', icon: '🪙', rarity: 'common', desc: 'Убийства с разлётом: +35% золота', max: 5, color: '#ffc83a' },
  { id: 'shield', name: 'Энергощит стен', icon: '🛡️', rarity: 'common', desc: 'Каждые 15 убийств — щит бастиону', max: 4, color: '#5ae0ff' },
  { id: 'meteor', name: 'Метеорный дождь', icon: '☄️', rarity: 'epic', desc: 'Каждый 12-й выстрел — метеор с неба', max: 3, color: '#ff7a3a' },
  { id: 'mpulse', name: 'Импульс слияния', icon: '🌊', rarity: 'legendary', desc: 'Слияние бьёт волной по всей арене', max: 3, color: '#ffffff' },
  { id: 'overclock', name: 'Разгон турелей', icon: '⚙️', rarity: 'common', desc: '+15% скорострельность', max: 5, color: '#c0d0ff' },
  { id: 'bounty', name: 'Охота за головами', icon: '💀', rarity: 'legendary', desc: 'Боссы и големы: +50% урона и золота за уровень', max: 2, color: '#ffd34a' },
];

export const RARITY: Record<PerkRarity, { name: string; w: number; color: string }> = {
  common: { name: 'Обычный', w: 50, color: '#9aa8c8' },
  rare: { name: 'Редкий', w: 30, color: '#4aa8ff' },
  epic: { name: 'Эпический', w: 15, color: '#b66aff' },
  legendary: { name: 'Легендарный', w: 5, color: '#ffb02a' },
};

export function perkDef(id: PerkId): PerkDef { return PERKS.find(p => p.id === id)!; }

/** Случайные 3 карты; boosted — после рекламы шансы редких выше. */
export function rollDraft(owned: Record<string, number>, boosted = false, n = 3): PerkId[] {
  const pool = PERKS.filter(p => (owned[p.id] || 0) < p.max);
  const out: PerkId[] = [];
  const w = (p: PerkDef) => {
    const base = RARITY[p.rarity].w;
    if (!boosted) return base;
    return p.rarity === 'common' ? base * 0.25 : p.rarity === 'rare' ? base * 1.3 : base * 2.6;
  };
  while (out.length < n && pool.length) {
    const total = pool.reduce((a, p) => a + w(p), 0);
    let r = Math.random() * total; let pick = pool[0];
    for (const p of pool) { r -= w(p); if (r <= 0) { pick = p; break; } }
    out.push(pick.id); pool.splice(pool.indexOf(pick), 1);
  }
  return out;
}
