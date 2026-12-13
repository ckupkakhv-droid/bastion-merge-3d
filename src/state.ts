import {
  UPGRADES, TECHS, TALENTS, RELICS, QUEST_POOL, ACHIEVEMENTS,
  type UpgradeId, type TechId, type TalentId, type RelicId, type QuestStat,
} from './config';

export const SAVE_KEY = 'bastion-merge-3d-save';
export const SAVE_VERSION = 11;
export type GfxMode = 'lite' | 'auto' | 'ultra';
export interface Settings { haptics: boolean; dmgNumbers: boolean; gfx: GfxMode }

export interface QuestState { stat: QuestStat; goal: number; reward: number; text: string; icon: string; start: number; claimed: boolean; }

export interface SaveState {
  version: number;
  gold: number; crystals: number; dust: number;
  wave: number; maxWave: number; maxWaveRun: number; streak: number;
  difficulty: number;
  bastionHp: number;
  grid: number[];            // 12 ячеек, 0 = пусто, иначе тир
  hybrids: string[];         // V5: id гибрида в ячейке ('' = обычный юнит)
  discoveredHybrids: string[];
  discoveredTriples: string[];   // V9: тройной синтез
  upgrades: Record<UpgradeId, number>;
  techs: Record<TechId, number>;
  talents: Record<TalentId, number>;
  relics: Record<RelicId, number>;
  discovered: number[];      // открытые тиры
  claimedUnits: number[];
  bestiary: string[];        // открытые виды монстров и боссов
  claimedBeasts: string[];
  stats: Record<string, number>;
  achClaimed: Record<string, number>;
  quests: QuestState[]; questDay: string;
  loginDay: string; loginClaimed: boolean;
  loginStreak: { day: number; lastClaimDate: string };   // V7: 7-дневный календарь входа
  adsWatched: number;
  lastActiveAt: number;                                   // V12: последний момент активности (оффлайн-доход)
  adStats: { total: number; by: Record<string, number>; lastAt: number };   // V12: просмотры по плейсментам
  revivedRun: boolean; goldenDropWave: number;
  autoSpawnOn: boolean; autoMergeOn: boolean; autoCastOn: boolean;
  muted: boolean;
  spawnCharge: number;       // 0..1 прогресс заряда
  charges: number;
  lastSave: number;
  prestiges: number;
  blitzReadyAt: number;
  seenUnlocks: string[];
  tutorial: number;
  ftue: number;          // V17: первые 60 секунд — 0 призыв/слияние, 1 гибрид, 9 пройдено
  perks: Record<string, number>;
  draftDue: number;      // волна, для которой ожидается выбор перка (0 = нет)
  shield: number;
  perkDrafts: number;
  // V3: глобальная мета-прогрессия (не сбрасывается при перерождении)
  cmdXp: number; cmdNodes: Record<string, number>;
  relicShards: number;
  conquered: number[]; tributeAt: number;
  passPts: number; passClaimed: number[]; passAdDay: string; passAdN: number;
  skins: string[]; skin: string; megaTokens: number;
  luckyWheel: { lastFreeAt: number; adSpinsToday: number; adDay: string };   // V8: Колесо удачи
  golden: number[]; raidDay: string; raidFree: number; raidAdN: number; raidBest: number;
  settings: Settings;   // V10
}
/** Поля, которые переживают перерождение. */
export const META_KEYS = ['cmdXp', 'cmdNodes', 'relicShards', 'conquered', 'tributeAt', 'passPts', 'passClaimed', 'passAdDay', 'passAdN', 'skins', 'skin', 'megaTokens', 'discoveredHybrids', 'discoveredTriples', 'raidDay', 'raidFree', 'raidAdN', 'raidBest'] as const;

function zeroRec<T extends string>(ids: T[]): Record<T, number> {
  const r = {} as Record<T, number>;
  for (const id of ids) r[id] = 0;
  return r;
}

export function todayKey(d = new Date()): string {
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

export function freshState(): SaveState {
  return {
    version: SAVE_VERSION,
    gold: 0, crystals: 0, dust: 0,
    wave: 1, maxWave: 1, maxWaveRun: 1, streak: 0,
    difficulty: 0,
    bastionHp: -1,
    grid: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hybrids: ['', '', '', '', '', '', '', '', '', '', '', ''], discoveredHybrids: [], discoveredTriples: [],
    upgrades: zeroRec(UPGRADES.map(u => u.id)),
    techs: zeroRec(TECHS.map(t => t.id)),
    talents: zeroRec(TALENTS.map(t => t.id)),
    relics: zeroRec(RELICS.map(r => r.id)),
    discovered: [1], claimedUnits: [],
    bestiary: [], claimedBeasts: [],
    stats: {},
    achClaimed: {},
    quests: [], questDay: '',
    loginDay: '', loginStreak: { day: 0, lastClaimDate: '' }, loginClaimed: true,
    adsWatched: 0, lastActiveAt: Date.now(), adStats: { total: 0, by: {}, lastAt: 0 }, revivedRun: false, goldenDropWave: -99,
    autoSpawnOn: true, autoMergeOn: true, autoCastOn: true,
    muted: false,
    spawnCharge: 0.6, charges: 2,
    lastSave: Date.now(),
    prestiges: 0,
    blitzReadyAt: 0,
    seenUnlocks: [],
    tutorial: 0,
    ftue: 0,
    perks: {}, draftDue: 0, shield: 0, perkDrafts: 0,
    cmdXp: 0, cmdNodes: {}, relicShards: 0, conquered: [], tributeAt: Date.now(),
    passPts: 0, passClaimed: [], passAdDay: '', passAdN: 0, skins: [], skin: '', megaTokens: 0,
    luckyWheel: { lastFreeAt: 0, adSpinsToday: 0, adDay: '' },
    golden: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], raidDay: '', raidFree: 1, raidAdN: 0, raidBest: 0,
    settings: { haptics: true, dmgNumbers: true, gfx: 'auto' },
  };
}

export let S: SaveState = freshState();

export function setState(s: SaveState) { S = s; }

/** Миграция старых сохранений: добавляем недостающие поля. */
export function migrate(raw: any): SaveState {
  const base = freshState();
  if (!raw || typeof raw !== 'object') return base;
  const out: any = { ...base, ...raw };
  for (const k of ['upgrades', 'techs', 'talents', 'relics'] as const) out[k] = { ...(base as any)[k], ...(raw[k] || {}) };
  if (!Array.isArray(out.grid) || out.grid.length !== 12) out.grid = base.grid;
  if (!Array.isArray(out.golden) || out.golden.length !== 12) out.golden = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  out.stats = { ...(raw.stats || {}) };
  out.perks = { ...(raw.perks || {}) };
  out.cmdNodes = { ...(raw.cmdNodes || {}) };
  for (const k of ['conquered', 'passClaimed', 'skins', 'discoveredHybrids', 'discoveredTriples'] as const) if (!Array.isArray(out[k])) out[k] = [];
  if (!Array.isArray(out.hybrids) || out.hybrids.length !== 12) out.hybrids = ['', '', '', '', '', '', '', '', '', '', '', ''];
  // V2 → V3: реликвии теперь уровни 1..10, лишние дубликаты превращаются в осколки
  if ((raw.version || 0) < 4) {
    for (const id in out.relics) { const lv = out.relics[id] || 0; if (lv > 10) { out.relicShards += (lv - 10) * 3; out.relics[id] = 10; } }
    out.cmdXp = Math.max(out.cmdXp, Math.floor((raw.stats?.kills || 0) * 0.5 + (raw.stats?.merges || 0) + (raw.stats?.bosses || 0) * 20 + (raw.prestiges || 0) * 300));
  }
  // V6 → V7: loginStreak был числом — переводим в календарь 7 дней
  if (!out.loginStreak || typeof out.loginStreak !== 'object') {
    const n = typeof raw.loginStreak === 'number' ? raw.loginStreak : 0;
    out.loginStreak = raw.loginClaimed && raw.loginDay ? { day: Math.max(0, Math.min(6, n % 7 || (n ? 7 : 0))) % 7, lastClaimDate: raw.loginDay } : { day: 0, lastClaimDate: '' };
  }
  // V7 → V8: Колесо удачи
  if (!out.luckyWheel || typeof out.luckyWheel !== 'object') out.luckyWheel = { ...base.luckyWheel };
  out.luckyWheel = { lastFreeAt: Number(out.luckyWheel.lastFreeAt) || 0, adSpinsToday: Number(out.luckyWheel.adSpinsToday) || 0, adDay: String(out.luckyWheel.adDay || '') };
  // V9 → V10: настройки
  out.settings = { ...base.settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) };
  if (!['lite', 'auto', 'ultra'].includes(out.settings.gfx)) out.settings.gfx = 'auto';
  // V10 → V11: рекламная статистика, lastActiveAt, «Второй шанс»
  const as = raw.adStats && typeof raw.adStats === 'object' ? raw.adStats : {};
  out.adStats = { total: Number(as.total) || Number(raw.adsWatched) || 0, by: { ...(as.by || {}) }, lastAt: Number(as.lastAt) || 0 };
  out.lastActiveAt = Number(raw.lastActiveAt) || Number(raw.lastSave) || Date.now();
  out.revivedRun = !!raw.revivedRun; out.goldenDropWave = Number.isFinite(raw.goldenDropWave) ? raw.goldenDropWave : -99;
  // V17: обучение первых 60 секунд — опытным игрокам не показываем
  const fus = (Array.isArray(raw.discoveredHybrids) ? raw.discoveredHybrids.length : 0) + (Array.isArray(raw.discoveredTriples) ? raw.discoveredTriples.length : 0);
  if (typeof raw.ftue !== 'number') out.ftue = 0;
  if (out.ftue < 9 && ((raw.wave || 1) > 2 || (raw.maxWave || 1) > 2 || fus > 0 || (raw.prestiges || 0) > 0)) out.ftue = 9;
  out.version = SAVE_VERSION;
  return out as SaveState;
}

export function load(): { state: SaveState; awaySec: number; isNew: boolean } {
  try {
    const txt = localStorage.getItem(SAVE_KEY);
    if (txt) {
      const st = migrate(JSON.parse(txt));
      const away = Math.max(0, (Date.now() - (st.lastActiveAt || st.lastSave || Date.now())) / 1000);
      return { state: st, awaySec: away, isNew: false };
    }
  } catch (e) { /* битое сохранение — начнём заново */ }
  return { state: freshState(), awaySec: 0, isNew: true };
}

export function save() {
  S.lastSave = Date.now(); S.lastActiveAt = S.lastSave;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* квота */ }
}

export function stat(k: string): number { return S.stats[k] || 0; }
export function addStat(k: string, n = 1) {
  S.stats[k] = (S.stats[k] || 0) + n;
}

// ---------- Ежедневные задания и вход ----------
function seeded(seed: number) {
  let x = seed % 2147483647; if (x <= 0) x += 2147483646;
  return () => (x = (x * 16807) % 2147483647) / 2147483647;
}
export function refreshDaily() {
  const day = todayKey();
  if (S.questDay !== day) {
    const rnd = seeded(day.split('-').reduce((a, b) => a * 31 + Number(b), 7));
    const pool = [...QUEST_POOL];
    S.quests = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const q = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      const scale = 1 + Math.floor(S.prestiges * 0.5);
      S.quests.push({ stat: q.stat, goal: q.goal * scale, reward: Math.round(q.reward * (1 + 0.5 * S.prestiges)), text: q.text, icon: q.icon, start: stat(q.stat), claimed: false });
    }
    S.questDay = day;
  }
  if (S.loginDay !== day) { S.loginDay = day; S.loginClaimed = false; }
}
// ---------- V7: 7-дневная серия входа ----------
export const LOGIN_REWARDS: { icon: string; short: string; text: string }[] = [
  { icon: '🪙', short: '500', text: '500 🪙' },
  { icon: '💎', short: '10', text: '10 💎' },
  { icon: '🔷', short: '10', text: '10 осколков реликвий' },
  { icon: '💎', short: '20', text: '20 💎' },
  { icon: '🎁', short: 'Мега', text: 'Бесплатный Мега-ящик' },
  { icon: '🔷', short: '25+35💎', text: '25 осколков + 35 💎' },
  { icon: '⭐', short: 'T5+75💎', text: '★ Золотой юнит T5 + 75 💎' },
];
export function loginInfo(): { next: number; claimable: boolean; day: number } {
  const ls = S.loginStreak; const today = todayKey();
  if (ls.lastClaimDate === today) return { next: ls.day, claimable: false, day: ls.day };
  const y = new Date(); y.setDate(y.getDate() - 1);
  const cont = ls.lastClaimDate === todayKey(y) && ls.day < 7;
  return { next: cont ? ls.day + 1 : 1, claimable: true, day: cont ? ls.day : 0 };
}
export function markLoginClaimed(day: number) { S.loginStreak = { day, lastClaimDate: todayKey() }; S.loginClaimed = true; }
// ---------- V8: Колесо удачи ----------
export const WHEEL_FREE_MS = 15 * 60 * 1000;
export const WHEEL_AD_MAX = 3;
export function wheelInfo(): { free: boolean; wait: number; adLeft: number } {
  const lw = S.luckyWheel; const day = todayKey();
  if (lw.adDay !== day) { lw.adDay = day; lw.adSpinsToday = 0; }
  const wait = Math.max(0, lw.lastFreeAt + WHEEL_FREE_MS - Date.now());
  return { free: wait <= 0, wait, adLeft: Math.max(0, WHEEL_AD_MAX - lw.adSpinsToday) };
}
export function questProgress(q: QuestState): number {
  return Math.min(q.goal, stat(q.stat) - q.start);
}

// ---------- Достижения ----------
export function achValue(statKey: string): number {
  if (statKey === 'maxTier') return Math.max(...S.discovered, 1);
  if (statKey === 'maxWave') return S.maxWave;
  if (statKey === 'prestiges') return S.prestiges;
  return stat(statKey);
}
export function achClaimable(): number {
  let n = 0;
  for (const a of ACHIEVEMENTS) {
    const c = S.achClaimed[a.id] || 0;
    if (c < a.tiers.length && achValue(a.stat) >= a.tiers[c]) n++;
  }
  return n;
}
