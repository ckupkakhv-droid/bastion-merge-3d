import * as THREE from 'three';
import {
  UNITS, unitDef, unitBaseDamage, SYNERGIES, BIOMES, biomeIndexForWave, MONSTERS, BOSS_NAMES,
  monsterHp, goldPerKill, UPGRADES, TECHS, TALENTS, RELICS, DIFFICULTIES, PRESTIGE_WAVE, AD_LOYALTY_STEP,
  type MonsterKind, type MonsterDef, type UpgradeId, type TechId, type TalentId, type RelicId, type AttackKind,
} from './config';
import { S, save, addStat, stat, freshState, setState } from './state';
import { World, SLOT_ORDER, WALL_Z, SPAWN_Z, LANE_HALF, STEP, GRID_COLS, GRID_ROWS } from './scene/world';
import { FX, type DeathEl } from './scene/fx';
import { HYBRIDS, TRIPLES, ARCH, hybridById, hybridKind, crossRecipe, crossTier, archOfTier, tripleRecipe, tripleTier, TRIPLE_DPS_BONUS, type HybridDef } from './fusions';
import { ProjectileRenderer, type ProjShape } from './scene/projectiles';
import { makeUnit, makeMonster, type UnitVisual, type MonsterVisual } from './scene/models';
import { crowdShadow } from './scene/crowdEnemies';
const CHAMP_KINDS: string[] = ['slime', 'brute', 'golem', 'berserk', 'shield', 'titan', 'flyer', 'shaman', 'bomber', 'blinker', 'shellshed', 'caster', 'raider'];
import { sfx, haptic } from './systems/audio';
import { iconize } from './ui/icons';
import { rankOf, rankScale, rankHpMul, rankGoldMul, STAGES } from './enemies';
import { bossHpMul, resistOf, armorPierce, enemyPace, spawnGapMul, waveCount, upgradeCostCurve, summonCostCurve, bossGems, dustForWave, hpExtra, GATE_DMG, CHAMP, champCount, GEM_SURGE, GEM_CRATE, SURGE_SECONDS, ENGAGE_Z, ENGAGE_MIN_Z, SPAWN_AT, engageClassOfKind, starDmgBonus, starGoldBonus, metaBucket, critResolve, rateResolve, GOLDEN_MUL, BOSS_RANGE } from './balance';
import { AdSDK, type AdPlacement } from './systems/ads';
import { rollDraft, type PerkId } from './perks';
import { META_KEYS } from './state';
import { hasBonus, checkConquest, addXp, cmdLevel, node, setActive, addPass, rollRelicId, pm, SKINS } from './meta';

export interface Unit { ovDmg?: number; tier: number; idx: number; vis: UnitVisual; cd: number; recoil: number; pop: number; syn: { dmg: number; rate: number; crit: number; radius: number }; shots: number; golden: boolean; hybrid: HybridDef | null; damageDealt: number; }
export interface Monster {
  kind: MonsterKind; def: MonsterDef; vis: MonsterVisual; pos: THREE.Vector3; vel: THREE.Vector3; spin: THREE.Vector3;
  hp: number; maxHp: number; speed: number; mass: number; air: boolean; slow: number; burn: number; burnDps: number;
  dead: boolean; deathT: number; gold: number; dmg: number; flash: number; boss: boolean; wob: number; gone: boolean; event: boolean; name: string;
  shadow: THREE.Mesh; squash: number; lastK: number;
  shieldHp: number; healT: number; phase: number; weakT: number; weakOpen: number; stagger: number; raid: boolean; trailT: number;
  shred?: number; shredT?: number; killEl?: DeathEl; popT?: number; roarT?: number; caravan?: boolean; chest?: boolean;
  stage: number; rank: number; elite: boolean; armor: number; shedDone: boolean; shedP: number; broodT: number; popIn: number; kid: boolean;
  fly: boolean; aegis: number; aegisMax: number; castT: number; champ: boolean; assault: boolean; atkT: number; atkN: number; lunge: number;
  resist: number; dazeT: number; stunT: number; stunCd: number; recoil: number; landT: number; blinkT: number; blinks: number; shimT: number;
}
const EL_POP: Partial<Record<string, [string, string]>> = { cryo: ['❄️ ЛЁД', 'st-ice'], pyro: ['🔥 ОЖОГ', 'st-burn'], acid: ['☣️ ЯД', 'st-poison'], void: ['🌀 РАЗЛОМ', 'st-void'], volt: ['⚡ ШОК', 'st-volt'] };
interface Projectile {
  kind: AttackKind; pos: THREE.Vector3; vel: THREE.Vector3; target: Monster | null; aim: THREE.Vector3;
  dmg: number; splash: number; knock: number; color: number; size: number; life: number; homing: number; crit: boolean;
  tier?: number;
  arc?: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; h: number };
  bounces?: number; cannon?: boolean; src?: Unit;
  hy?: HybridDef; el?: DeathEl; hops?: number; sub?: boolean;
}
interface HZone { pos: THREE.Vector3; r: number; t: number; max: number; dps: number; dmg: number; crit: boolean; h: HybridDef; grav: boolean; tick: number; fxT: number; }
const KIND_EL: Record<AttackKind, DeathEl> = { bolt: 'kinetic', mech: 'kinetic', shell: 'explosive', rocket: 'explosive', flame: 'pyro', frost: 'cryo', tesla: 'volt', rail: 'plasma', archon: 'plasma', mortar: 'void', solar: 'solar', nova: 'solar' };
function elOfHybrid(h: HybridDef): DeathEl { if (h.mat === 'toxic') return 'acid'; for (const a of [h.archB, h.archA]) if (a === 'cryo' || a === 'pyro' || a === 'void') return a; return h.archA; }

const _pp = new THREE.Vector3(), _pd = new THREE.Vector3();
const _bc = new THREE.Color(), _gc = new THREE.Color();
const KIND_SHAPE: Record<AttackKind, ProjShape> = { bolt: 'bullet', mech: 'bullet', shell: 'rocket', rocket: 'rocket', flame: 'magma', frost: 'icicle', tesla: 'plasma', rail: 'plasma', archon: 'plasma', mortar: 'void', solar: 'solar', nova: 'solar' };
const ARCH_SHAPE: Record<string, ProjShape> = { kinetic: 'bullet', explosive: 'rocket', pyro: 'magma', cryo: 'icicle', volt: 'plasma', plasma: 'plasma', void: 'void', solar: 'solar' };
const HALO: Record<ProjShape, number> = { bullet: 0.55, rocket: 0.6, magma: 1.0, icicle: 0.7, plasma: 1.25, acid: 0.9, void: 1.1, solar: 0.9 };
const _xd = new THREE.Object3D(); const _tm = new THREE.Vector3(); const _tm2 = new THREE.Vector3();
export interface GameHooks {
  toast(msg: string): void;
  banner(title: string, sub?: string, cls?: string): void;
  bossChest(gold: number, crystals: number, relic: RelicId | null): void;
  defeat(): void;
  blitzResult(kills: number, crystals: number, relic: RelicId | null): void;
  dirty(): void;
  megaOffer(): void;
  openTab(tab: string): void;
  perkDraft(): void;
  raidResult(dmg: number, tier: number, rw: { shards: number; crystals: number; xp: number }, thr: number[]): void;
  inspect(idx: number): void;
}

// V10: события арены
export type ArenaKind = 'caravan' | 'meteor' | 'surge' | 'chest';
export const ARENA_EVENTS: Record<ArenaKind, { icon: string; name: string; sub: string; dur: number }> = {
  caravan: { icon: '💰', name: 'Караван гоблинов', sub: '5 золотых гоблинов · +2 💎 за каждого!', dur: 14 },
  meteor: { icon: '☄️', name: 'Метеоритный шторм', sub: '6 метеоритов обрушатся на врагов!', dur: 8 },
  surge: { icon: '⚡', name: 'Энергоприлив', sub: '+50% скорострельности всем турелям · 12 с', dur: 12 },
  chest: { icon: '🎁', name: 'Бронированный сундук', sub: 'Разбей до ворот: +15 💎 и турель!', dur: 20 },
};
let _chestParts: { body: THREE.BoxGeometry; band: THREE.BoxGeometry; lid: THREE.CylinderGeometry; lidBand: THREE.CylinderGeometry; wood: THREE.MeshStandardMaterial; gold: THREE.MeshStandardMaterial } | null = null;
function makeChestMesh(): THREE.Group {
  if (!_chestParts) _chestParts = { body: new THREE.BoxGeometry(1.1, 0.62, 0.78), band: new THREE.BoxGeometry(0.12, 0.66, 0.84), lid: new THREE.CylinderGeometry(0.39, 0.39, 1.1, 14, 1, false, 0, Math.PI), lidBand: new THREE.CylinderGeometry(0.42, 0.42, 0.12, 14, 1, false, 0, Math.PI), wood: new THREE.MeshStandardMaterial({ color: 0x8a4a1e, roughness: 0.75, metalness: 0.05 }), gold: new THREE.MeshStandardMaterial({ color: 0xffc23a, roughness: 0.22, metalness: 1, emissive: 0x4a2a00 }) };
  const P = _chestParts, g = new THREE.Group();
  g.add(new THREE.Mesh(P.body, P.wood));
  const lid = new THREE.Mesh(P.lid, P.wood); lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2; lid.position.y = 0.31; g.add(lid);
  for (const x of [-0.36, 0.36]) { const b = new THREE.Mesh(P.band, P.gold); b.position.x = x; g.add(b); const lb = new THREE.Mesh(P.lidBand, P.gold); lb.rotation.z = Math.PI / 2; lb.rotation.y = Math.PI / 2; lb.position.set(x, 0.31, 0); g.add(lb); }
  const lock = new THREE.Mesh(P.band, P.gold); lock.scale.set(1.4, 0.35, 0.2); lock.position.set(0, 0.2, 0.42); g.add(lock);
  g.traverse(o => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

export const MILESTONES: { wave: number; text: string; icon: string; key: string }[] = [
  { wave: 2, text: 'Мега-ящик', icon: '🎁', key: 'megabox' },
  { wave: 4, text: 'Турбо x3', icon: '⚡', key: 'turbo' },
  { wave: 5, text: 'Босс → Кристаллы и Техно', icon: '💎', key: 'tech' },
  { wave: 8, text: 'Золотой гоблин-раш', icon: '💰', key: 'goblin' },
  { wave: 10, text: 'Угроза «Ветеран»', icon: '🟠', key: 'veteran' },
  { wave: 11, text: 'Биом: Выжженные дюны', icon: '🏜️', key: 'b1' },
  { wave: 12, text: 'Блиц-испытание', icon: '⏱️', key: 'blitz' },
  { wave: 15, text: 'Звёздное перерождение', icon: '🌟', key: 'prestige' },
  { wave: 20, text: 'Угроза «Кошмар»', icon: '🔴', key: 'nightmare' },
  { wave: 21, text: 'Биом: Пепельный кратер', icon: '🌋', key: 'b2' },
  { wave: 31, text: 'Биом: Ледяной предел', icon: '🏔️', key: 'b3' },
  { wave: 41, text: 'Биом: Звёздная бездна', icon: '🌌', key: 'b4' },
];

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

// V17: умные подсказки слияния
export type FuseKind = 'merge' | 'hyb' | 'tri';
export interface FuseOutcome { kind: FuseKind; name: string; icon: string; tier: number; tag: string; desc: string; isNew: boolean; legendary: boolean; c: number; }
export const HINT_COL: Record<FuseKind, number> = { merge: 0x2effb4, hyb: 0xffb02e, tri: 0xd25cff };

export class Game {
  world: World; fx: FX; hooks!: GameHooks;
  units: (Unit | null)[] = new Array(12).fill(null);
  monsters: Monster[] = [];
  projectiles: Projectile[] = [];
  queue: MonsterKind[] = [];
  spawnTimer = 0; waveTotal = 1; waveDone = false; nextWaveT = 0; waveKills = 0;
  time = 0;
  paused = false; defeated = false;
  turboT = 0; trialMergeT = 0; rushT = 0; stasisT = 0;
  goblinRushT = 0; goblinNext = 140; goblinSpawnT = 0;
  megaReadyAt = 20; megaReady = false;
  invulnT = 0; goldenDrop: { t: number } | null = null; reserveTiers: number[] = []; reserveT = 0;   // V12
  starList: { x: number; y: number; z: number; s: number }[] = [];
  bomberBlasts = 0; blinkCount = 0; teleCount = 0;
  skillCd: Record<string, number> = { orbital: 0, stasis: 0, rush: 0 };
  autoMergeT = 0; autoCastT = 0;
  blitz: { t: number; kills: number; spawnT: number } | null = null;
  boss: Monster | null = null;
  raid: { t: number; dmg: number; thr: number[]; boss: Monster } | null = null;
  forceGolden = false;
  activeSyn: Record<string, number> = {};
  dmgAcc = 0; dpsEma = 0; dpsT = 0;
  selected = -1;
  drag: { idx: number; sx: number; sy: number; moving: boolean } | null = null;
  // V8: слоу-мо добиваний и превью скрещивания
  slowMoT = 0; timeScale = 1; slowMoN = 0;
  xArc: THREE.Mesh | null = null; xBeads: THREE.InstancedMesh | null = null; xCurve: THREE.QuadraticBezierCurve3 | null = null;
  xTarget = -1; xPill: HTMLElement | null = null; xKey = '';
  // V9: тройной синтез (вторая дуга C→B и призматическая подсветка) + скульптурные снаряды
  xArc2: THREE.Mesh | null = null; xCurve2: THREE.QuadraticBezierCurve3 | null = null; xTri: number[] = [];
  proj!: ProjectileRenderer; tripleN = 0;
  mouse = new THREE.Vector2();
  frameShake = new THREE.Vector3();
  st = this.computeStats();
  private statsT = 0;
  fever = 0; adrenalineT = 0; hitStop = 0; shotCounter = 0; shieldKills = 0; cannonT = 2;
  lavaZones: { pos: THREE.Vector3; r: number; t: number; dps: number; fx: number }[] = [];
  hzones: HZone[] = [];
  champList: { x: number; y: number; z: number; s: number }[] = [];
  aegisList: { x: number; y: number; z: number; s: number; f: number }[] = [];
  champAt: number[] = []; spawnedN = 0; gateSfxT = 0;
  curEl: DeathEl = '';
  curUnit: Unit | null = null;
  arena: { kind: ArenaKind; t: number; max: number; n: number; nextT: number; marks: { pos: THREE.Vector3; t: number }[] } | null = null;
  arenaPendingT = 0; surgeT = 0; awakenAdAt = 0; arenaCount = 0;
  chestVis: THREE.Group | null = null; chestMon: Monster | null = null;
  hintKinds = new Map<number, FuseKind>(); hintBadges: HTMLElement[] = [];
  mpv: HTMLElement | null = null; mpvKey = ''; mpvTimer = 0;
  draftOpen = false;
  // V7: серия убийств, «Сверхзаряд», тап-пушка цитадели
  combo = 0; comboT = 0; comboBest = 0; overT = 0; overN = 0; tapCannonCd = 0; tapAimT = 0; tapCannonShots = 0; bossPokes = 0;
  odMul() { return this.overT > 0 ? 1.3 : 1; }
  overdrive() {
    this.overT = 5; this.overN++;
    this.hooks.banner('⚡ СВЕРХЗАРЯД!', 'Серия ×' + this.combo + ' · +30% скорострельность · 5 с', 'unlock');
    sfx.chime(); this.fx.ring(new THREE.Vector3(0, 0.2, WALL_Z), 0xffd34a, 7, 0.7); this.fx.shake(0.12);
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; this.fx.spark(_v.set(Math.cos(a) * 3.5, 1 + Math.random(), WALL_Z + Math.sin(a) * 1.2), _v2.set(Math.cos(a) * 3, 5, Math.sin(a) * 2), 0xffd34a, 0.16, 0.7, -6); }
  }
  popDmg(m: Monster, dmg: number, crit: boolean) {
    if (!S.settings.dmgNumbers) return;
    const at = _v.copy(m.pos).setY(m.pos.y + 1.6 * (m.boss ? 2.2 : 1));
    if (crit) { this.fx.text(at, 'КРИТ ' + fmt(dmg) + '!', 'crit'); return; }
    const st = EL_POP[this.curEl];
    if (st && this.time - (m.popT || -9) > 1.2) { m.popT = this.time; this.fx.text(at, st[0], 'st ' + st[1]); return; }
    if (Math.random() < 0.3) this.fx.text(at, fmt(dmg), 'dmg');
  }
  /** Тап по дороге/врагу: прицельный выстрел главной пушки цитадели (перезарядка 0.8 с). */
  fireTapCannon(point: THREE.Vector3): boolean {
    if (this.tapCannonCd > 0) return false;
    this.tapCannonCd = 0.8; this.tapCannonShots++; addStat('taps');
    const stage = this.bastionStage();
    const to = point.clone().setY(0);
    const cw = this.world.cannon.getWorldPosition(new THREE.Vector3());
    this.world.cannonHead.rotation.y = Math.atan2(-(to.x - cw.x), -(to.z - cw.z)); this.tapAimT = 0.7;
    this.world.cannonHead.updateMatrixWorld(true);
    const mz = this.world.cannonMuzzle.getWorldPosition(new THREE.Vector3());
    const dmg = unitBaseDamage(this.bestTier()) * this.st.dmgMul * (1.1 + stage * 0.55) * (1 + 0.1 * node('twin'));
    const dist = mz.distanceTo(to);
    const p: Projectile = { kind: 'shell', pos: mz.clone(), vel: new THREE.Vector3(), target: null, aim: to.clone(), dmg, splash: 1.5 + stage * 0.3, knock: 4 + stage, color: 0xffd34a, size: 0.26, life: 3, homing: 0, crit: Math.random() < this.st.crit + 0.1, cannon: true,
      arc: { from: mz.clone(), to, t: 0, dur: Math.min(0.55, 0.22 + dist * 0.018), h: 1.5 + dist * 0.06 } };
    this.projectiles.push(p);
    const dir = to.clone().sub(mz).normalize();
    this.fx.flash(mz, 0xffe0a0, 2.4, 0.14); this.fx.muzzleBlast(mz, dir, 0xffd080, 1.8, true);
    this.fx.ring(to, 0xffe27a, p.splash, 0.5); this.fx.ring(to, 0xff7a3a, p.splash * 0.45, 0.35);
    this.world.cannonRecoil = 1; sfx.shot('cannon'); this.fx.shake(0.06);
    return true;
  }
  /** Тап по боссу: отдача, рёв, «сквош» и вспышка. */
  pokeBoss(x: number, y: number): boolean {
    const b = this.raid ? this.raid.boss : this.boss;
    if (!b || b.dead) return false;
    const sc = b.vis.root.scale.x;
    if (this.ray(x, y).distanceToPoint(_v2.copy(b.pos).setY(1.4 * sc)) > 1.9 * sc) return false;
    b.squash = 1; b.flash = 1; b.roarT = 0.5; this.bossPokes++;
    if (!b.raid && !b.air) b.pos.z -= 0.3;
    if ((b.popT || -9) < this.time - 0.9) { b.popT = this.time; this.fx.text(_v.copy(b.pos).setY(3.6 * sc), '😡 РРРАААХ!', 'hurt'); sfx.roar(); }
    this.fx.shake(0.08); this.juice(0.03, 0.4);
    return true;
  }
  perk(id: PerkId): number { return S.perks[id] || 0; }
  juice(stop: number, punch: number) { this.hitStop = Math.max(this.hitStop, stop); this.world.punch = Math.max(this.world.punch, punch); }
  xp(n: number) { if (addXp(n)) { const l = cmdLevel().lvl; setTimeout(() => this.hooks.banner('⭐ КОМАНДИР УР. ' + l, '+1 очко командира · Империя → Командир', 'unlock'), 300); sfx.fanfare(); this.updateEvolution(); } }
  volcanoT = 8; pylonT = 2; stormN = 0;
  adrMul() { return 1.5 + 0.1 * node('adrenal'); }
  dropVis(m: Monster) { this.world.scene.remove(m.vis.root); this.world.scene.remove(m.shadow); }
  updateEvolution() {
    const techs = Object.values(S.techs).filter(v => v > 0).length;
    const relics = Object.values(S.relics).filter(v => v > 0).length;
    this.world.setEvolution({
      towers: Math.min(4, Math.floor(S.upgrades.hp / 4) + (S.maxWave >= 10 ? 1 : 0)),
      pillars: Math.min(4, Math.ceil(techs / 2)),
      obelisks: Math.min(4, relics + S.talents.aura),
      rings: Math.min(3, S.prestiges + (this.st.golden ? 1 : 0)),
      color: [0x5affc8, 0xffc04a, 0xff6a2a, 0x7ad8ff, 0xff6af0][biomeIndexForWave(S.wave)],
    });
    this.world.setMeta({ twin: node('twin') > 0, rank: cmdLevel().lvl, aura: S.skin && SKINS[S.skin] ? SKINS[S.skin].color : null, cosmic: pm(5) && (!S.skin || S.skin === 'cosmic'), pylons: pm(2) });
  }

  constructor(world: World, fx: FX) {
    this.world = world; this.fx = fx; this.proj = new ProjectileRenderer(world.scene);
    fx.onCoinCollected = () => sfx.coin();
  }

  // ================= производные характеристики =================
  computeStats() {
    const u = S.upgrades, t = S.techs, tl = S.talents, r = S.relics;
    const adMil = Math.floor(S.adsWatched / AD_LOYALTY_STEP);
    const chronoSet = setActive('chronos');
    const adr = this.adrenalineT > 0 ? this.adrMul() : 1;
    const aura = tl.aura > 0 ? 1.25 : 1;
    const diff = DIFFICULTIES[S.difficulty];
    const turbo = this.turboT > 0;
    // V16: вёдра бонусов — апгрейд × мета (реликвии/звёзды/реклама/коллекция складываются, с затуханием) × тактика
    const metaDmg = metaBucket(RELICS[0].per * r.volcano + starDmgBonus(tl.starDmg) + 0.05 * adMil * (1 + 0.5 * node('adamp')) + 0.02 * S.claimedUnits.length + (aura > 1 ? 0.25 : 0));
    const dmgMul = (1 + 0.25 * u.damage) * Math.pow(1.045, u.damage) * metaDmg;
    return {
      dmgMul: dmgMul * adr,
      crit: 0.05 + 0.02 * u.crit + 0.015 * (r.storm || 0), // V16: потолок 65% и перелив в крит-урон — в critResolve
      critMul: 2.5 * (1 + 0.15 * r.crown) * (hasBonus('crit') ? 1.2 : 1),
      goldMul: (1 + 0.2 * u.gold) * Math.pow(1.05, u.gold) * metaBucket(0.12 * r.magnet + starGoldBonus(tl.starGold) + 0.03 * S.claimedBeasts.length + (aura > 1 ? 0.25 : 0)) *
        diff.reward * (turbo ? 2 : 1) * (this.rushT > 0 ? 3 : 1) * (hasBonus('gold') ? 1.25 : 1),
      spawnInterval: Math.max(0.35, 4.2 * Math.pow(0.91, u.spawnSpeed) / (1 + 0.06 * r.chronos) / (turbo ? 3 : 1) / (chronoSet ? 1.2 : 1)),
      rateMul: (turbo ? 2 : 1) * (1 + 0.15 * (S.perks.overclock || 0)) * adr * (1 + 0.05 * (r.thunder || 0)) * (hasBonus('speed') ? 1.15 : 1) * (chronoSet ? 1.2 : 1),
      maxHp: 100 * (1 + 0.3 * u.hp) * Math.pow(1.06, u.hp) * aura,
      regen: 0.01 + 0.002 * u.hp,
      synergy: 1 + 0.2 * t.synergy + 0.5 * (S.perks.synergy2 || 0) + 0.15 * node('synov'), // V16: перки в одном ведре
      blast: (1 + 0.15 * t.blast) * (1 + 0.08 * (r.magma || 0)),
      luck: t.luck,
      spawnTier: Math.min(11, 1 + u.spawnTier + tl.startTier + (pm(5) ? Math.min(4, S.prestiges - 4) : 0)),
      slots: Math.min(12, 6 + u.grid + (hasBonus('tile') ? 1 : 0)),
      cryMul: hasBonus('crystal') ? 1.25 : 1,
      enemySpeed: chronoSet ? 0.85 : 1,
      adMil,
      diffHp: diff.hp,
      golden: adMil >= 2 || tl.aura > 0 || S.prestiges >= 1,
    };
  }
  refreshStats() { this.st = this.computeStats(); if (this.world) this.updateEvolution(); }

  upgradeCost(id: UpgradeId): number { const d = UPGRADES.find(x => x.id === id)!; return upgradeCostCurve(id, d.base, d.growth, S.upgrades[id]); }
  techCost(id: TechId): number { const d = TECHS.find(x => x.id === id)!; return Math.ceil(d.base * Math.pow(d.growth, S.techs[id])); }
  talentCost(id: TalentId): number { const d = TALENTS.find(x => x.id === id)!; return Math.ceil(d.base * Math.pow(d.growth, S.talents[id])); }
  spawnGoldCost(): number { return summonCostCurve(stat('goldSpawnsRun'), S.upgrades.spawnTier, node('eco')); }
  autoMergeActive(): boolean { return (S.techs.autoMerge > 0 && S.autoMergeOn) || S.talents.permMerge > 0 && S.autoMergeOn || this.trialMergeT > 0; }
  autoMergeInterval(): number { return Math.max(0.35, 2.6 * Math.pow(0.82, S.techs.mergeSpeed) * Math.pow(0.85, node('hyper'))); }
  bastionStage(): number {
    const h = S.upgrades.hp;
    return Math.min(3, (h >= 6 ? 1 : 0) + (h >= 18 ? 1 : 0) + (h >= 35 ? 1 : 0) + S.prestiges);
  }
  prestigeDust(): number {
    const w = S.maxWaveRun;
    if (w < PRESTIGE_WAVE) return 0;
    return Math.floor(dustForWave(w) * (1 + 0.08 * S.relics.compass) * DIFFICULTIES[S.difficulty].reward);
  }

  // ================= старт =================
  init() {
    checkConquest();
    this.refreshStats();
    if (S.bastionHp < 0) S.bastionHp = this.st.maxHp;
    this.world.setBiome(biomeIndexForWave(S.wave), true);
    this.world.setSlots(this.st.slots);
    this.world.setBastionStage(this.bastionStage(), this.st.golden);
    for (let i = 0; i < 12; i++) if (S.grid[i] > 0) this.placeUnit(i, S.grid[i], false, !!S.golden[i], S.hybrids[i] || '');
    this.updateEvolution();
    this.startWave();
    if (S.draftDue > 0) setTimeout(() => this.hooks.perkDraft(), 1200);
  }

  // ================= юниты на сетке =================
  openSlots(): number[] { return SLOT_ORDER.slice(0, this.st.slots); }
  emptySlots(): number[] { return this.openSlots().filter(i => !this.units[i]); }

  placeUnit(idx: number, tier: number, anim = true, golden = false, hybridId = ''): Unit {
    const old = this.units[idx];
    if (old) this.world.gridGroup.remove(old.vis.root);
    const hybrid = hybridById(hybridId);
    const vis = makeUnit(tier, golden, hybrid);
    const p = this.world.tileLocal(idx);
    vis.root.position.set(p.x, 0.96, p.z);
    vis.root.rotation.y = 0;
    this.world.gridGroup.add(vis.root);
    const u: Unit = { tier, idx, vis, cd: Math.random() * 0.5, recoil: 0, pop: anim ? 0 : 1, syn: { dmg: 1, rate: 1, crit: 0, radius: 1 }, shots: 0, golden, hybrid, damageDealt: 0 };
    if (anim) vis.root.scale.setScalar(0.01);
    this.units[idx] = u; S.grid[idx] = tier; S.golden[idx] = golden ? 1 : 0; S.hybrids[idx] = hybrid ? hybrid.id : '';
    this.computeSynergies();
    return u;
  }
  removeUnit(idx: number) {
    const u = this.units[idx]; if (!u) return;
    this.world.gridGroup.remove(u.vis.root);
    this.units[idx] = null; S.grid[idx] = 0; S.golden[idx] = 0; S.hybrids[idx] = '';
  }

  /** Кнопка «ПРИЗВАТЬ». */
  pressSpawn(): 'free' | 'gold' | 'charge' | 'full' {
    const empty = this.emptySlots();
    if (!empty.length) { this.hooks.toast('Сетка заполнена — объедини пары!'); sfx.error(); this.shakeTiles(); return 'full'; }
    addStat('taps');
    if (S.charges > 0) { S.charges--; this.spawnUnit(); return 'free'; }
    const cost = this.spawnGoldCost();
    if (S.gold >= cost) { S.gold -= cost; addStat('goldSpawnsRun'); this.spawnUnit(); return 'gold'; }
    S.spawnCharge += 0.14; sfx.tap();
    return 'charge';
  }
  spawnUnit(tier = this.st.spawnTier, forceIdx = -1, big = false, golden = false): boolean {
    const empty = this.emptySlots();
    let idx = forceIdx >= 0 ? forceIdx : empty[Math.floor(Math.random() * empty.length)];
    if (idx === undefined) return false;
    if (!big && Math.random() < 0.06 + 0.15 * this.perk('alchemy')) tier += 1; // счастливый призыв (+алхимия)
    const u = this.placeUnit(idx, tier, true, golden); void u;
    const wp = this.world.tileWorld(idx);
    this.fx.burst(wp, unitDef(tier).glow, big ? 50 : 16, big ? 7 : 4, 0.12, 0.6, -4, 0.9);
    this.fx.ring(new THREE.Vector3(wp.x, 1, wp.z), unitDef(tier).glow, big ? 2.4 : 1.2, 0.4);
    sfx.spawn();
    addStat('spawns');
    this.discover(tier);
    if (S.tutorial === 0) S.tutorial = 1;
    this.hooks.dirty();
    return true;
  }
  discover(tier: number) {
    if (!S.discovered.includes(tier)) {
      S.discovered.push(tier);
      if (tier > 1) {
        const d = unitDef(tier);
        this.hooks.banner('НОВЫЙ ЮНИТ!', d.icon + ' ' + (tier > 12 ? 'Архонт ' + tier : d.name) + ' · ' + d.desc, 'unit');
        sfx.fanfare();
      }
    }
  }
  canMerge(a: number, b: number): boolean {
    const ua = this.units[a], ub = this.units[b];
    return !!ua && !!ub && a !== b && ua.tier === ub.tier && (ua.hybrid?.id || '') === (ub.hybrid?.id || '');
  }
  /** V5: рецепт скрещивания двух клеток (или null). */
  crossOf(a: number, b: number): HybridDef | null {
    const ua = this.units[a], ub = this.units[b];
    if (!ua || !ub || a === b) return null;
    return crossRecipe(ua.tier, ua.hybrid?.id || '', ub.tier, ub.hybrid?.id || '');
  }
  /** Перенос/слияние/обмен юнитов между клетками. */
  moveUnit(from: number, to: number): 'merge' | 'cross' | 'triple' | 'swap' | 'move' | 'none' {
    if (from === to || !this.openSlots().includes(to)) return 'none';
    const a = this.units[from], b = this.units[to];
    if (!a) return 'none';
    const tri = b ? this.tripleOf(from, to) : null;
    if (tri) { this.tripleMerge(from, to, tri.c, tri.h); return 'triple'; }
    if (b && this.canMerge(from, to)) { this.merge(from, to); return 'merge'; }
    const rec = b ? this.crossOf(from, to) : null;
    if (rec) { this.crossMerge(from, to, rec); return 'cross'; }
    if (b) {
      const ta = a.tier, tb = b.tier, ga = a.golden, gb = b.golden, ha = a.hybrid?.id || '', hb = b.hybrid?.id || '';
      this.removeUnit(from); this.removeUnit(to);
      this.placeUnit(to, ta, false, ga, ha); this.placeUnit(from, tb, false, gb, hb);
      sfx.click(); return 'swap';
    }
    const ga = a.golden, ha = a.hybrid?.id || ''; this.removeUnit(from); this.placeUnit(to, a.tier, false, ga, ha); sfx.click();
    return 'move';
  }
  merge(from: number, to: number) {
    const a = this.units[from]!; let tier = a.tier + 1; const hid = a.hybrid?.id || '';
    const leap = Math.random() < 0.03 * node('leap'); if (leap) tier++;
    const fromP = this.world.tileWorld(from), toP = this.world.tileWorld(to);
    this.removeUnit(from);
    const golden = this.forceGolden || (tier >= 5 && Math.random() < this.goldenChance());
    this.forceGolden = false;
    this.placeUnit(to, tier, true, golden, hid); haptic(10);
    const d = unitDef(tier);
    if (a.hybrid) this.fx.fusionBurst(toP.clone().setY(0), a.hybrid.c1, a.hybrid.c2, false);
    if (golden) { addStat('golden'); setTimeout(() => this.hooks.banner('★ ЗОЛОТОЙ ЮНИТ!', d.name + ' T' + tier + ' · урон ×1.5', 'gold'), 250); this.fx.burst(toP.clone().setY(1.6), 0xffd34a, 60, 7, 0.16, 0.9, -4, 1); this.fx.ring(toP.clone(), 0xffd34a, 3.2, 0.6); sfx.fanfare(); }
    this.fx.beam(fromP.clone().setY(1.4), toP.clone().setY(1.4), d.glow, 0.12, 0.25);
    this.fx.burst(toP.clone().setY(1.3), d.glow, 36, 6, 0.14, 0.7, -5, 0.8);
    this.fx.burst(toP.clone().setY(1.3), 0xffffff, 14, 3, 0.1, 0.4, 0, 0.5);
    this.fx.ring(toP.clone(), d.glow, 2.2, 0.45);
    this.fx.text(toP.clone().setY(2.4), 'T' + tier + '!', 'merge');
    this.fx.shake(0.12 + Math.min(0.25, tier * 0.02));
    sfx.merge(tier);
    addStat('merges'); this.xp(2); addPass(1);
    if (leap) { this.hooks.banner('⏫ ДВОЙНОЙ СКАЧОК!', 'Слияние сразу до T' + tier, 'unit'); this.juice(0.05, 0.7); }
    this.addFever(0.07);
    if (tier >= 6) this.juice(0.035 + Math.min(0.04, (tier - 6) * 0.006), 0.4 + Math.min(0.6, (tier - 6) * 0.08));
    const mp = this.perk('mpulse');
    if (mp > 0) {
      const dmgP = unitBaseDamage(tier) * this.st.dmgMul * 0.8 * mp;
      this.fx.ring(new THREE.Vector3(toP.x, 0, toP.z - 2), 0xffffff, 30, 0.9);
      this.fx.ring(new THREE.Vector3(toP.x, 0, toP.z - 2), d.glow, 22, 0.7);
      for (const m of this.monsters) if (!m.dead) this.hit(m, dmgP, false, 3, toP);
      this.fx.shake(0.2);
    }
    this.discover(tier);
    if (S.tutorial < 2) S.tutorial = 2;
    if (S.ftue === 0) S.ftue = 1;
    this.crossHint();
    this.hooks.dirty();
  }
  /** V5: скрещивание двух разных турелей → гибрид. */
  crossMerge(from: number, to: number, h: HybridDef) {
    haptic(18);
    const a = this.units[from]!, b = this.units[to]!;
    const tier = crossTier(a.tier, b.tier);
    const golden = a.golden || b.golden;
    const fromP = this.world.tileWorld(from), toP = this.world.tileWorld(to);
    this.removeUnit(from);
    this.placeUnit(to, tier, true, golden, h.id);
    this.fx.beam(fromP.clone().setY(1.4), toP.clone().setY(1.4), h.c1, 0.16, 0.35);
    this.fx.beam(fromP.clone().setY(1.5), toP.clone().setY(1.5), h.c2, 0.07, 0.3);
    this.fx.fusionBurst(toP.clone().setY(0), h.c1, h.c2, !!h.legendary);
    this.fx.text(toP.clone().setY(2.6), '🧬 ' + h.name + '!', 'merge');
    sfx.merge(tier); sfx.fanfare(); this.juice(0.06, h.legendary ? 1.2 : 0.7);
    addStat('merges'); addStat('crossMerges'); this.xp(4); addPass(2);
    this.addFever(0.12);
    this.discoverHybrid(h);
    this.discover(tier);
    if (S.tutorial < 2) S.tutorial = 2;
    if (S.ftue < 9) S.ftue = 9;
    this.hooks.dirty();
  }
  discoverHybrid(h: HybridDef) {
    if (S.discoveredHybrids.includes(h.id)) return;
    S.discoveredHybrids.push(h.id);
    S.crystals += 3;
    if (h.legendary) this.slowMo(0.42);
    this.hooks.toast('✨ ОТКРЫТ ГИБРИД: ' + h.name + '! +3 💎');
    setTimeout(() => this.hooks.banner(h.legendary ? '👑 ЛЕГЕНДАРНОЕ ПРОБУЖДЕНИЕ!' : '🧬 НОВЫЙ ГИБРИД!', h.icon + ' ' + h.name + ' · ' + h.desc, h.legendary ? 'gold' : 'unit'), 300);
  }
  // ================= V9: ТРОЙНОЙ СИНТЕЗ =================
  /** Соседи клетки по сетке (вверх/вниз/влево/вправо), только открытые. */
  neighbors(idx: number): number[] {
    const r = Math.floor(idx / GRID_COLS), c = idx % GRID_COLS, open = this.openSlots(), out: number[] = [];
    for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) if (y >= 0 && y < GRID_ROWS && x >= 0 && x < GRID_COLS && open.includes(y * GRID_COLS + x)) out.push(y * GRID_COLS + x);
    return out;
  }
  /** Если A кладут на B, а рядом с B стоит C, и {A,B,C} — рецепт тройного синтеза. Предпочитаем неоткрытый рецепт, затем старший тир. */
  tripleOf(from: number, to: number): { h: HybridDef; c: number } | null {
    const ua = this.units[from], ub = this.units[to];
    if (!ua || !ub || from === to || ua.hybrid || ub.hybrid || ua.tier > 12 || ub.tier > 12) return null;
    let best: { h: HybridDef; c: number; s: number } | null = null;
    for (const i of this.neighbors(to)) {
      if (i === from) continue;
      const uc = this.units[i]; if (!uc || uc.hybrid || uc.tier > 12) continue;
      const h = tripleRecipe([archOfTier(ua.tier), archOfTier(ub.tier), archOfTier(uc.tier)]); if (!h) continue;
      const s = (S.discoveredTriples.includes(h.id) ? 0 : 100) + uc.tier;
      if (!best || s > best.s) best = { h, c: i, s };
    }
    return best ? { h: best.h, c: best.c } : null;
  }
  tripleMerge(from: number, to: number, c: number, h: HybridDef) {
    haptic(18);
    const a = this.units[from]!, b = this.units[to]!, cu = this.units[c]!;
    const tier = tripleTier(a.tier, b.tier, cu.tier);
    const golden = a.golden || b.golden || cu.golden;
    const fromP = this.world.tileWorld(from), toP = this.world.tileWorld(to), cP = this.world.tileWorld(c);
    this.removeUnit(from); this.removeUnit(c);
    this.placeUnit(to, tier, true, golden, h.id);
    const c3 = h.c3 ?? 0xffffff, hub = toP.clone().setY(1.5);
    // схождение трёх потоков энергии → призматическая ударная волна
    for (const [src, col] of [[fromP, h.c1], [cP, h.c2]] as const) { this.fx.beam(src.clone().setY(1.4), hub, col, 0.2, 0.5); this.fx.beam(src.clone().setY(1.5), hub, 0xffffff, 0.07, 0.4); this.fx.lightning(src.clone().setY(1.6), hub, col, 0.07); }
    this.fx.beam(toP.clone().setY(9), hub, c3, 0.26, 0.55);
    this.fx.implode(hub, c3, 3.2, 30);
    this.fx.fusionBurst(toP.clone().setY(0), h.c1, h.c2, true);
    this.fx.explosion(hub, h.c1, c3, 1.1, 0x8a7a90);
    for (const [col, r, ty] of [[h.c1, 3.2, 0], [h.c2, 4.6, 2], [c3, 6.2, 0]] as const) this.fx.ring(toP.clone().setY(0.15), col, r, 0.85, ty);
    for (let i = 0; i < 36; i++) { const ang = i / 36 * Math.PI * 2; this.fx.spark(hub, _v2.set(Math.cos(ang) * 6, 3 + Math.random() * 3, Math.sin(ang) * 6), [h.c1, h.c2, c3][i % 3], 0.14, 0.8, -6); }
    this.fx.text(toP.clone().setY(2.8), '🔱 ' + h.name + '!', 'merge');
    this.slowMo(0.55); this.juice(0.09, 1.4); this.fx.shake(0.4);
    sfx.merge(tier); sfx.fanfare(); setTimeout(() => sfx.chime(), 220);
    addStat('merges'); addStat('crossMerges'); addStat('tripleMerges'); this.xp(8); addPass(3); this.tripleN++;
    this.addFever(0.2);
    this.discoverTriple(h);
    this.discover(tier);
    if (S.tutorial < 2) S.tutorial = 2;
    if (S.ftue < 9) S.ftue = 9;
    this.hooks.dirty();
  }
  discoverTriple(h: HybridDef) {
    if (S.discoveredTriples.includes(h.id)) return;
    S.discoveredTriples.push(h.id);
    S.crystals += 6;
    this.hooks.toast('🔱 ОТКРЫТ ТРОЙНОЙ СИНТЕЗ: ' + h.name + '! +6 💎');
    setTimeout(() => this.hooks.banner('🔱 ТРОЙНОЙ СИНТЕЗ!', h.icon + ' ' + h.name + ' · ' + h.formula + ' · ' + h.desc, 'gold'), 300);
  }
  /** Отладка: поставить 3 соседние турели для рецепта (по умолчанию 2🔥+1⚡ → Плазмогром). Возвращает клетки A (тащить), B (цель), C (сосед). */
  debugTriple(id = 'plasmogrom'): { a: number; b: number; c: number; id: string } | null {
    const h = TRIPLES.find(t => t.id === id) || TRIPLES[0];
    const tierOf = (ar: string) => { const ts = [3, 4, 5, 2, 7, 8, 9, 1].filter(t => archOfTier(t) === ar); return ts[0] || 1; };
    const open = this.openSlots();
    for (const b of open) for (const c of this.neighbors(b)) {
      const a = open.find(i => i !== b && i !== c && !this.neighbors(b).includes(i)) ?? open.find(i => i !== b && i !== c);
      if (a === undefined) continue;
      const [ta, tb, tc] = h.triple!.map(tierOf);
      this.placeUnit(a, ta, true); this.placeUnit(b, tb, true); this.placeUnit(c, tc, true);
      this.hooks.toast('🔱 Перетащи турель на соседку — рядом третья: ' + h.formula);
      this.hooks.dirty();
      return { a, b, c, id: h.id };
    }
    return null;
  }
  /** Подсказка один раз: на поле есть пара для скрещивания. */
  crossHint() {
    if (S.stats.hybHint || S.ftue < 9) return;
    const open = this.openSlots();
    for (const i of open) for (const j of open) if (i < j && this.crossOf(i, j)) { S.stats.hybHint = 1; this.hooks.toast('🧬 Перетащи РАЗНЫЕ турели друг на друга — получится гибрид!'); return; }
  }
  /** Отладка: мгновенно создать случайный (лучше неоткрытый) гибрид. */
  debugHybrid(): HybridDef {
    const pool = HYBRIDS.filter(h => !S.discoveredHybrids.includes(h.id));
    const h = (pool.length ? pool : HYBRIDS)[Math.floor(Math.random() * (pool.length || HYBRIDS.length))];
    let idx = this.emptySlots()[0];
    if (idx === undefined) { let lo = 99; for (const i of this.openSlots()) { const u = this.units[i]; if (u && u.tier < lo) { lo = u.tier; idx = i; } } }
    const tier = Math.min(12, Math.max(4, this.st.spawnTier + 3));
    this.placeUnit(idx, tier, true, false, h.id);
    this.fx.fusionBurst(this.world.tileWorld(idx).setY(0), h.c1, h.c2, !!h.legendary);
    this.discoverHybrid(h); this.hooks.dirty();
    return h;
  }
  autoMergeStep() {
    const byTier = new Map<string, number[]>();
    for (const i of this.openSlots()) { const u = this.units[i]; if (u) { const k = u.tier + '|' + (u.hybrid?.id || ''); const l = byTier.get(k) || []; l.push(i); byTier.set(k, l); } }
    const keys = [...byTier.keys()].sort((a, b) => parseInt(a) - parseInt(b));
    for (const t of keys) { const l = byTier.get(t)!; if (l.length >= 2) { this.merge(l[1], l[0]); return true; } }
    return false;
  }
  shakeTiles() { for (const u of this.units) if (u) u.pop = 0.6; }

  computeSynergies() {
    this.activeSyn = {};
    for (const u of this.units) if (u) u.syn = { dmg: 1, rate: 1, crit: 0, radius: 1 };
    const links: [number, number, number][] = [];
    const kindOf = (u: Unit) => u.hybrid ? hybridKind(u.hybrid) : unitDef(u.tier).kind;
    const pw = this.st ? this.st.synergy : 1;
    for (let i = 0; i < 12; i++) {
      const u = this.units[i]; if (!u) continue;
      const r = Math.floor(i / GRID_COLS), c = i % GRID_COLS;
      for (const j of [c < GRID_COLS - 1 ? i + 1 : -1, r < GRID_ROWS - 1 ? i + GRID_COLS : -1]) {
        if (j < 0) continue; const v = this.units[j]; if (!v) continue;
        const ka = kindOf(u), kb = kindOf(v);
        for (const s of SYNERGIES) {
          if ((s.a === ka && s.b === kb) || (s.a === kb && s.b === ka)) {
            for (const x of [u, v]) {
              if (s.id === 'cross') x.syn.rate += 0.2 * pw;
              else if (s.id === 'superc') x.syn.crit += 0.25 * pw;
              else if (s.id === 'blast') x.syn.radius += 0.25 * pw;
              else if (s.id === 'storm' || s.id === 'focus') x.syn.dmg += 0.3 * pw;
              else if (s.id === 'steam') x.syn.dmg += 0.2 * pw;
              else if (s.id === 'sing') x.syn.dmg += 0.5 * pw;
            }
            links.push([i, j, s.color]); this.activeSyn[s.id] = (this.activeSyn[s.id] || 0) + 1;
            if (!S.stats['syn_' + s.id]) { S.stats['syn_' + s.id] = 1; this.hooks?.toast(s.icon + ' Синергия: ' + s.name + ' — ' + s.desc); }
          }
        }
      }
    }
    // визуальные энергетические связи
    const g = this.world.linkGroup;
    for (const ch of [...g.children]) g.remove(ch);
    for (const [i, j, color] of links) {
      const a = this.world.tileLocal(i).setY(1.25), b = this.world.tileLocal(j).setY(1.25);
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 6, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.subVectors(b, a).normalize());
      m.userData.link = true;
      g.add(m);
    }
  }

  // ================= волны =================
  isBossWave(w = S.wave) { return w % 5 === 0; }
  startWave() {
    const w = S.wave;
    // V12: Золотой груз — на пиках (босс-волны 5,10,15…) или когда бастион сильно просел
    setTimeout(() => { if (S.wave !== w || this.defeated) return; const lag = w >= 4 && S.bastionHp < this.st.maxHp * 0.5; if ((w >= 5 && w % 5 === 0) || lag) this.offerGoldenDrop(); }, 2500);
    const pal = BIOMES[biomeIndexForWave(w)];
    this.queue = [];
    const count = waveCount(w);
    const kinds: MonsterKind[] = ['slime'];
    if (w >= MONSTERS.brute.fromWave) kinds.push('brute');
    if (w >= MONSTERS.flyer.fromWave) kinds.push('flyer');
    if (w >= MONSTERS.golem.fromWave) kinds.push('golem');
    const n = this.isBossWave(w) ? Math.floor(count * 0.5) : count;
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      let k: MonsterKind = 'slime';
      if (w >= MONSTERS.titan.fromWave && r < 0.045) k = 'titan';
      else if (kinds.includes('golem') && r < 0.13) k = 'golem';
      else if (w >= MONSTERS.shaman.fromWave && r < 0.19) k = 'shaman';
      else if (w >= MONSTERS.berserk.fromWave && r < 0.28) k = 'berserk';
      else if (w >= MONSTERS.shield.fromWave && r < 0.4) k = 'shield';
      else if (kinds.includes('flyer') && r < 0.52) k = 'flyer';
      else if (kinds.includes('brute') && r < 0.7) k = 'brute';
      { const r2 = Math.random();
        const pm = w >= 6 ? Math.min(0.13, 0.05 + 0.005 * (w - 6)) : 0, ps = w >= 9 ? Math.min(0.09, 0.04 + 0.004 * (w - 9)) : 0, pb = w >= 13 ? Math.min(0.07, 0.025 + 0.003 * (w - 13)) : 0, pbm = w >= 8 ? Math.min(0.1, 0.045 + 0.004 * (w - 8)) : 0, pbl = w >= 12 ? Math.min(0.08, 0.03 + 0.003 * (w - 12)) : 0, pcs = w >= 9 ? Math.min(0.07, 0.03 + 0.004 * (w - 9)) : 0, prd = w >= 11 ? Math.min(0.08, 0.035 + 0.004 * (w - 11)) : 0;
        if (r2 < pm) k = 'matryoshka'; else if (r2 < pm + ps) k = 'shellshed'; else if (r2 < pm + ps + pb) k = 'brood'; else if (r2 < pm + ps + pb + pbm) k = 'bomber'; else if (r2 < pm + ps + pb + pbm + pbl) k = 'blinker'; else if (r2 < pm + ps + pb + pbm + pbl + pcs) k = 'caster'; else if (r2 < pm + ps + pb + pbm + pbl + pcs + prd) k = 'raider'; }
      this.queue.push(k);
    }
    const intro = ({ 3: 'shield', 5: 'berserk', 6: 'matryoshka', 7: 'shaman', 9: 'titan', 8: 'bomber', 10: 'shellshed', 12: 'blinker', 13: 'brood' } as Record<number, MonsterKind>)[w];
    if (intro) { this.queue.splice(1, 0, intro); setTimeout(() => this.hooks?.toast('⚠️ Новый враг: ' + MONSTERS[intro].name), 2200); }
    const intro2 = ({ 9: 'caster', 11: 'raider' } as Record<number, MonsterKind>)[w];
    if (intro2) { this.queue.splice(Math.min(2, this.queue.length), 0, intro2); setTimeout(() => this.hooks?.toast('⚠️ Новый враг: ' + MONSTERS[intro2].name + (intro2 === 'caster' ? ' — щитует союзников, бей первым!' : ' — летит над лужами!')), 4300); }
    if (w === 8 || (w >= 10 && w % 10 === 0)) setTimeout(() => this.hooks?.toast('🛡️ Броня врагов ' + Math.round(resistOf(w) * 100) + '% — гибриды, лёд и яд пробивают её'), 3600);
    if (this.isBossWave(w)) this.queue.splice(Math.min(3, this.queue.length), 0, 'boss');
    this.waveTotal = this.queue.length; this.waveKills = 0;
    this.spawnedN = 0; this.champAt = [];
    { const cn = champCount(w), tot = this.queue.length; for (let i = 0; i < cn; i++) this.champAt.push(Math.floor(tot * (0.3 + 0.55 * (i + Math.random() * 0.8) / Math.max(1, cn)))); this.champAt.sort((a, b) => a - b); if (cn) setTimeout(() => { if (S.wave === w) this.hooks?.toast('👑 Элитный чемпион в волне: ×2.8 HP, бьёт ворота ×1.6'); }, 3000); }
    this.spawnTimer = 0.6; this.waveDone = false;
    if (this.isBossWave(w)) { this.hooks?.banner('⚠️ БОСС!', BOSS_NAMES[biomeIndexForWave(w)] + ' · волна ' + w, 'boss'); sfx.alarm(); }
    else if (this.hooks) this.hooks.banner('ВОЛНА ' + w, pal.icon + ' ' + pal.name, 'wave');
  }
  spawnMonster(kind: MonsterKind, event = false, hpScale = 1, opt: { stage?: number; hpMul?: number; goldMul?: number; kid?: boolean; champ?: boolean } = {}) {
    const w = S.wave;
    const bi = biomeIndexForWave(w);
    let stage = 0;
    if (kind === 'matryoshka') stage = opt.stage ?? (w >= 22 && Math.random() < 0.22 ? 4 : 3);
    const canElite = !opt.kid && !event && kind !== 'boss' && kind !== 'goblin' && w >= 10;
    const champ = !!opt.champ && kind !== 'boss' && kind !== 'goblin' && kind !== 'mite';
    const elite = !champ && canElite && Math.random() < Math.min(0.18, 0.04 + 0.004 * (w - 10));
    const rank = rankOf(w), eRank = rank + (elite ? 1 : 0);
    const stg = stage ? STAGES[stage] : null;
    const base = MONSTERS[kind];
    const def = stg ? { ...base, size: base.size * stg.scale, mass: base.mass * stg.scale * stg.scale, name: stg.name } : base;
    const vis = makeMonster(kind, BIOMES[bi].monster, bi, { rank: eRank, stage, elite, champ });
    const kScale = stg ? stg.scale : kind === 'mite' ? 0.55 : 1;
    vis.root.scale.setScalar(kind === 'boss' ? 1.5 + bi * 0.12 : 1.3 * rankScale(eRank) * kScale * (champ ? CHAMP.scale : elite ? 1.1 : 1));
    const x = (Math.random() * 2 - 1) * (LANE_HALF - 0.6) * (kind === 'boss' ? 0.3 : 1);
    vis.root.position.set(x, 0, SPAWN_AT - Math.random() * 2); // V16: появляются в видимой части дороги
    vis.root.rotation.y = Math.PI; // мордой к бастиону
    this.world.scene.add(vis.root);
    const hp = monsterHp(w) * def.hp * (stg ? stg.hp : 1) * this.st.diffHp * hpScale * (opt.hpMul || 1) * (kind === 'boss' ? (1 + bi * 0.2) : rankHpMul(w)) * (kind === 'boss' ? bossHpMul(w) / hpExtra(w) * BOSS_RANGE : 1) * (champ ? CHAMP.hp : elite ? 2.2 : 1);
    const shadow = new THREE.Mesh(this.world.blobGeo, this.world.blobMat); crowdShadow(shadow);
    shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1;
    const sz = (kind === 'boss' ? 3.2 : 1.3) * def.size * 1.8 * (kind === 'boss' ? 1 : rankScale(eRank)) * (champ ? CHAMP.scale : 1);
    shadow.scale.set(sz, sz, 1); shadow.userData.base = sz;
    this.world.scene.add(shadow);
    const m: Monster = {
      shadow, squash: 0, lastK: 0,
      kind, def, vis, pos: vis.root.position, vel: new THREE.Vector3(), spin: new THREE.Vector3(),
      hp, maxHp: hp, speed: def.speed * (1 + Math.min(0.6, w * 0.006)) * enemyPace(w) * (0.9 + Math.random() * 0.2), mass: def.mass, air: false, fly: kind === 'raider', aegis: 0, aegisMax: 0, castT: 1.6 + Math.random(), champ, assault: false, atkT: 0, atkN: 0, lunge: 0,
      slow: 0, burn: 0, burnDps: 0, dead: false, deathT: 0,
      gold: goldPerKill(w) * def.gold * (stg ? stg.gold : 1) * (opt.goldMul || 1) * (kind === 'boss' ? 1 : rankGoldMul(w)) * (champ ? CHAMP.gold : elite ? 2 : 1),
      dmg: def.dmg * Math.pow(1.05, w - 1) * (stg ? Math.max(0.4, stg.scale) : 1) * GATE_DMG * (champ ? CHAMP.gate : 1), flash: 0, boss: kind === 'boss', wob: Math.random() * 10, gone: false, event,
      name: kind === 'boss' ? BOSS_NAMES[bi] : (champ ? 'Чемпион ' : elite ? 'Элитный ' : '') + def.name,
      shieldHp: kind === 'shield' ? hp * 0.9 : 0, healT: 2.5, phase: 1, weakT: 4.5, weakOpen: 0, stagger: 0, raid: false, trailT: 0,
      stage, rank: eRank, elite, armor: kind === 'shellshed' ? 0.45 : 0, shedDone: false, shedP: 0, broodT: 2.5 + Math.random() * 1.5, popIn: kind === 'boss' ? 1 : 0, kid: !!opt.kid,
      resist: resistOf(w, elite || champ) * (kind === 'boss' ? 0.8 : 1), dazeT: 0, stunT: 0, stunCd: 0, recoil: 0, landT: 0, blinkT: 2.2 + Math.random() * 2.6, blinks: 0, shimT: 0,
    };
    this.monsters.push(m);
    if (m.boss) this.boss = m;
    const key = kind === 'boss' ? 'boss' + bi : kind;
    if (!S.bestiary.includes(key) && kind !== 'mite') S.bestiary.push(key);
    if (champ) { if (!S.bestiary.includes('champion')) S.bestiary.push('champion'); this.fx.ring(_v.copy(m.pos).setY(0.15), 0xff3a2a, 3.2, 0.6); }
  }
  waveCleared() {
    this.waveDone = true;
    addStat('waves'); this.xp(5); addPass(10);
    S.streak++;
    const bonus = goldPerKill(S.wave) * 4 * this.st.goldMul * (S.wave <= 4 ? 1.6 : 1);
    S.gold += bonus;
    this.fx.text(new THREE.Vector3(0, 3, -2), '+' + fmt(bonus) + ' 🪙', 'gold big');
    const prevMax = S.maxWave;
    const clearedWave = S.wave;
    if (clearedWave % 5 === 0) { S.draftDue = clearedWave; setTimeout(() => this.hooks.perkDraft(), 1300); }
    S.wave++;
    if (S.wave % 7 === 0 && !this.raid && !this.blitz) this.arenaPendingT = 3.2;
    S.maxWaveRun = Math.max(S.maxWaveRun, S.wave);
    S.maxWave = Math.max(S.maxWave, S.wave);
    const nb = biomeIndexForWave(S.wave);
    if (nb !== this.world.biomeIndex) {
      this.world.setBiome(nb);
      this.hooks.banner('НОВЫЙ БИОМ!', BIOMES[nb].icon + ' ' + BIOMES[nb].name, 'biome');
      sfx.fanfare(); this.fx.shake(0.3);
    }
    if (S.maxWave > prevMax) {
      for (const ms of MILESTONES) if (ms.wave <= S.maxWave && !S.seenUnlocks.includes(ms.key)) {
        S.seenUnlocks.push(ms.key);
        if (!ms.key.startsWith('b')) setTimeout(() => this.hooks.banner('🔓 ОТКРЫТО!', ms.icon + ' ' + ms.text, 'unlock'), 1600);
        if (ms.key === 'goblin') this.goblinNext = 20;
      }
    }
    for (const t of checkConquest()) {
      setTimeout(() => this.hooks.banner('🚩 ТЕРРИТОРИЯ ЗАВОЕВАНА!', t.icon + ' ' + t.name + ' · ' + t.bonusText, 'biome'), 2400);
      this.refreshStats(); this.world.setSlots(this.st.slots); sfx.fanfare();
    }
    this.nextWaveT = 1.4;
    save();
    this.hooks.dirty();
  }
  nextMilestone() {
    for (const ms of MILESTONES) if (ms.wave > S.maxWave) return ms;
    const w = Math.ceil((S.maxWave + 1) / 10) * 10;
    return { wave: w, text: 'Рекорд: волна ' + w, icon: '🏆', key: 'rec' };
  }
  prevMilestoneWave(ms: { wave: number }) {
    let p = 1; for (const m of MILESTONES) if (m.wave < ms.wave) p = m.wave; return Math.max(p, ms.wave >= 60 ? ms.wave - 10 : p);
  }

  // ================= бой =================
  frontTargets(n: number, exclude: Set<Monster> | null = null): Monster[] {
    const list = this.monsters.filter(m => !m.dead && m.pos.z >= ENGAGE_MIN_Z && // V16: не стреляем за край экрана
      (!exclude || !exclude.has(m)));
    list.sort((a, b) => (b.pos.z + (b.boss ? 0.5 : 0)) - (a.pos.z + (a.boss ? 0.5 : 0)));
    return list.slice(0, n);
  }
  unitDamage(u: Unit): { dmg: number; crit: boolean } {
    let dmg = (u.hybrid ? 5 * Math.pow(2.55, Math.min(u.tier, 12) - 1) * u.hybrid.dmg * 0.8 : unitBaseDamage(u.tier)) * this.st.dmgMul * u.syn.dmg;
    if (u.tier > 12) dmg *= Math.pow(1.6, u.tier - 12); // бесконечный оверрайв архонта
    if (u.golden) dmg *= GOLDEN_MUL;
    if (u.hybrid?.triple) dmg *= TRIPLE_DPS_BONUS; // V9: бонус тройного синтеза
    dmg *= u.ovDmg || 1; // V16: скорострельность сверх ×3.2 → урон
    const cr = critResolve(this.st.crit + u.syn.crit + (u.hybrid?.crit || 0), this.st.critMul);
    const crit = Math.random() < cr.chance;
    if (crit) dmg *= cr.mul;
    return { dmg, crit };
  }
  hit(m: Monster, dmg: number, crit: boolean, knock: number, from?: THREE.Vector3, showText = true) {
    if (m.dead) return;
    if (m.slow > 0) dmg *= 1.25; // раскол льда
    if (m.armor > 0) dmg *= 1 - m.armor; // V11: броня панцирника
    if (m.shredT && m.shredT > 0) dmg *= 1 + (m.shred || 0); // разъеденная броня
    if (m.resist > 0 && !m.raid) { const cu = this.curUnit; dmg *= 1 - m.resist * armorPierce({ hybrid: !!(cu && cu.hybrid), golden: !!(cu && cu.golden), noUnit: !cu, slowed: m.slow > 0, corroded: (m.shredT || 0) > 0 }); } // V14: броня растёт с волной — гибриды, лёд и яд пробивают
    const bo = this.perk('bounty'); if (bo && (m.boss || m.kind === 'golem')) dmg *= 1 + 0.5 * bo;
    if (crit) { const cr = this.perk('critres'); if (cr) for (const k in this.skillCd) this.skillCd[k] = Math.max(0, this.skillCd[k] - 0.4 * cr); }
    if (m.boss) dmg *= 1 + 0.15 * node('slayer');
    if (m.aegis > 0) { // V15: щит Эгиды жреца поглощает урон раньше здоровья
      const ab = Math.min(m.aegis, dmg); m.aegis -= ab; dmg -= ab; knock *= 0.4;
      if (m.aegis <= 0) { const at = _v.copy(m.pos).setY(m.pos.y + this.headY(m) * 0.55); this.fx.shatter(at, [0x7affff, 0xffd34a, 0xeaffff], 10, 4.5, 0.15); this.fx.ring(at.clone().setY(0.1), 0xffd34a, 2, 0.4); this.fx.text(at.clone().setY(at.y + 1), 'ЭГИДА РАЗБИТА', 'crit'); sfx.shatter(); }
      else if (Math.random() < 0.4) this.fx.spark(_v.copy(m.pos).setY(m.pos.y + this.headY(m) * 0.55), _v2.set((Math.random() - 0.5) * 2, 1.5, -1.5), Math.random() < 0.5 ? 0x7affff : 0xffd34a, 0.15, 0.3);
      if (dmg <= 0) { m.flash = 0.45; return; }
    }
    if (m.shieldHp > 0) {
      const ab = Math.min(m.shieldHp, dmg); m.shieldHp -= ab; dmg -= ab; knock *= 0.25; this.fx.shieldHit(m.vis.shield);
      if (m.shieldHp <= 0) this.shatterShield(m);
      else if (Math.random() < 0.3) this.fx.spark(_v.copy(m.pos).setY(1.2), _v2.set(0, 2, -2), 0x7ae8ff, 0.16, 0.25);
      if (dmg <= 0) { m.flash = 0.4; return; }
    }
    this.dmgAcc += dmg;
    if (this.curUnit) this.curUnit.damageDealt += dmg;
    if (m.raid) {
      if (this.raid) this.raid.dmg += dmg;
      m.flash = 1; m.squash = 1;
      if (showText && (crit || Math.random() < 0.3)) this.fx.text(_v.copy(m.pos).setY(m.pos.y + 3.4), (crit ? '💥' : '') + fmt(dmg), crit ? 'crit' : 'dmg');
      return;
    }
    m.hp -= dmg; m.flash = 1; m.squash = 1;
    if (m.boss && m.phase === 1 && m.hp > 0 && m.hp < m.maxHp * 0.5) this.enrage(m);
    const ex = node('execute'); if (ex && !m.boss && m.hp > 0 && m.hp < m.maxHp * 0.04 * ex) { m.hp = 0; this.fx.burst(_v.copy(m.pos).setY(0.8), 0xffffff, 10, 4, 0.1, 0.3, 0); }
    const k = knock * this.st.blast / m.mass;
    this.applyHitStatus(m, dmg, crit, k, showText);
    if (k > 0.4) {
      const dirX = from ? Math.sign(m.pos.x - from.x) * 0.3 : 0;
      m.vel.z -= k * 0.9; m.vel.y += Math.min(9, k * 1.2); m.vel.x += dirX * k;
      m.spin.set((Math.random() - 0.5) * k * 2, (Math.random() - 0.5) * k, 0);
      m.air = true;
    }
    if (showText) this.popDmg(m, dmg, crit);
    m.lastK = k;
    if (m.hp <= 0) this.kill(m, k);
  }
  splash(center: THREE.Vector3, radius: number, dmg: number, crit: boolean, knock: number, primary?: Monster) {
    const se = this.perk('seismic');
    radius *= 1 + 0.45 * se; knock *= 1 + 0.45 * se;
    const gv = this.perk('gravity');
    if (gv > 0) for (const m of this.monsters) {
      if (m.dead || m.boss) continue;
      const dd = Math.hypot(m.pos.x - center.x, m.pos.z - center.z);
      if (dd < radius * 2.2 && dd > 0.3) { const f = Math.min(0.85, 0.22 * gv); m.pos.x += (center.x - m.pos.x) * f; m.pos.z += (center.z - m.pos.z) * f; }
    }
    if (se > 0 && radius > 1.8) this.fx.ring(center, 0xffc080, radius * 1.3, 0.35);
    for (const m of this.monsters) {
      if (m.dead) continue;
      const d = Math.hypot(m.pos.x - center.x, m.pos.z - center.z);
      if (d <= radius + m.def.size * 0.6) {
        const f = m === primary ? 1 : 0.7;
        this.hit(m, dmg * f, crit, knock * (1 - d / (radius * 1.6)), center, m === primary);
      }
    }
  }
  kill(m: Monster, k: number) {
    if (m.champ && !m.dead) { this.fx.coinBurst(_v.copy(m.pos).setY(1.2), 18); this.fx.ring(_v2.copy(m.pos).setY(0.15), 0xffc83a, 4, 0.5); this.fx.shake(0.12); }
    m.dead = true; m.deathT = 0; m.air = true;
    if (m.kind === 'matryoshka' && m.stage > 1 && !m.raid) this.splitMatryoshka(m);
    if (m.kind === 'bomber') this.bomberBlast(m);
    m.killEl = this.curEl || (m.slow > 0 ? 'cryo' : m.burn > 0 ? 'pyro' : '');
    m.vel.set((Math.random() - 0.5) * 4, 7 + Math.random() * 4 + Math.min(8, k), -4 - Math.random() * 4 - Math.min(10, k));
    m.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14);
    let g = m.gold * this.st.goldMul;
    const sh = this.perk('shrapnel'); if (sh && k > 1) g *= 1 + 0.35 * sh;
    const bo = this.perk('bounty'); if (bo && (m.boss || m.kind === 'golem')) g *= 1 + 0.5 * bo;
    S.gold += g;
    if (m.caravan) { S.gold += g * 2; const c = 2; S.crystals += c; this.fx.text(_v.copy(m.pos).setY(3.2), '+' + c + ' 💎', 'gold big'); this.fx.coinBurst(_v.copy(m.pos).setY(1), 18); sfx.coinCascade(6); }
    if (m.chest) this.chestBurst(m);
    this.addFever(m.boss ? 0.35 : 0.012);
    const cy = this.perk('cryo');
    if (cy && m.slow > 0) {
      const at = m.pos.clone().setY(0);
      const dmgC = unitBaseDamage(Math.max(1, this.bestTier() - 1)) * this.st.dmgMul * 0.8 * cy;
      for (const o of this.monsters) if (!o.dead && o !== m && Math.hypot(o.pos.x - at.x, o.pos.z - at.z) < 1.8 + cy * 0.3) { o.slow = 2.5; this.hit(o, dmgC, false, 2, at, false); }
      this.fx.burst(at.clone().setY(0.6), 0xbff4ff, 22, 6, 0.14, 0.5, -8, 0.7); this.fx.ring(at, 0x9ff0ff, 2.2, 0.35); sfx.shatter();
    }
    const shp = this.perk('shield');
    if (shp) { this.shieldKills++; if (this.shieldKills >= 15) { this.shieldKills = 0; S.shield = Math.min(this.st.maxHp * 0.6, S.shield + this.st.maxHp * 0.08 * shp); this.fx.text(new THREE.Vector3(0, 3, WALL_Z), '+🛡️ щит', 'gold'); sfx.shield(); } }
    if (m.kind === 'titan') { const c = Math.max(1, Math.round(2 * this.st.cryMul)); S.crystals += c; this.fx.text(_v.copy(m.pos).setY(3), '+' + c + ' 💎', 'gold big'); this.fx.coinBurst(_v.copy(m.pos).setY(1), 14); }
    addStat('kills'); this.xp(1);
    this.combo++; this.comboT = 3.5; if (this.combo > this.comboBest) this.comboBest = this.combo;
    if (this.combo % 25 === 0) this.overdrive();
    if (!m.event) this.waveKills++;
    if (this.blitz) this.blitz.kills++;
    if (m.boss || m.kind === 'goblin' || Math.random() < 0.25) this.fx.text(_v.copy(m.pos).setY(2), '+' + fmt(g) + ' 🪙', 'gold');
    if (m.boss) this.onBossKilled(m);
    sfx.hit();
  }
  /** V11: Матрёшка — каскадный распад 3 → 3 → 3 с параболическими прыжками потомков. */
  splitMatryoshka(m: Monster) {
    const alive = this.monsters.filter(x => !x.dead).length;
    let n = 3, boost = 1;
    if (alive > 85) { n = 2; boost = 1.5; }
    if (alive > 120) { n = 1; boost = 2.2; }
    const ns = m.stage - 1;
    for (let i = 0; i < n; i++) {
      this.spawnMonster('matryoshka', true, 1, { stage: ns, hpMul: boost, goldMul: boost, kid: true });
      const c = this.monsters[this.monsters.length - 1];
      const dirx = n === 3 ? i - 1 : n === 2 ? i - 0.5 : 0;
      c.pos.set(m.pos.x + dirx * 0.2, Math.max(0.4, m.pos.y + 0.5), m.pos.z);
      c.air = true; c.popIn = 0; c.wob = Math.random() * 6;
      c.vel.set(dirx * 3.4 + (Math.random() - 0.5) * 0.7, 6.2 + Math.random() * 1.6, -0.6 + Math.random() * 2.6);
      c.vis.root.rotation.set(0, Math.PI, 0);
    }
    const at = _v.copy(m.pos).setY(m.pos.y + 0.9);
    const sc = STAGES[m.stage].scale;
    this.fx.burst(at, 0xff5a4a, 22, 6, 0.12, 0.5, -6, 0.9); this.fx.burst(at, 0xffd34a, 16, 5, 0.1, 0.6, -5, 1);
    this.fx.ring(_v2.copy(m.pos).setY(0.2), 0xffd34a, 2.0 * sc + 0.8, 0.35);
    this.fx.flash(at, 0xffe9a0, 1.2 * sc + 0.4, 0.12);
    sfx.pop(); if (m.stage >= 3) this.fx.shake(0.06 * m.stage);
    this.hooks.toast && m.stage === 4 && this.hooks.toast('🪆 Мега-Матрёшка разлетелась на 3 больших!');
  }
  /** V11: Панцирник сбрасывает панцирь при HP < 50%: ярость, скорость ×1.65, броня исчезает. */
  shedShell(m: Monster) {
    m.shedDone = true; m.armor = 0; m.speed *= 1.65; m.vis.root.userData.rage = 1; m.vis.root.scale.multiplyScalar(0.92);
    const at = _v.copy(m.pos).setY(m.pos.y + 0.9);
    this.fx.deathShatter(at, [0xc8ccd6, 0x3a3a44, 0xf4ead2], '', 0.34, false);
    this.fx.burst(at, 0xff3a2a, 24, 7, 0.12, 0.5, -4, 1); this.fx.ring(_v2.copy(m.pos).setY(0.2), 0xff3a2a, 3.2, 0.45);
    this.fx.text(_v2.copy(m.pos).setY(m.pos.y + 2.8), 'ПАНЦИРЬ СЛОМАН!', 'crit');
    sfx.shell(); this.fx.shake(0.12); m.flash = 1;
  }
  debugMatryoshka() {
    const z0 = this.world.tileWorld(0).z;
    for (const [k, x, dz] of [['matryoshka', -1.4, -9], ['shellshed', 0, -11], ['brood', 1.5, -9]] as const) {
      this.spawnMonster(k, true, 1, k === 'matryoshka' ? { stage: 3 } : {});
      const m = this.monsters[this.monsters.length - 1]; m.pos.set(x, 0, z0 + dz); m.popIn = 1;
    }
  }
  /** V13: высота «головы» для эффектов над врагом */
  headY(m: Monster) {
    const k = m.kind;
    const h = k === 'titan' ? 2.5 : k === 'golem' || k === 'shield' ? 2.0 : k === 'matryoshka' ? 2.1 : k === 'flyer' ? 1.9 : k === 'bomber' ? 2.5 : k === 'blinker' ? 2.0 : k === 'shaman' ? 2.1 : k === 'caster' ? 2.6 : k === 'raider' ? 1.5 : k === 'slime' || k === 'mite' ? 1.1 : k === 'boss' ? 3.4 : 1.7;
    return h * m.vis.root.scale.x + (k === 'flyer' ? 0.6 : k === 'raider' ? 1.15 : 0);
  }
  /** V13: реакция на попадание (отдача, искры) и накладываемые состояния */
  applyHitStatus(m: Monster, dmg: number, crit: boolean, k: number, show: boolean) {
    m.recoil = Math.min(1, Math.max(m.recoil, 0.5 + Math.min(0.5, k * 0.1 + (crit ? 0.2 : 0))));
    const el = this.curEl;
    if (show) {
      const col = el === 'pyro' ? 0xff8a2a : el === 'cryo' ? 0xaaf0ff : el === 'volt' ? 0xffe14a : el === 'acid' ? 0x9aff5a : 0xfff0b0;
      this.fx.burst(_v.copy(m.pos).setY(0.5 + this.headY(m) * 0.35), col, crit ? 7 : 4, 3.6, 0.09, 0.24, -6, 0.6);
    }
    if (m.boss || m.dead) return;
    if (el === 'pyro' && m.burn <= 0.6) { m.burn = 2.8; m.burnDps = Math.max(m.burnDps, dmg * 0.12); }
    else if (el === 'cryo') m.slow = Math.max(m.slow, 2.4);
    else if (el === 'acid') { m.shred = Math.max(m.shred || 0, 0.12); m.shredT = Math.max(m.shredT || 0, 3); }
    if (m.stunCd <= 0 && m.stunT <= 0) {
      if ((el === 'volt' && Math.random() < 0.2) || (crit && k >= 1 && Math.random() < 0.15)) { this.stunMonster(m, 0.8 + Math.random() * 0.3); return; }
    }
    if (m.dazeT <= 0 && m.stunT <= 0 && (k > 1.3 || (crit && Math.random() < 0.4) || (el === 'explosive' && Math.random() < 0.25))) this.dazeMonster(m, 0.45 + Math.random() * 0.35);
  }
  stunMonster(m: Monster, t: number) {
    if (m.boss || m.dead) return;
    m.stunT = t; m.stunCd = t + 2.4; m.dazeT = 0;
    const at = _v.copy(m.pos).setY(this.headY(m));
    this.fx.burst(at, 0xffe14a, 9, 3.2, 0.1, 0.4, 0, 0.7); this.fx.ring(_v2.copy(m.pos).setY(0.15), 0xffe14a, 1.1 * m.vis.root.scale.x + 0.4, 0.35);
    this.fx.text(_v.copy(m.pos).setY(this.headY(m) + 0.6), '⚡ ОГЛУШЁН', 'crit');
  }
  dazeMonster(m: Monster, t: number) {
    if (m.boss || m.dead) return;
    m.dazeT = t;
    this.fx.burst(_v.copy(m.pos).setY(this.headY(m)), 0xfff08a, 6, 2.4, 0.09, 0.35, 0, 0.5);
    this.fx.text(_v.copy(m.pos).setY(this.headY(m) + 0.5), '💫', 'crit');
  }
  /** V13: Подрывник — при гибели взрывается, нанося урон соседям */
  bomberBlast(m: Monster) {
    const at = _v.copy(m.pos).setY(0.5).clone();
    const dmg = m.maxHp * 0.22, R = 2.6;
    this.fx.explosion(at, 0xffe14a, 0xff5a1a, 1.5, 0x3a3030);
    this.fx.ring(at.clone().setY(0.2), 0xffb02a, R, 0.5); this.fx.ring(at.clone().setY(0.2), 0xff5a2a, R * 0.7, 0.4);
    this.fx.shake(0.28); sfx.boom(false);
    this.fx.text(at.clone().setY(2.6), '💥 ' + fmt(dmg), 'gold big');
    this.bomberBlasts++;
    const prev = this.curEl; this.curEl = 'explosive';
    for (const o of [...this.monsters]) {
      if (o === m || o.dead) continue;
      const d = Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z);
      if (d <= R + o.def.size * 0.4) { this.fx.text(_v2.copy(o.pos).setY(1.9), '💥', 'hurt'); this.hit(o, dmg, false, 4, at, false); if (!o.dead && !o.boss) this.dazeMonster(o, 0.6); }
    }
    this.curEl = prev;
  }
  /** V13: Мерцающий сталкер — фазовый скачок вперёд */
  blinkMonster(m: Monster) {
    const from = _v.copy(m.pos).setY(0.9).clone();
    this.fx.burst(from, 0x7ae8ff, 16, 4, 0.11, 0.45, -1, 0.8); this.fx.burst(from, 0xb08aff, 12, 3, 0.1, 0.5, -1, 0.8);
    this.fx.ring(from.clone().setY(0.15), 0x9a7aff, 1.8, 0.4);
    m.pos.z = Math.min(WALL_Z - 1.2, m.pos.z + 2.2);
    const to = _v.copy(m.pos).setY(0.9).clone();
    this.fx.burst(to, 0x7ae8ff, 16, 4, 0.11, 0.45, -1, 0.8); this.fx.burst(to, 0xe0c8ff, 10, 3, 0.09, 0.4, -1, 0.8);
    this.fx.ring(to.clone().setY(0.15), 0x7ae8ff, 1.5, 0.35);
    m.shimT = 0.45; m.blinks++; this.blinkCount++; sfx.whoosh();
  }
  debugNewEnemies() {
    const z0 = this.world.tileWorld(0).z;
    for (const [k, x, dz] of [['bomber', -1.5, -8], ['bomber', -0.5, -8.6], ['blinker', 1.5, -9], ['matryoshka', 0.2, -10.8]] as const) {
      this.spawnMonster(k, true, 1, k === 'matryoshka' ? { stage: 3 } : {});
      const m = this.monsters[this.monsters.length - 1]; m.pos.set(x, 0, z0 + dz); m.popIn = 1;
    }
    this.spawnMonster('boss', true, 1);
    const b = this.monsters[this.monsters.length - 1]; b.pos.set(0, 0, z0 - 14);
  }
  debugV15() {
    const z0 = this.world.tileWorld(0).z;
    const put = (k: MonsterKind, x: number, dz: number, opt: { champ?: boolean } = {}) => { this.spawnMonster(k, true, 1, opt); const m = this.monsters[this.monsters.length - 1]; m.pos.set(x, 0, z0 + dz); m.popIn = 1; return m; };
    const c = put('caster', 0, -9.5); c.castT = 0.8;
    put('brute', -1.8, -8.6); put('golem', 1.7, -8.4); put('shield', 0.3, -7.6);
    put('raider', 1.4, -11.5); put('brute', -1.4, -11.8, { champ: true });
  }
  burstMonster(m: Monster) {
    const pal = BIOMES[biomeIndexForWave(S.wave)].monster;
    const colors = m.kind === 'goblin' ? [0xffcc33, 0xffe58a] : m.kind === 'golem' ? [0x8a8f99, pal[2]] : [pal[m.kind === 'slime' ? 0 : 1], 0xffffff, pal[2]];
    const n = m.boss ? 40 : m.kind === 'golem' ? 14 : 9;
    _v.copy(m.pos).setY(Math.max(0.4, m.pos.y + 0.4));
    void n;
    this.fx.deathShatter(_v, colors, m.killEl || '', m.kind === 'golem' || m.kind === 'titan' ? 0.38 : 0.28, m.boss);
    if (m.boss) this.fx.explosion(_v, 0xffb040, 0xffffff, 2.6);
    this.fx.coinBurst(_v, m.boss ? 24 : m.kind === 'goblin' ? 16 : 2 + Math.floor(Math.random() * 3));
    if (m.boss) { this.fx.ring(_v, 0xffd34a, 7, 0.8); this.fx.decal(_v, 3); this.fx.shake(0.7); sfx.boom(true); sfx.coinCascade(8); this.juice(0.07, 1); }
    else sfx.boom(false);
  }
  onBossKilled(m: Monster) {
    addStat('bosses'); this.xp(25); addPass(25);
    this.slowMo(0.42);
    this.boss = null;
    const rf = node('reinf'); if (rf) { const e = this.emptySlots()[0]; if (e !== undefined) setTimeout(() => { if (!this.units[e]) { this.spawnUnit(this.st.spawnTier + rf, e, true); this.hooks.toast('🎖️ Подкрепление: T' + (this.st.spawnTier + rf)); } }, 600); }
    if (S.difficulty === 3) { S.relicShards += 5; this.hooks.toast('🔷 +5 осколков (Бездна)'); }
    const bi = biomeIndexForWave(S.wave);
    const crystals = bossGems(S.wave, bi, S.difficulty, this.st.cryMul);
    const gold = goldPerKill(S.wave) * 40 * this.st.goldMul;
    let relic: RelicId | null = null;
    const chance = (S.bestiary.filter(b => b.startsWith('boss')).length <= 1 && stat('bosses') <= 1) ? 1 : (0.22 + this.st.luck * 0.03 + S.difficulty * 0.12) * (1 + 0.1 * node('fortune'));
    if (Math.random() < chance) relic = this.rollRelic();
    setTimeout(() => this.hooks.bossChest(gold, crystals, relic), 900);
  }
  rollRelic(): RelicId { return rollRelicId(); }

  /** V8: дополнительные слои выстрела для высоких тиров (дым, ударная волна, хроматический обод). */
  tierMuzzle(u: Unit, mz: THREE.Vector3, dir: THREE.Vector3, color: number, tf: number) {
    if (u.tier >= 4) this.fx.smoke(_tm.copy(mz).addScaledVector(dir, 0.3), _tm2.set(dir.x * 0.8, 0.6, dir.z * 0.8), 0.18 * tf, 0.7);
    if (u.tier >= 7) { this.fx.flash(mz, color, 1.4 * tf, 0.09); if (u.shots % 2 === 0) this.fx.ring(_tm.copy(mz).setY(0.9), color, 1.2 * tf, 0.3); }
    if (u.tier >= 10) {
      this.fx.flash(_tm.copy(mz).addScaledVector(dir, 0.5), 0xfff2d8, 1.15 * tf, 0.06);
      if (u.shots % 3 === 0) { this.fx.ring(_tm.copy(mz).setY(0.95), 0xffffff, 2.2 * tf, 0.4, 2); this.fx.burst(mz, color, 10, 5, 0.08, 0.3, -3); }
      this.fx.smoke(_tm.copy(mz).addScaledVector(dir, 0.6), _tm2.set(dir.x * 1.2, 0.9, dir.z * 1.2), 0.3 * tf, 0.9, 0x8a8480);
    }
  }
  /** V8: импакт по тиру — многослойный взрыв и искры у T7+. */
  tierImpact(tier: number, at: THREE.Vector3, c1: number, c2: number) {
    if (tier < 7) return;
    const tf = this.tierFx(tier);
    this.fx.explosion(_tm.copy(at).setY(Math.max(0.5, at.y)), c1, c2, 0.45 * tf, 0x5e5856);
    if (tier >= 10) { this.fx.ring(_tm.copy(at).setY(0.2), c1, 2.6 * tf, 0.45, 2); this.fx.burst(_tm.copy(at).setY(0.8), c2, 14, 6, 0.09, 0.35, -5); }
  }
  fire(u: Unit, target: Monster, echo = false) {
    if (u.hybrid) { this.fireHybrid(u, target, echo); return; }
    const d = unitDef(u.tier);
    this.curEl = KIND_EL[d.kind]; this.curUnit = u;
    const muzzle = u.vis.muzzle.getWorldPosition(new THREE.Vector3());
    _v2.copy(target.pos).setY(target.pos.y + 0.6).sub(muzzle).normalize();
    const gunK = d.kind === 'shell' || d.kind === 'mech' || d.kind === 'rail' || d.kind === 'bolt' || d.kind === 'rocket' || d.kind === 'mortar' || d.kind === 'flame';
    const tf = this.tierFx(u.tier);
    this.fx.muzzleBlast(muzzle, _v2, d.glow, (gunK ? (d.kind === 'mech' ? 0.6 : d.kind === 'bolt' ? 0.5 : 1.1 + Math.min(0.8, u.tier * 0.06)) : 0.5) * tf, d.kind === 'shell' || d.kind === 'mech' || d.kind === 'rail' || d.kind === 'mortar');
    this.tierMuzzle(u, muzzle, _v2, d.glow, tf);
    if (d.kind === 'shell' || d.kind === 'mech') this.fx.casing(muzzle.clone().addScaledVector(_v2, -0.5), u.shots % 2 ? 1 : -1, 0.95);
    if (!echo && setActive('storm') && ++this.stormN % 6 === 0) {
      let prev = muzzle.clone().setY(muzzle.y + 4); const hitS = new Set<Monster>(); let cur: Monster | null = target;
      for (let i = 0; i < 3 && cur; i++) { const to = cur.pos.clone().setY(cur.pos.y + 0.6); this.fx.lightning(prev, to, 0x7ae0ff, 0.09); this.hit(cur, unitBaseDamage(this.bestTier()) * this.st.dmgMul * 1.5, true, 2, prev); hitS.add(cur); prev = to;
        let best: Monster | null = null, bd = 7; for (const m of this.monsters) if (!m.dead && !hitS.has(m)) { const dd = m.pos.distanceTo(cur.pos); if (dd < bd) { bd = dd; best = m; } } cur = best; }
      sfx.zap();
    }
    if (!echo) {
      const dbl = this.perk('double');
      if (dbl && Math.random() < 0.25 * dbl) setTimeout(() => { if (this.units[u.idx] === u && !target.dead) this.fire(u, target, true); }, 90);
      this.shotCounter++;
      const mt = this.perk('meteor');
      if (mt && this.shotCounter % 12 === 0) this.meteor(target, mt);
    }
    const { dmg, crit } = this.unitDamage(u);
    const splash = d.splash * u.syn.radius * (d.splash ? this.st.blast : 1);
    u.recoil = u.tier >= 10 ? 1.45 : u.tier >= 7 ? 1.2 : 1; u.shots++;
    sfx.shot(d.kind);
    const proj = (o: Partial<Projectile>) => {
      const p: Projectile = { kind: d.kind, pos: muzzle.clone(), vel: new THREE.Vector3(), target, aim: target.pos.clone(), dmg, splash, knock: d.knock, color: d.glow, size: 0.1, life: 3, homing: 0, crit, tier: u.tier, src: u, ...o };
      if (!o.arc) {
        _v.copy(target.pos).setY(target.pos.y + 0.6).sub(p.pos).normalize();
        if (!o.vel) p.vel.copy(_v).multiplyScalar(24);
      }
      this.projectiles.push(p);
      return p;
    };
    switch (d.kind) {
      case 'bolt': proj({ size: 0.09, homing: 8 }); this.fx.burst(muzzle, d.glow, 2, 1.5, 0.06, 0.15, 0); break;
      case 'shell': {
        for (const off of [-0.18, 0.18]) { const p = proj({ size: 0.13, homing: 4, dmg: dmg * 0.6, color: 0xffb040 }); p.pos.x += off; }
        this.fx.burst(muzzle, 0xffd080, 5, 2, 0.1, 0.2, 0); break;
      }
      case 'flame': proj({ size: 0.2, homing: 5, color: 0xff7a1a }); this.fx.burst(muzzle, 0xff8a2a, 8, 2.5, 0.14, 0.3, 2); break;
      case 'frost': proj({ size: 0.15, homing: 6, color: 0x9ff0ff }); break;
      case 'tesla': {
        let prev = muzzle; let cur: Monster | null = target; const hitSet = new Set<Monster>(); let mult = 1;
        const chainN = 3 + 2 * this.perk('chain');
        for (let i = 0; i < chainN && cur; i++) {
          const to = cur.pos.clone().setY(cur.pos.y + 0.6 * (cur.boss ? 2 : 1));
          this.fx.lightning(prev, to, 0x8fd0ff, 0.07);
          this.hit(cur, dmg * mult, crit, d.knock, prev);
          this.fx.burst(to, 0xbfe8ff, 6, 3, 0.08, 0.25, 0);
          hitSet.add(cur); prev = to; mult *= 0.8;
          let best: Monster | null = null, bd = 6;
          for (const m of this.monsters) if (!m.dead && !hitSet.has(m)) { const dd = m.pos.distanceTo(cur.pos); if (dd < bd) { bd = dd; best = m; } }
          cur = best;
        }
        break;
      }
      case 'rocket': {
        for (let i = 0; i < 3; i++) {
          const p = proj({ size: 0.12, homing: 5, color: 0xff6a3a, dmg: dmg / 3 * 1.4, life: 4 });
          p.vel.set((i - 1) * 4, 7 + Math.random() * 2, -6);
          p.pos.x += (i - 1) * 0.2;
        }
        break;
      }
      case 'rail': {
        _v.copy(target.pos).setY(0.7).sub(muzzle).setY(0).normalize();
        const end = muzzle.clone().addScaledVector(_v, 48).setY(0.7);
        this.fx.beam(muzzle, end, 0xff6bff, 0.18, 0.25);
        this.fx.beam(muzzle, end, 0xffffff, 0.06, 0.2);
        for (const m of this.monsters) {
          if (m.dead) continue;
          // расстояние от монстра до линии луча в плоскости XZ
          const ax = m.pos.x - muzzle.x, az = m.pos.z - muzzle.z;
          const t = ax * _v.x + az * _v.z; if (t < 0) continue;
          const px = ax - _v.x * t, pz = az - _v.z * t;
          if (Math.hypot(px, pz) < 0.75 + m.def.size * 0.5) { this.hit(m, dmg, crit, d.knock, muzzle); this.fx.burst(m.pos.clone().setY(0.8), 0xff8aff, 5, 3, 0.08, 0.25, 0); }
        }
        break;
      }
      case 'mortar': {
        const to = target.pos.clone();
        to.z += target.speed * 1.0; // упреждение
        proj({ size: 0.26, color: 0xb080ff, arc: { from: muzzle.clone(), to, t: 0, dur: 1.0, h: 6 } });
        break;
      }
      case 'solar': {
        const to = target.pos.clone().setY(0);
        const from = to.clone().add(new THREE.Vector3(2, 26, -4));
        this.fx.beam(from, to, 0xffe27a, 0.6, 0.35); this.fx.beam(from, to, 0xffffff, 0.22, 0.3);
        this.fx.ring(to, 0xffd34a, splash * 1.2, 0.5);
        this.fx.burst(to.clone().setY(0.3), 0xffe27a, 18, 6, 0.14, 0.5, -4, 0.9);
        this.splash(to, splash, dmg, crit, d.knock, target);
        break;
      }
      case 'mech': {
        if (u.shots % 8 === 0) { const p = proj({ size: 0.14, homing: 6, color: 0xff6a3a, dmg: dmg * 4, splash: 1.6, knock: 5 }); p.vel.set(0, 6, -8); p.kind = 'rocket'; }
        else { const side = u.shots % 2 ? 1 : -1; const p = proj({ size: 0.07, homing: 3, color: 0x5affc8 }); p.pos.x += side * 0.9 - 0.45; p.vel.multiplyScalar(1.4); }
        break;
      }
      case 'nova': {
        const to = target.pos.clone().setY(0);
        this.fx.ring(to, 0x7ad8ff, splash, 0.6); this.fx.ring(to, 0xffffff, splash * 0.7, 0.45);
        this.fx.beam(muzzle, to.clone().setY(0.6), 0xbfe8ff, 0.12, 0.2);
        this.fx.burst(to.clone().setY(0.5), 0xbfe8ff, 24, 7, 0.12, 0.5, 0, 0.3);
        this.splash(to, splash, dmg, crit, d.knock, target);
        break;
      }
      case 'archon': {
        const tg = this.frontTargets(5 + Math.min(5, u.tier - 12) + 2 * this.perk('chain'));
        for (const t of tg) {
          const to = t.pos.clone().setY(t.pos.y + 0.7);
          this.fx.beam(muzzle, to, 0xff7af0, 0.12, 0.22); this.fx.beam(muzzle, to, 0xfff07a, 0.04, 0.18);
          this.hit(t, dmg, crit, d.knock, muzzle);
          this.fx.burst(to, 0xff9af0, 6, 3, 0.1, 0.3, 0);
        }
        break;
      }
    }
  }

  // ================= V5: бой гибридов =================
  /** Наложить статусы гибрида (горение/заморозка/разъедание) и нанести удар. */
  hitEl(m: Monster, dmg: number, crit: boolean, knock: number, from: THREE.Vector3 | undefined, h: HybridDef, show = true) {
    if (m.dead) return;
    this.statusEl(m, dmg, h);
    if (h.id === 'thermo' && m.burn > 0 && m.slow > 0) { dmg *= 2; if (Math.random() < 0.3) this.fx.billow(_v.copy(m.pos).setY(0.8), 0.4, 0xffffff, 0.9); }
    this.hit(m, dmg, crit, knock, from, show);
  }
  statusEl(m: Monster, dmg: number, h: HybridDef) {
    if (h.slow) m.slow = Math.max(m.slow, h.slow);
    if (h.burn) { m.burn = 3; m.burnDps = Math.max(m.burnDps, dmg * h.burn * 0.45); }
    if (h.shred) { m.shred = Math.max(m.shred || 0, h.shred); m.shredT = 3; }
  }
  splashEl(at: THREE.Vector3, r: number, dmg: number, crit: boolean, knock: number, h: HybridDef, primary?: Monster) {
    for (const m of this.monsters) if (!m.dead && Math.hypot(m.pos.x - at.x, m.pos.z - at.z) <= r + m.def.size * 0.6) this.statusEl(m, dmg, h);
    this.splash(at, r, dmg, crit, knock, primary);
  }
  nearest(from: THREE.Vector3, exclude: Set<Monster>, maxD = 7): Monster | null {
    let best: Monster | null = null, bd = maxD;
    for (const m of this.monsters) if (!m.dead && !exclude.has(m)) { const dd = m.pos.distanceTo(from); if (dd < bd) { bd = dd; best = m; } }
    return best;
  }
  chainFrom(start: THREE.Vector3, first: Monster, n: number, dmg: number, crit: boolean, h: HybridDef, width = 0.08) {
    let prev = start.clone(); let cur: Monster | null = first; const hs = new Set<Monster>(); let mult = 1;
    for (let i = 0; i < n && cur; i++) {
      const to = cur.pos.clone().setY(cur.pos.y + 0.6 * (cur.boss ? 2 : 1));
      this.fx.lightning(prev, to, i % 2 ? h.c2 : h.c1, width);
      this.fx.burst(to, h.c2, 5, 3, 0.08, 0.25, 0);
      this.hitEl(cur, dmg * mult, crit, 1.5, prev, h, i === 0);
      hs.add(cur); prev = to; mult *= 0.85;
      cur = this.nearest(cur.pos, hs, 6.5);
    }
  }
  fireHybrid(u: Unit, target: Monster, echo = false) {
    const h = u.hybrid!;
    const el = elOfHybrid(h); this.curEl = el; this.curUnit = u;
    const muzzle = u.vis.muzzle.getWorldPosition(new THREE.Vector3());
    const dir = new THREE.Vector3().copy(target.pos).setY(target.pos.y + 0.6).sub(muzzle).normalize();
    const epic = h.legendary ? 1.6 : h.triple ? 1.45 : 1;
    const heavy = h.style === 'shrapnel' || h.style === 'cluster' || h.style === 'meteor' || h.style === 'homing' || h.style === 'ricochet';
    const htf = this.tierFx(u.tier);
    this.fx.muzzleBlast(muzzle, dir, h.c1, (heavy ? 1.2 : 0.7) * epic * htf, heavy);
    this.tierMuzzle(u, muzzle, dir, h.c2, htf * (h.legendary ? 1.2 : 1));
    this.fx.flash(muzzle, h.c2, 0.8 * epic, 0.1);
    if (h.triple) { // V9: тройная дульная вспышка — три стихии сходятся в стволе
      const c3 = h.c3 ?? 0xffffff, side = _tm2.set(-dir.z, 0, dir.x).normalize();
      for (let k = 0; k < 3; k++) { const ang = k / 3 * Math.PI * 2 + this.time * 6; this.fx.flash(_tm.copy(muzzle).addScaledVector(side, Math.cos(ang) * 0.22).add(_v.set(0, Math.sin(ang) * 0.22, 0)), [h.c1, h.c2, c3][k], 0.55 * htf, 0.09); }
      if (u.shots % 3 === 0) this.fx.ring(_tm.copy(muzzle).setY(1.0), c3, 1.4 * htf, 0.35, 2);
    }
    if (h.style === 'shrapnel') this.fx.casing(muzzle.clone().addScaledVector(dir, -0.5), u.shots % 2 ? 1 : -1, 0.95);
    if (!echo) {
      const dbl = this.perk('double');
      if (dbl && Math.random() < 0.25 * dbl) setTimeout(() => { if (this.units[u.idx] === u && !target.dead) this.fire(u, target, true); }, 90);
      this.shotCounter++;
      const mt = this.perk('meteor'); if (mt && this.shotCounter % 12 === 0) this.meteor(target, mt);
    }
    const { dmg, crit } = this.unitDamage(u);
    u.recoil = 1; u.shots++;
    sfx.shot(ARCH[h.archA].kind);
    const splash = (h.splash || 1.2) * u.syn.radius * this.st.blast;
    const knock = h.legendary ? 4 : 2.5;
    const tp = target.pos.clone();
    const proj = (o: Partial<Projectile>) => {
      const p: Projectile = { kind: 'bolt', pos: muzzle.clone(), vel: new THREE.Vector3(), target, aim: tp.clone(), dmg, splash, knock, color: h.c1, size: 0.12, life: 3, homing: 0, crit, hy: h, el, src: u, ...o };
      if (!o.arc && !o.vel) p.vel.copy(dir).multiplyScalar(26);
      this.projectiles.push(p); return p;
    };
    const arcTo = (to: THREE.Vector3, size: number, dur: number, hgt: number, o: Partial<Projectile> = {}) => proj({ size, arc: { from: muzzle.clone(), to, t: 0, dur, h: hgt }, ...o });
    switch (h.style) {
      case 'shrapnel': {
        const n = h.count || 3;
        for (let i = 0; i < n; i++) { const p = proj({ size: 0.08, homing: 5, dmg: dmg / n * 1.15 }); p.vel.set(dir.x + (Math.random() - 0.5) * 0.12, dir.y + (Math.random() - 0.5) * 0.06, dir.z + (Math.random() - 0.5) * 0.12).multiplyScalar(30); }
        this.fx.beam(muzzle, muzzle.clone().addScaledVector(dir, 3.2), h.c1, 0.035, 0.06);
        break;
      }
      case 'ricochet': { const n = h.count || 1; for (let i = 0; i < n; i++) { const p = proj({ size: h.triple ? 0.12 : 0.11, homing: 8, hops: h.chain || 3, dmg: dmg / n * (n > 1 ? 1.2 : 1) }); if (n > 1) p.vel.set(dir.x + (i - (n - 1) / 2) * 0.08, dir.y, dir.z + (i - (n - 1) / 2) * 0.05).normalize().multiplyScalar(32); } this.fx.beam(muzzle, muzzle.clone().addScaledVector(dir, 2.4), h.c2, 0.04 * (h.triple ? 1.6 : 1), 0.07); break; }
      case 'cluster': { const to = tp.clone(); to.z += target.speed * 0.8; arcTo(to, 0.24, 0.85, 5); break; }
      case 'meteor': {
        const n = h.count || 1;
        for (let i = 0; i < n; i++) { const to = tp.clone(); to.z += target.speed * 1.0; if (i) { to.x += (Math.random() - 0.5) * 3; to.z += (Math.random() - 0.5) * 3; } arcTo(to.setY(0), 0.34, 1.0 + i * 0.15, 8, { dmg: dmg / Math.sqrt(n) }); }
        break;
      }
      case 'homing': {
        const n = h.count || 4;
        for (let i = 0; i < n; i++) { const p = proj({ size: 0.13, homing: 5, dmg: dmg / n * 1.4, life: 4 }); p.vel.set((i - (n - 1) / 2) * 3.5, 7 + Math.random() * 2, -5); this.fx.billow(muzzle, 0.14, 0xd8d8d8, 0.6, new THREE.Vector3((i - 1.5) * 0.8, 0.6, 1)); }
        break;
      }
      case 'cone': {
        const ice = h.id === 'thermo' && u.shots % 2 === 0;
        this.fx.cone(muzzle, dir, ice ? h.c2 : h.c1, ice ? 0xffffff : h.c2, Math.min(9, muzzle.distanceTo(tp) / 2.2), 22);
        const at = tp.clone().setY(0);
        const hh: HybridDef = h.id === 'thermo' ? { ...h, burn: ice ? 0 : h.burn, slow: ice ? h.slow : 0 } : h;
        for (const m of this.monsters) if (!m.dead && Math.hypot(m.pos.x - at.x, m.pos.z - at.z) < splash + m.def.size * 0.6) this.hitEl(m, dmg * (m === target ? 1 : 0.75), crit, 1.2, muzzle, hh, m === target);
        if (u.shots % 3 === 0) this.fx.billow(at.clone().setY(0.6), 0.5, ice ? 0xeaf8ff : 0x7a6a64, 1.0);
        break;
      }
      case 'chain': {
        const sky = !!h.legendary || h.id === 'lightlord' || h.id === 'plasmogrom';
        const start = sky ? tp.clone().add(new THREE.Vector3(0, 14, -3)) : muzzle;
        this.chainFrom(start, target, h.chain || 4, dmg, crit, h, sky ? 0.14 : 0.08);
        if (h.splash) this.fx.explosion(tp.clone().setY(0.6), h.c1, h.c2, h.triple ? 0.95 : 0.6);
        if (h.id === 'plasmogrom') { this.fx.ring(tp.clone().setY(0.15), h.c1, 2.6, 0.5, 2); this.splashEl(tp.clone().setY(0), 1.8, dmg * 0.4, false, 2, h); }
        break;
      }
      case 'beam': {
        const n = h.count || 1;
        const base = new THREE.Vector3(tp.x - muzzle.x, 0, tp.z - muzzle.z).normalize();
        for (let b = 0; b < n; b++) {
          const ang = n > 1 ? (b - (n - 1) / 2) * 0.12 : 0;
          const bd = base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), ang);
          const end = muzzle.clone().addScaledVector(bd, 46).setY(0.7);
          const bc = h.triple ? [h.c1, h.c2, h.c3 ?? 0xffffff][b % 3] : h.c1;
          this.fx.beam(muzzle, end, bc, 0.22 * epic, 0.28); this.fx.beam(muzzle, end, 0xffffff, 0.07 * epic, 0.22); this.fx.beam(muzzle, end, h.triple ? bc : h.c2, 0.12, 0.18);
          for (const m of this.monsters) {
            if (m.dead) continue;
            const ax = m.pos.x - muzzle.x, az = m.pos.z - muzzle.z; const t = ax * bd.x + az * bd.z; if (t < 0) continue;
            if (Math.hypot(ax - bd.x * t, az - bd.z * t) < 0.75 + m.def.size * 0.5) { this.hitEl(m, dmg / Math.sqrt(n), crit, 2, muzzle, h, b === 0); this.fx.burst(_v.copy(m.pos).setY(0.8), h.c2, 5, 3, 0.09, 0.25, -2); }
          }
        }
        if (h.chain) this.chainFrom(tp.clone().setY(0.8), target, h.chain, dmg * 0.5, crit, h);
        if (h.id === 'prismel' && u.shots % 2 === 0) { const at = tp.clone().setY(0.15); this.fx.ring(at, h.c1, 2.2, 0.5); this.fx.ring(at, h.c2, 3.0, 0.6, 2); this.fx.ring(at, h.c3 ?? 0xffffff, 3.8, 0.7); }
        break;
      }
      case 'nova': {
        const at = tp.clone().setY(0);
        this.fx.beam(muzzle, at.clone().setY(0.6), h.c1, 0.14, 0.2);
        this.fx.explosion(at.clone().setY(0.6), h.c1, h.c2, 1.3 * epic, h.slow ? 0xdff2ff : 0x6a5a50);
        this.fx.ring(at, h.c2, splash * 1.3, 0.7, h.slow ? 1 : 0);
        if (h.slow) this.fx.frostNova(at, splash, h.c1, 9);
        if (h.id === 'glacier' || h.id === 'permafrost') this.fx.iceSpikes(at, splash * 1.1, 14, h.id === 'permafrost' ? 0x9affc0 : 0xbff4ff);
        if (h.id === 'steamcat') this.fx.smokeCloud(at.clone().setY(0.5), splash * 0.8, 0xf2f8ff, 9);
        this.splashEl(at, splash, dmg, crit, knock + 2, h, target);
        if (h.chain) for (let i = 0; i < h.chain; i++) { const m = this.monsters[Math.floor(Math.random() * this.monsters.length)]; if (m && !m.dead && m.pos.distanceTo(at) < splash * 2.2) { this.fx.lightning(at.clone().setY(1), m.pos.clone().setY(0.8), h.c2, 0.07); this.hitEl(m, dmg * 0.4, false, 1, at, h, false); } }
        break;
      }
      case 'puddle': { const n = h.count || 1; for (let i = 0; i < n; i++) { const to = tp.clone().setY(0); if (i) { to.x += (Math.random() - 0.5) * 3.2; to.z += (Math.random() - 0.5) * 3.2; } arcTo(to, 0.26, 0.8 + i * 0.12, 4.5, { dmg: dmg / Math.sqrt(n) }); } break; }
      case 'gravity': { const n = h.count || 1; for (let i = 0; i < n; i++) { const to = tp.clone().setY(0); to.z += target.speed * 0.8; if (i) { to.x += (Math.random() - 0.5) * 2.6; to.z += (Math.random() - 0.5) * 2.6; } arcTo(to, h.triple ? 0.36 : 0.3, 0.9 + i * 0.15, 6, { dmg: dmg / Math.sqrt(n) }); } break; }
      case 'orbital': {
        const at = tp.clone().setY(0);
        const from = at.clone().add(new THREE.Vector3(1.5, 28, -4));
        this.fx.orbital(from, at, h.c1, h.c2, 1.15 * epic, !!h.slow);
        if (h.pull) this.pullAt(at, splash * 1.4, h.pull);
        this.splashEl(at, splash, dmg, crit, knock, h, target);
        break;
      }
    }
  }
  pullAt(at: THREE.Vector3, r: number, f: number) {
    for (const m of this.monsters) { if (m.dead || m.boss) continue; const dd = Math.hypot(m.pos.x - at.x, m.pos.z - at.z); if (dd < r && dd > 0.3) { m.pos.x += (at.x - m.pos.x) * f; m.pos.z += (at.z - m.pos.z) * f; } }
  }
  hybridImpact(p: Projectile) {
    const h = p.hy!; this.curEl = p.el || '';
    const at = (p.target && !p.target.dead && !p.arc ? p.target.pos.clone() : p.pos.clone()); at.y = 0;
    const tgt = p.target && !p.target.dead ? p.target : undefined;
    switch (p.sub ? 'sub' : h.style) {
      case 'sub': this.fx.explosion(p.pos, h.c1, h.c2, 0.5, h.slow ? 0xe0f4ff : 0x6a625c); this.splashEl(at, p.splash, p.dmg, p.crit, p.knock, h); break;
      case 'shrapnel': if (tgt) this.hitEl(tgt, p.dmg, p.crit, p.knock, p.pos, h); this.fx.burst(p.pos, h.c2, 5, 3, 0.07, 0.2, -4); this.fx.flash(p.pos, h.c1, 0.6, 0.06); break;
      case 'ricochet': {
        if (tgt) this.hitEl(tgt, p.dmg, p.crit, p.knock, p.pos, h);
        this.fx.burst(p.pos, h.c2, 7, 3.5, 0.08, 0.25, -3); this.fx.flash(p.pos, h.c1, 0.9, 0.08);
        const hops = p.hops || 0;
        if (hops > 0) {
          const nx = this.nearest(p.pos, new Set(tgt ? [tgt] : []), 7);
          if (nx) {
            const np: Projectile = { ...p, pos: p.pos.clone().setY(Math.max(0.6, p.pos.y)), vel: new THREE.Vector3(), target: nx, aim: nx.pos.clone(), dmg: p.dmg * 0.85, life: 2, hops: hops - 1, arc: undefined };
            np.vel.subVectors(nx.pos, np.pos).setY(0.3).normalize().multiplyScalar(30);
            this.projectiles.push(np);
            if (h.archB === 'volt' || h.archA === 'volt') this.fx.lightning(p.pos, nx.pos.clone().setY(0.8), h.c1, 0.05);
          }
        }
        break;
      }
      case 'cluster': {
        this.fx.explosion(p.pos, h.c1, h.c2, 0.9, h.slow ? 0xe0f4ff : 0x5e5856);
        this.splashEl(at, p.splash, p.dmg, p.crit, p.knock, h, tgt);
        const n = h.count || 5;
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + Math.random() * 0.5, r = 1.2 + Math.random() * 1.2; const to = at.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); this.projectiles.push({ ...p, pos: p.pos.clone().setY(0.6), vel: new THREE.Vector3(), target: null, aim: to.clone(), dmg: p.dmg * 0.35, splash: p.splash * 0.6, size: 0.1, life: 2, sub: true, arc: { from: p.pos.clone().setY(0.6), to, t: 0, dur: 0.35 + Math.random() * 0.15, h: 1.6 } }); }
        sfx.boom(false);
        break;
      }
      case 'meteor': {
        this.fx.explosion(p.pos.clone().setY(0.5), h.c1, h.c2, 1.8, 0x4a4040);
        this.splashEl(at, p.splash, p.dmg, p.crit, p.knock + 3, h, tgt);
        if (h.burn) this.addZone(at, p.splash * 0.9, 2.5, p.dmg * 0.25, p.dmg, p.crit, h, false);
        if (h.pull) { this.pullAt(at, p.splash * 1.5, h.pull); this.fx.implode(at, 0xa070ff, p.splash * 1.4, 16); }
        this.fx.shake(0.12); sfx.boom(true);
        break;
      }
      case 'homing': {
        this.fx.explosion(p.pos.clone().setY(Math.max(0.5, p.pos.y)), h.c1, h.c2, 0.8);
        this.splashEl(at, p.splash, p.dmg, p.crit, p.knock, h, tgt);
        if (h.chain && tgt) this.chainFrom(p.pos, tgt, h.chain + 1, p.dmg * 0.4, false, h, 0.06);
        sfx.boom(false);
        break;
      }
      case 'puddle': {
        this.fx.explosion(p.pos.clone().setY(0.4), h.c1, h.c2, 0.7, 0x5a8a5a);
        this.splashEl(at, p.splash * 0.7, p.dmg * 0.6, p.crit, 1, h, tgt);
        this.addZone(at, p.splash, 3.5, p.dmg * 0.5, p.dmg, p.crit, h, false);
        break;
      }
      case 'gravity': {
        this.fx.flash(p.pos.clone().setY(0.8), h.c1, 2.4, 0.2);
        this.addZone(at, p.splash, 1.2, p.dmg * 0.25, p.dmg, p.crit, h, true);
        break;
      }
      default: if (tgt) this.hitEl(tgt, p.dmg, p.crit, p.knock, p.pos, h);
    }
  }
  addZone(pos: THREE.Vector3, r: number, t: number, dps: number, dmg: number, crit: boolean, h: HybridDef, grav: boolean) {
    if (this.hzones.length >= 10) this.hzones.shift();
    this.hzones.push({ pos: pos.clone().setY(0), r, t, max: t, dps, dmg, crit, h, grav, tick: 0, fxT: 0 });
    this.fx.puddle(pos, r * (grav ? 1.15 : 0.95), h.c1, t + 0.4, grav ? 3 : h.mat === 'toxic' ? 1 : h.burn ? 2 : 3);
  }
  updateHZones(dt: number) {
    this.curUnit = null;
    for (const m of this.monsters) if (m.shredT && m.shredT > 0) m.shredT -= dt;
    for (let i = this.hzones.length - 1; i >= 0; i--) {
      const z = this.hzones[i]; z.t -= dt; z.tick -= dt; z.fxT -= dt;
      const h = z.h;
      if (z.grav) {
        for (const m of this.monsters) { if (m.dead || m.boss) continue; const dx = z.pos.x - m.pos.x, dz = z.pos.z - m.pos.z, dd = Math.hypot(dx, dz); if (dd < z.r * 1.8 && dd > 0.25) { const f = Math.min(1, (h.pull || 0.5) * dt * 4); m.pos.x += dx * f; m.pos.z += dz * f; } }
        if (z.fxT <= 0) { z.fxT = 0.12; this.fx.implode(z.pos, h.c1, z.r * 1.3, 8); this.fx.billow(_v.copy(z.pos).setY(0.9), 0.32, 0x1a0a2a, 0.22, _v2.set(0, 0, 0), 1.3); }
        if (z.t <= 0) {
          this.curEl = elOfHybrid(h);
          this.fx.explosion(_v.copy(z.pos).setY(0.6), h.c1, h.c2, 1.7, 0x3a2a4a);
          this.splashEl(z.pos, z.r, z.dmg, z.crit, 6, h);
          if (h.chain) { const tg = this.frontTargets(h.chain); for (const m of tg) if (m.pos.distanceTo(z.pos) < z.r * 3) { this.fx.lightning(_v.copy(z.pos).setY(1.2), m.pos.clone().setY(0.8), h.c2, 0.08); this.hitEl(m, z.dmg * 0.4, false, 1, z.pos, h, false); } }
          this.fx.shake(0.14); sfx.boom(true);
          this.hzones.splice(i, 1);
        }
        continue;
      }
      if (z.t <= 0) { this.hzones.splice(i, 1); continue; }
      if (z.tick <= 0) {
        z.tick = 0.3; this.curEl = elOfHybrid(h);
        for (const m of this.monsters) if (!m.dead && !m.air && !m.fly && Math.hypot(m.pos.x - z.pos.x, m.pos.z - z.pos.z) < z.r) this.hitEl(m, z.dps * 0.3, false, 0, undefined, h, false);
      }
      if (z.fxT <= 0) {
        z.fxT = 0.09; const a = Math.random() * 6.28, rr = Math.random() * z.r;
        this.fx.spark(_v.set(z.pos.x + Math.cos(a) * rr, 0.08, z.pos.z + Math.sin(a) * rr), _v2.set(0, 1.6 + Math.random(), 0), Math.random() < 0.5 ? h.c1 : h.c2, 0.13, 0.55, -1);
        if (Math.random() < 0.15) this.fx.billow(_v.set(z.pos.x + Math.cos(a) * rr * 0.6, 0.2, z.pos.z + Math.sin(a) * rr * 0.6), 0.22, h.mat === 'toxic' ? 0x6ab86a : 0x5a4a44, 1.0);
        if (Math.random() < 0.12) this.fx.ring(z.pos, h.c1, z.r, 0.6);
      }
    }
  }

  meteor(target: Monster, lvl: number) {
    const to = target.pos.clone().setY(0);
    const from = to.clone().add(new THREE.Vector3(-3, 22, -6));
    this.fx.beam(from, to, 0xff7a3a, 0.45, 0.4, 2); this.fx.beam(from, to, 0xfff0a0, 0.15, 0.35);
    this.fx.burst(to.clone().setY(0.5), 0xff8a3a, 30, 8, 0.18, 0.6, -6, 0.9);
    this.fx.explosion(to.clone().setY(0.5), 0xff7a3a, 0xfff0a0, 1.6);
    const dmg = unitBaseDamage(this.bestTier()) * this.st.dmgMul * 2.5 * lvl;
    this.splash(to, 2.2, dmg, true, 6, target);
    this.fx.shake(0.15); sfx.boom(true);
  }
  addFever(v: number) {
    if (this.adrenalineT > 0) return;
    this.fever = Math.min(1, this.fever + v);
    if (this.fever >= 1) {
      this.fever = 0; this.adrenalineT = 8 + 2 * node('adrenal'); this.refreshStats();
      this.hooks.banner('🔥 АДРЕНАЛИН x' + this.adrMul().toFixed(1), 'Урон и скорострельность ×' + this.adrMul().toFixed(1) + ' на ' + this.adrenalineT + ' с', 'boss');
      sfx.fever(); this.juice(0.05, 0.8); this.fx.shake(0.3);
    }
  }
  ricochet(p: Projectile) {
    const lvl = this.perk('ricochet'); const b = p.bounces || 0;
    if (!lvl || b >= lvl) return;
    let best: Monster | null = null, bd = 7;
    for (const m of this.monsters) if (!m.dead && m !== p.target) { const dd = m.pos.distanceTo(p.pos); if (dd < bd) { bd = dd; best = m; } }
    if (!best) return;
    const np: Projectile = { ...p, pos: p.pos.clone().setY(Math.max(0.6, p.pos.y)), vel: new THREE.Vector3(), target: best, aim: best.pos.clone(), dmg: p.dmg * 0.7, life: 2, bounces: b + 1, arc: undefined };
    np.vel.subVectors(best.pos, np.pos).setY(0.4).normalize().multiplyScalar(26);
    this.projectiles.push(np);
    this.fx.burst(p.pos, 0xffe07a, 5, 3, 0.07, 0.2, 0);
  }

  impact(p: Projectile) {
    this.curUnit = p.src || null;
    if (p.hy) { if (p.tier && p.tier >= 7 && !p.sub) this.tierImpact(p.tier, p.pos, p.color, 0xffffff); this.hybridImpact(p); return; }
    this.curEl = KIND_EL[p.kind];
    const at = p.target && !p.target.dead ? p.target.pos.clone() : p.pos.clone().setY(0);
    at.y = 0;
    if (p.tier && p.tier >= 7 && !p.cannon) this.tierImpact(p.tier, p.pos, p.color, 0xffffff);
    switch (p.kind) {
      case 'bolt': if (p.target) this.hit(p.target, p.dmg, p.crit, p.knock, p.pos); this.fx.burst(p.pos, 0xffd080, 6, 2.5, 0.07, 0.22, -3); this.ricochet(p); break;
      case 'shell': this.splash(at, p.splash, p.dmg, p.crit, p.knock, p.target || undefined); this.fx.explosion(p.pos, 0xffa040, 0xfff0c0, p.cannon ? 1.1 : 0.55); this.fx.ring(at, 0xffa040, p.splash, 0.3); this.fx.impactDust(at, p.splash * 0.6); if (p.cannon) { this.fx.decal(at, 1.2); sfx.boom(false); } this.ricochet(p); break;
      case 'flame': {
        this.splash(at, p.splash, p.dmg, p.crit, p.knock, p.target || undefined);
        for (const m of this.monsters) if (!m.dead && m.pos.distanceTo(at) < p.splash + 0.5) { m.burn = 3; m.burnDps = Math.max(m.burnDps, p.dmg * 0.45); }
        const lv = this.perk('lava'); if (lv) { if (this.lavaZones.length > 8) this.lavaZones.shift(); this.lavaZones.push({ pos: at.clone(), r: p.splash * 0.9, t: 3 + lv, dps: p.dmg * 0.35 * lv, fx: 0 }); this.fx.puddle(at, p.splash * 0.9, 0xff5a1a, 3 + lv, 2); }
        this.fx.burst(at.clone().setY(0.4), 0xff6a1a, 22, 4, 0.18, 0.6, 3, 0.9);
        this.fx.ring(at, 0xff6a1a, p.splash, 0.35);
        break;
      }
      case 'frost': {
        for (const m of this.monsters) if (!m.dead && m.pos.distanceTo(at) < p.splash + 0.5) m.slow = 2.5;
        this.splash(at, p.splash, p.dmg, p.crit, p.knock, p.target || undefined);
        this.fx.burst(at.clone().setY(0.5), 0xbff4ff, 16, 4, 0.12, 0.5, -6);
        this.fx.frostNova(at, p.splash * 0.8, 0x9ff0ff, 5);
        break;
      }
      case 'rocket': {
        this.splash(at, p.splash, p.dmg, p.crit, p.knock, p.target || undefined);
        this.fx.burst(at.clone().setY(0.5), 0xff7a3a, 20, 6, 0.16, 0.45, -2);
        this.fx.burst(at.clone().setY(0.5), 0x555555, 8, 2, 0.25, 0.8, 1);
        this.fx.explosion(at.clone().setY(0.5), 0xff7a3a, 0xffe0a0, 1); this.fx.decal(at, p.splash * 0.7); this.fx.impactDust(at, p.splash * 0.8, 0x8a8a8a); this.fx.shake(0.06); sfx.boom(false);
        break;
      }
      case 'mortar': {
        // гравитационная воронка: стягиваем, потом подбрасываем
        const r = p.splash;
        for (const m of this.monsters) {
          if (m.dead) continue;
          const dd = Math.hypot(m.pos.x - at.x, m.pos.z - at.z);
          if (dd < r * 1.6) { m.pos.x += (at.x - m.pos.x) * 0.45; m.pos.z += (at.z - m.pos.z) * 0.45; }
        }
        this.splash(at, r, p.dmg, p.crit, p.knock, p.target || undefined);
        this.fx.ring(at, 0xa070ff, r * 1.5, 0.6); this.fx.ring(at, 0xffffff, r * 0.8, 0.4);
        this.fx.burst(at.clone().setY(0.4), 0xb080ff, 36, 8, 0.16, 0.6, -2, 0.4);
        this.fx.decal(at, r); this.fx.explosion(at.clone().setY(0.5), 0xb080ff, 0xffffff, 1.3, 0x4a3a6a); this.fx.flash(at.clone().setY(0.6), 0xc0a0ff, 3, 0.16);
        this.fx.shake(0.18); sfx.boom(true);
        break;
      }
      default:
        if (p.target) this.hit(p.target, p.dmg, p.crit, p.knock, p.pos);
        if (p.kind === 'mech') this.ricochet(p);
        this.fx.burst(p.pos, p.color, 4, 2, 0.06, 0.2, 0);
    }
  }

  tapStrike(point: THREE.Vector3) {
    addStat('taps');
    const dmg = unitBaseDamage(Math.max(1, this.bestTier() - 1)) * this.st.dmgMul * 1.5;
    let any = false;
    for (const m of this.monsters) {
      if (m.dead) continue;
      if (Math.hypot(m.pos.x - point.x, m.pos.z - point.z) < 1.5 + m.def.size * 0.4) {
        const cr = critResolve(this.st.crit + 0.1, this.st.critMul), crit = Math.random() < cr.chance;
        this.hit(m, dmg * (crit ? cr.mul : 1), crit, 3, point.clone().add(new THREE.Vector3(0, 0, 1)));
        any = true;
      }
    }
    this.fx.burst(point.clone().setY(0.3), any ? 0xffe27a : 0xffffff, any ? 18 : 8, any ? 6 : 3, 0.1, 0.35, -8, 0.9);
    this.fx.ring(point, any ? 0xffe27a : 0xffffff, 1.6, 0.3);
    sfx.tap();
    if (any) this.fx.shake(0.05);
  }
  bestTier(): number { let t = this.st.spawnTier; for (const u of this.units) if (u && u.tier > t) t = u.tier; return t; }

  // ================= навыки =================
  skillUnlocked(id: 'orbital' | 'stasis' | 'rush') {
    return (id === 'orbital' ? S.techs.skillOrbital : id === 'stasis' ? S.techs.skillStasis : S.techs.skillRush) > 0;
  }
  skillMaxCd(id: string) { return id === 'orbital' ? 40 : id === 'stasis' ? 50 : 70; }
  castSkill(id: 'orbital' | 'stasis' | 'rush'): boolean {
    if (!this.skillUnlocked(id) || this.skillCd[id] > 0) return false;
    this.skillCd[id] = this.skillMaxCd(id);
    addStat('skills');
    if (id === 'orbital') {
      const lvl = S.techs.skillOrbital;
      const dmg = unitBaseDamage(this.bestTier()) * this.st.dmgMul * (8 + lvl * 4);
      for (const m of this.monsters) {
        if (m.dead) continue;
        const to = m.pos.clone().setY(0);
        this.fx.orbital(to.clone().add(new THREE.Vector3(1, 30, -3)), to, 0xff5a3a, 0xffd27a, 0.8);
        this.hit(m, dmg, true, 9, to.clone().setZ(to.z + 1)); if (!m.dead) this.stunMonster(m, 1.3);
      }
      this.fx.shake(0.6); sfx.boom(true);
      this.hooks.banner('☄️ ОРБИТАЛЬНЫЙ УДАР', '', 'skill');
    } else if (id === 'stasis') {
      this.stasisT = 5 + S.techs.skillStasis * 0.5;
      for (const m of this.monsters) if (!m.dead) { this.fx.burst(m.pos.clone().setY(0.8), 0xbff4ff, 10, 3, 0.12, 0.6, 0); this.fx.iceSpikes(m.pos, 0.9, 4); }
      sfx.shot('frost'); this.hooks.banner('🧊 ЛЕДЯНОЙ СТАЗИС', '', 'skill');
    } else {
      this.rushT = 15 + S.techs.skillRush * 1.5; this.refreshStats();
      sfx.reward(); this.hooks.banner('🤑 ЗОЛОТАЯ ЛИХОРАДКА', 'x3 золото', 'skill');
    }
    this.hooks.dirty();
    return true;
  }

  // ================= реклама =================
  async watchAd(pl: AdPlacement): Promise<boolean> {
    this.paused = true;
    const ok = await AdSDK.rewarded(pl);
    this.paused = false;
    if (ok) {
      S.adsWatched++; addStat('ads');
      const mil = Math.floor(S.adsWatched / AD_LOYALTY_STEP);
      if (S.adsWatched % AD_LOYALTY_STEP === 0) {
        setTimeout(() => this.hooks.banner('📺 БОНУС ЗА РЕКЛАМУ', '+5% урона навсегда · уровень ' + mil, 'unlock'), 400);
      }
      this.refreshStats();
      this.world.setBastionStage(this.bastionStage(), this.st.golden);
      sfx.reward();
    }
    return ok;
  }
  async adMegaBox(token = false) {
    if (!token && !(await this.watchAd('golden_drop_turret'))) return;
    let idx = this.emptySlots()[0];
    if (idx === undefined) {
      let low = 99; for (const i of this.openSlots()) { const u = this.units[i]; if (u && u.tier < low) { low = u.tier; idx = i; } }
    }
    const tier = this.st.spawnTier + 2;
    const golden = Math.random() < 0.35 + this.goldenChance() - 0.12;
    this.megaReady = false; this.megaReadyAt = this.time + 75;
    this.world.crate.visible = false;
    this.spawnUnit(tier, idx, true, golden);
    this.fx.shake(0.3); this.juice(0.06, 0.9); sfx.coinCascade(6);
    this.hooks.banner(golden ? '★ ЗОЛОТОЙ МЕГА-ЯЩИК' : '🎁 МЕГА-ЯЩИК', (golden ? '★ ' : '') + unitDef(tier).name + ' (T' + tier + ')' + (golden ? ' · урон ×1.5' : ''), golden ? 'gold' : 'unit');
  }
  async adTurbo() {
    if (!(await this.watchAd('turbo_boost'))) return;
    this.turboT = Math.max(this.turboT, 0) + 120; this.refreshStats();
    this.hooks.banner('⚡ ТУРБО x3', 'Призыв x3 · Огонь x2 · Золото x2', 'skill');
  }
  async adAutoMerge() {
    if (!(await this.watchAd('auto_merge'))) return;
    this.trialMergeT = 180;
    this.hooks.banner('♻️ АВТО-СЛИЯНИЕ', '3 минуты бесплатно', 'skill');
  }
  /** V12: «Второй шанс» — 1 раз за забег, с 3-й волны. */
  canSecondWind() { return S.wave >= 3 && !S.revivedRun; }
  async adRevive(): Promise<boolean> {
    if (!(await this.watchAd('revive_second_wind'))) return false;
    S.revivedRun = true; this.revive(true);
    return true;
  }
  revive(wave: boolean) {
    this.defeated = false; this.paused = false;
    S.bastionHp = Math.max(S.bastionHp, this.st.maxHp * 0.6);   // +60% HP
    this.invulnT = 3;                                           // щит 3 с
    this.fx.ring(new THREE.Vector3(0, 0.2, WALL_Z - 1), 0x5ae0ff, 9, 0.7);
    if (wave) {
      let hit = 0;
      for (const m of [...this.monsters]) {
        if (m.dead || m.raid || m.pos.z < WALL_Z - 17) continue;
        hit++;
        this.fx.beam(m.pos.clone().add(new THREE.Vector3(0, 24, -2)), m.pos.clone().setY(0), 0xfff07a, 0.5, 0.45, 2);
        if (m.boss) { m.hp = Math.max(1, m.hp - m.maxHp * 0.12); m.stagger = 1.6; m.pos.z -= 6; m.flash = 1; continue; }
        m.hp -= m.maxHp * (m.elite ? 0.55 : 1.05); m.pos.z -= 7; m.stagger = 1; m.flash = 1; this.stunMonster(m, 1.2);
        if (m.hp <= 0) { m.event = true; this.kill(m, 12); }
      }
      this.fx.ring(new THREE.Vector3(0, 0.2, WALL_Z - 6), 0xfff07a, 17, 0.9);
      this.fx.shake(1); sfx.boom(true);
      this.hooks.banner('🛡️ ВТОРОЙ ШАНС', '+60% HP · ударная волна (' + hit + ') · щит 3 с', 'boss');
    }
  }
  /** V12: Золотой груз — компактный оффер на пиках сложности (кулдаун ≥3 волн + антиспам рекламы). */
  offerGoldenDrop(force = false): boolean {
    if (this.goldenDrop || this.raid || this.blitz) return false;
    if (!force && (S.wave - S.goldenDropWave < 3 || !AdSDK.offerReady(40))) return false;
    this.goldenDrop = { t: 25 }; S.goldenDropWave = S.wave; AdSDK.markOffer();
    sfx.pop(); this.hooks.toast('🎁 Золотой груз! Забери за 25 с');
    return true;
  }
  goldenDropTier() { return Math.min(12, this.st.spawnTier + 2); }
  async claimGoldenDrop(): Promise<boolean> {
    if (!(await this.watchAd('golden_drop_turret'))) return false;
    this.goldenDrop = null;
    const tier = this.goldenDropTier(); const free = this.emptySlots();
    if (free.length) this.spawnUnit(tier, free[0], true, true);
    else { this.reserveTiers.push(tier); this.hooks.toast('🎁 Клеток нет — золотая турель ждёт в резерве'); }
    this.fx.shake(0.3); this.juice(0.06, 0.9); sfx.coinCascade(6);
    this.hooks.banner('★ ЗОЛОТОЙ ГРУЗ', 'Золотая турель T' + tier + ' · урон ×1.5', 'gold');
    return true;
  }
  debugSecondWind() {
    S.wave = Math.max(S.wave, 4); S.revivedRun = false;
    for (let i = 0; i < 7; i++) { this.spawnMonster(i % 2 ? 'brute' : 'slime', true); const m = this.monsters[this.monsters.length - 1]; m.pos.set((i - 3) * 1.1, 0, WALL_Z - 5 - i * 0.9); m.popIn = 1; }
    S.bastionHp = 0; this.defeated = true; this.hooks.defeat(); sfx.alarm();
  }
  retreat() {
    this.defeated = false; this.paused = false; S.revivedRun = false;
    for (const m of this.monsters) this.dropVis(m);
    this.monsters = []; this.projectiles = []; this.boss = null;
    S.streak = 0;
    S.wave = Math.max(1, S.wave - 2);
    this.world.setBiome(biomeIndexForWave(S.wave));
    S.bastionHp = this.st.maxHp;
    this.startWave();
  }

  // ================= V4: золото, боссы, враги, рейд =================
  goldenChance() { return 0.12 + 0.03 * node('fortune') + 0.006 * (this.st.luck || 0) + ((S.relics as any).crown || 0) * 0.004; }
  shatterShield(m: Monster) {
    const at = _v.copy(m.pos).setY(1.2 * (m.boss ? 2 : 1));
    if (m.vis.shield) m.vis.shield.visible = false;
    this.fx.shatter(at, [0x7ae8ff, 0xdff8ff, 0x3a8aff], m.boss ? 30 : 12, m.boss ? 8 : 5, m.boss ? 0.3 : 0.18);
    this.fx.ring(at.clone().setY(0.1), 0x7ae8ff, m.boss ? 5 : 2, 0.4);
    this.fx.text(at.clone().setY(at.y + 1.5), m.boss ? 'ЭНЕРГОЩИТ РАЗБИТ!' : 'ЩИТ РАЗБИТ!', 'crit');
    sfx.shatter(); if (m.boss) this.fx.shake(0.3);
  }
  enrage(m: Monster) {
    if (m.phase !== 1) return;
    m.phase = 2; m.speed *= 1.25;
    if (m.vis.aura) m.vis.aura.visible = true;
    m.shieldHp = m.maxHp * (S.wave >= 10 ? 0.2 : 0.12); if (m.raid && this.raid) m.shieldHp = this.raid.thr[0] * 0.12;
    if (m.vis.shield) m.vis.shield.visible = true;
    this.fx.shake(0.7); this.juice(0.06, 0.8); sfx.roar();
    this.fx.ring(_v.copy(m.pos).setY(0.2), 0xff4a1a, 9, 0.7);
    this.hooks.banner('😡 ЯРОСТЬ БОССА!', 'Фаза 2 · энергощит и свита', 'boss');
    const n = 3; // V15: быстрая свита из 3 врагов
    const pool: MonsterKind[] = S.wave >= 5 ? ['brute', 'shield', 'berserk'] : ['brute', 'slime'];
    for (let i = 0; i < n; i++) {
      this.spawnMonster(pool[i % pool.length], true, 0.6);
      const e = this.monsters[this.monsters.length - 1];
      e.pos.set(m.pos.x + (i - (n - 1) / 2) * 1.6, 0, m.pos.z + 0.8); e.speed *= 1.4;
      this.fx.burst(_v.copy(e.pos).setY(0.6), 0xff6a2a, 16, 4, 0.12, 0.5);
    }
    m.weakT = Math.min(m.weakT, 2);
  }
  critBreak(m: Monster) {
    m.weakOpen = 0; m.weakT = m.phase === 2 ? 4.6 : 7; if (m.vis.weak) m.vis.weak.visible = false;
    m.stagger = 1.3;
    const at = m.pos.clone().setY(2);
    if (m.raid && this.raid) { const d = this.raid.thr[0] * 0.18; this.raid.dmg += d; this.fx.text(at.clone().setY(4.4), '💥' + fmt(d), 'crit'); }
    else this.hit(m, m.maxHp * 0.12, true, 0, undefined, true);
    if (!m.raid) m.pos.z = Math.max(SPAWN_Z, m.pos.z - 1.6);
    const g = goldPerKill(S.wave) * 6 * this.st.goldMul; S.gold += g;
    this.fx.coinBurst(at, 30); this.fx.burst(at, 0xffd34a, 50, 8, 0.16, 0.8, -5, 1); this.fx.ring(at.clone().setY(0.2), 0xff3a2a, 6, 0.5);
    this.fx.text(at.clone().setY(5), 'КРИТ-РАЗЛОМ! +' + fmt(g) + ' 🪙', 'gold big');
    this.fx.shake(0.55); this.juice(0.08, 0.8); sfx.critBreak(); sfx.coinCascade(8);
    haptic(25); addStat('critBreaks'); this.slowMo(0.42); this.hooks.dirty();
  }
  slam(m: Monster) {
    this.fx.shake(0.65); sfx.boom(true);
    this.fx.ring(_v.copy(m.pos).setY(0.1), 0xff6a2a, 10, 0.6);
    if (this.raid || this.blitz) return;
    let d = m.dmg * 1.5;
    if (S.shield > 0) { const ab = Math.min(S.shield, d); S.shield -= ab; d -= ab; }
    S.bastionHp -= this.invulnT > 0 ? 0 : d;
    this.fx.text(_v.set(0, 3, WALL_Z), 'СОКРУШЕНИЕ! -' + fmt(d), 'hurt');
    if (S.bastionHp <= 0 && !this.defeated) { S.bastionHp = 0; this.defeated = true; this.hooks.defeat(); sfx.alarm(); }
  }
  updateSpecial(m: Monster, dt: number) {
    if (m.stagger > 0) m.stagger -= dt;
    if (m.kind === 'shaman') {
      if (m.vis.ring) { const s = 1 + ((this.time * 0.8) % 1) * 2.4; m.vis.ring.scale.setScalar(s); ((m.vis.ring as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - (s - 1) / 2.4); }
      m.healT -= dt;
      if (m.healT <= 0) {
        m.healT = 3;
        let healed = 0;
        for (const o of this.monsters) if (!o.dead && o !== m && !o.raid && o.hp < o.maxHp && Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z) < 3.5) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.12); healed++; this.fx.burst(_v.copy(o.pos).setY(1), 0x5aff8a, 6, 2, 0.1, 0.4, 3); }
        this.fx.ring(_v.copy(m.pos).setY(0.1), 0x5aff8a, 3.5, 0.5);
        if (healed) this.fx.text(_v.copy(m.pos).setY(2.2), '+лечение', 'gold');
      }
    } else if (m.kind === 'caster') {
      m.castT -= dt;
      if (m.castT <= 0 && !m.raid && m.popIn >= 1 && m.stunT <= 0 && m.stagger <= 0) {
        const cand = this.monsters.filter(o => !o.dead && o !== m && !o.raid && !o.boss && o.kind !== 'goblin' && o.aegis <= 0 && Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z) < 6).sort((a, b) => Math.hypot(a.pos.x - m.pos.x, a.pos.z - m.pos.z) - Math.hypot(b.pos.x - m.pos.x, b.pos.z - m.pos.z)).slice(0, 3);
        if (!cand.length) m.castT = 1.0;
        else {
          m.castT = 4.5; const cp = _v.copy(m.pos).setY(this.headY(m) * 0.8).clone();
          this.fx.ring(_v2.copy(m.pos).setY(0.12), 0x7affff, 3.4, 0.55); this.fx.flash(cp, 0x7affff, 2.2, 0.2); sfx.pop();
          for (const o of cand) {
            o.aegisMax = o.maxHp * 0.25; o.aegis = o.aegisMax;
            const op = o.pos.clone().setY(o.pos.y + this.headY(o) * 0.55);
            this.fx.lightning(cp, op, 0x7affff, 0.09); this.fx.burst(op, 0xffd34a, 14, 3.5, 0.12, 0.5, 2); this.fx.burst(op, 0x7affff, 10, 4, 0.1, 0.45, 1); this.fx.ring(_v2.copy(o.pos).setY(0.12), 0xffd34a, 2.0, 0.45);
          }
          this.fx.text(cp.clone().setY(cp.y + 0.8), '🛡 ЭГИДА', 'gold');
        }
      }
    } else if (m.kind === 'shellshed') {
      if (!m.shedDone && m.hp < m.maxHp * 0.5 && !m.raid) this.shedShell(m);
      if (m.shedDone && m.shedP < 1) { m.shedP = Math.min(1, m.shedP + dt * 6); m.vis.root.userData.shed = m.shedP; }
      if (m.shedDone) { m.trailT -= dt; if (m.trailT <= 0) { m.trailT = 0.08; this.fx.spark(_v.copy(m.pos).setY(0.5 + Math.random() * 0.5), _v2.set(Math.random() - 0.5, 1.2, -1.5), 0xff3a2a, 0.14, 0.35); } }
    } else if (m.kind === 'brood') {
      m.broodT -= dt;
      if (m.broodT <= 0 && !m.raid) {
        m.broodT = 4.5;
        if (this.monsters.filter(x => x.kind === 'mite' && !x.dead).length < 26) {
          for (let i = 0; i < 2; i++) {
            this.spawnMonster('mite', true, 1, { kid: true, hpMul: 1 + S.wave * 0.02 });
            const c = this.monsters[this.monsters.length - 1];
            c.pos.set(m.pos.x + (i ? 0.4 : -0.4), 0.6, m.pos.z + 0.5); c.air = true; c.popIn = 0;
            c.vel.set((i ? 1 : -1) * (1.8 + Math.random()), 4 + Math.random(), 2 + Math.random() * 2);
          }
          this.fx.burst(_v.copy(m.pos).setY(1.2), 0xb6ff5a, 14, 4, 0.1, 0.4, -3, 0.9); this.fx.ring(_v2.copy(m.pos).setY(0.2), 0xb6ff5a, 2.4, 0.4); sfx.pop();
        }
      }
    } else if (m.kind === 'blinker') {
      if (m.shimT > 0) m.shimT -= dt;
      m.blinkT -= dt;
      if (m.blinkT <= 0 && !m.air && m.stunT <= 0 && m.stagger <= 0 && !m.raid && m.pos.z < WALL_Z - 5 && m.popIn >= 1) { m.blinkT = 4.8; this.blinkMonster(m); }
    } else if (m.kind === 'berserk') {
      m.trailT -= dt;
      if (m.trailT <= 0) { m.trailT = 0.05; this.fx.spark(_v.copy(m.pos).setY(0.4 + Math.random() * 0.6), _v2.set((Math.random() - 0.5), 1.5, -2), Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, 0.18, 0.4); }
    } else if (m.boss) {
      const v = m.vis;
      if (v.eyeMats && v.eyeMats.length) {
        const t = this.time, p2 = m.phase === 2;
        const tele = (m.weakOpen > 0 && m.weakOpen < 0.9 && p2) || (m.weakOpen <= 0 && m.weakT > 0 && m.weakT < 0.7 && m.stagger <= 0);
        const ik = (p2 ? 4.6 + Math.sin(t * 9) * 1.2 : 2.5 + Math.sin(t * 2.2) * 0.5) + (tele ? 3.2 + Math.sin(t * 30) * 1.2 : 0);
        for (const e of v.eyeMats) {
          if (p2) _bc.setHex(0xff1a1a).lerp(_gc.setHex(0xffc83a), 0.5 + 0.5 * Math.sin(t * 2.6)); else _bc.setHex(e.userData.base as number);
          e.color.copy(_bc); e.emissive.copy(_bc); e.emissiveIntensity = ik;
        }
        if (tele && !v.root.userData.tele) { v.root.userData.tele = true; this.fx.ring(_v.copy(m.pos).setY(0.2), p2 ? 0xff3a1a : 0xffd34a, 6.5, 0.55); sfx.tap(); this.teleCount++; }
        else if (!tele) v.root.userData.tele = false;
        if (tele && v.aura) { v.aura.visible = true; const q = 1 + Math.sin(t * 24) * 0.12; v.aura.scale.set(2.3 * q, 2.5 * q, 2.3 * q); }
      }
      if (v.aura && v.aura.visible) { const p = 1 + Math.sin(this.time * 6) * 0.08; v.aura.scale.set(2 * p, 2.2 * p, 2 * p); v.aura.rotation.y += dt; }
      if (v.shield) { if (m.shieldHp <= 0 && v.shield.visible) v.shield.visible = false; v.shield.rotation.y += dt * 0.8; }
      if (m.weakOpen > 0) {
        m.weakOpen -= dt;
        if (v.weak) { const p = 1 + Math.sin(this.time * 14) * 0.18; v.weak.scale.setScalar(p); v.weak.rotation.z += dt * 3; }
        if (m.weakOpen <= 0) { if (v.weak) v.weak.visible = false; m.weakT = m.phase === 2 ? 4.6 : 7; if (m.phase === 2) this.slam(m); }
      } else if (m.stagger <= 0) {
        m.weakT -= dt;
        if (m.weakT <= 0) { m.weakOpen = 2.5; if (v.weak) v.weak.visible = true; sfx.tap(); }
      }
    }
  }
  tryBossTap(x: number, y: number): boolean {
    const b = this.raid ? this.raid.boss : this.boss;
    if (!b || b.dead || b.weakOpen <= 0) return false;
    const ray = this.ray(x, y);
    const sc = b.vis.root.scale.x;
    if (b.vis.weak) b.vis.weak.getWorldPosition(_v); else _v.copy(b.pos).setY(1.5 * sc);
    const near = ray.distanceToPoint(_v) < 1.4 * sc || ray.distanceToPoint(_v2.copy(b.pos).setY(1.4 * sc)) < 1.9 * sc;
    if (!near) return false;
    this.critBreak(b); return true;
  }
  raidRoll() { const d = new Date().toDateString(); if (S.raidDay !== d) { S.raidDay = d; S.raidFree = 1; S.raidAdN = 0; } }
  raidStatus() { this.raidRoll(); return { free: S.raidFree > 0, adsLeft: Math.max(0, 3 - S.raidAdN), active: !!this.raid }; }
  teamDps(): number {
    let d = 0; for (const u of this.units) if (u) d += unitBaseDamage(u.tier) * this.st.dmgMul * (u.golden ? GOLDEN_MUL : 1) * u.syn.dmg * 1.2;
    return Math.max(d, this.dpsEma, 20);
  }
  async raidAd(): Promise<boolean> { this.raidRoll(); if (S.raidAdN >= 3 || this.raid || this.blitz) return false; if (!(await this.watchAd('raid_hunt'))) return false; S.raidAdN++; return this.startRaid(true); }
  startRaid(paid = false): boolean {
    this.raidRoll();
    if (this.raid || this.blitz) return false;
    if (!paid) { if (S.raidFree <= 0) return false; S.raidFree--; }
    for (const m of this.monsters) this.dropVis(m);
    this.monsters = []; this.projectiles = []; this.boss = null; this.queue = [];
    const base = this.teamDps() * 45;
    const thr = [0.25, 0.5, 0.8, 1.2].map(f => Math.round(base * f));
    this.spawnMonster('boss', true, 1);
    const m = this.monsters[this.monsters.length - 1];
    m.raid = true; m.speed = 2.2; m.name = 'Мировой Босс'; m.pos.z = WALL_Z - 15;
    m.vis.root.scale.setScalar(2.1); m.shadow.scale.multiplyScalar(1.3);
    this.boss = m;
    this.raid = { t: 45, dmg: 0, thr, boss: m };
    this.hooks.banner('🐉 ОХОТА НА БОССА', '45 секунд · нанеси максимум урона!', 'boss');
    sfx.alarm(); sfx.roar(); this.hooks.dirty();
    return true;
  }
  endRaid() {
    const r = this.raid; if (!r) return;
    this.raid = null;
    const tier = r.thr.filter(t => r.dmg >= t).length;
    const SH = [1, 3, 6, 10, 16], CR = [2, 5, 10, 20, 35], XP = [20, 50, 100, 200, 400];
    const rw = { shards: SH[tier], crystals: Math.round(CR[tier] * this.st.cryMul), xp: XP[tier] };
    S.relicShards += rw.shards; S.crystals += rw.crystals; this.xp(rw.xp);
    S.raidBest = Math.max(S.raidBest, r.dmg); addStat('raids');
    for (const m of this.monsters) this.dropVis(m);
    this.monsters = []; this.projectiles = []; this.boss = null;
    this.startWave();
    this.hooks.raidResult(r.dmg, tier, rw, r.thr);
  }
  debugBoss() {
    if (this.raid) return;
    this.spawnMonster('boss');
    const m = this.monsters[this.monsters.length - 1]; m.pos.z = WALL_Z - 13; m.event = true;
  }

  // ================= события =================
  startBlitz(): boolean {
    if (this.blitz || S.maxWave < 12 || Date.now() < S.blitzReadyAt) return false;
    this.blitz = { t: 60, kills: 0, spawnT: 0 };
    this.hooks.banner('⏱️ БЛИЦ-ИСПЫТАНИЕ', '60 секунд · убей как можно больше', 'boss');
    sfx.alarm();
    return true;
  }
  endBlitz() {
    if (!this.blitz) return;
    const kills = this.blitz.kills;
    this.blitz = null;
    S.blitzReadyAt = Date.now() + 8 * 60 * 1000;
    const crystals = Math.round((3 + Math.floor(kills / 6) + S.difficulty * 3) * this.st.cryMul);
    const relic = kills >= 35 && Math.random() < 0.5 + this.st.luck * 0.04 ? this.rollRelic() : null;
    for (const m of this.monsters) if (m.event && !m.dead) { this.kill(m, 6); }
    this.hooks.blitzResult(kills, crystals, relic);
  }

  // ================= престиж =================
  prestige() {
    const dust = this.prestigeDust();
    if (dust <= 0) return;
    const keep = S;
    const fresh = freshState();
    fresh.crystals = keep.crystals; fresh.dust = keep.dust + dust;
    fresh.relics = keep.relics; fresh.techs = keep.techs; fresh.talents = keep.talents;
    fresh.discovered = keep.discovered; fresh.claimedUnits = keep.claimedUnits;
    fresh.bestiary = keep.bestiary; fresh.claimedBeasts = keep.claimedBeasts;
    fresh.stats = { ...keep.stats, goldSpawnsRun: 0 }; fresh.achClaimed = keep.achClaimed;
    fresh.quests = keep.quests; fresh.questDay = keep.questDay;
    fresh.loginDay = keep.loginDay; fresh.loginStreak = keep.loginStreak; fresh.loginClaimed = keep.loginClaimed;
    fresh.adsWatched = keep.adsWatched; fresh.adStats = keep.adStats; fresh.goldenDropWave = keep.goldenDropWave; fresh.maxWave = keep.maxWave; fresh.difficulty = keep.difficulty;
    fresh.muted = keep.muted; fresh.prestiges = keep.prestiges + 1; fresh.seenUnlocks = keep.seenUnlocks;
    fresh.autoSpawnOn = keep.autoSpawnOn; fresh.autoMergeOn = keep.autoMergeOn; fresh.autoCastOn = keep.autoCastOn;
    fresh.tutorial = 2; fresh.ftue = 9; fresh.blitzReadyAt = keep.blitzReadyAt;
    for (const k of META_KEYS) (fresh as any)[k] = (keep as any)[k];
    fresh.cmdXp += 300; fresh.relicShards += 0;
    setState(fresh);
    for (let i = 0; i < 12; i++) this.removeUnit(i);
    for (const m of this.monsters) this.dropVis(m);
    this.monsters = []; this.projectiles = []; this.boss = null;
    this.turboT = 0; this.rushT = 0; this.trialMergeT = 0;
    this.refreshStats();
    S.bastionHp = this.st.maxHp;
    S.grid = new Array(12).fill(0);
    const t = this.st.spawnTier; S.grid[0] = t; S.grid[1] = t;
    for (let i = 0; i < 12; i++) if (S.grid[i]) this.placeUnit(i, S.grid[i], true);
    this.world.setBiome(0);
    this.world.setSlots(this.st.slots);
    this.world.setBastionStage(this.bastionStage(), this.st.golden);
    this.fx.shake(0.8);
    this.hooks.banner('🌟 ЗВЁЗДНОЕ ПЕРЕРОЖДЕНИЕ', '+' + dust + ' ✨ · +300 опыта командира', 'biome');
    this.updateEvolution();
    sfx.fanfare();
    save();
    this.startWave();
  }

  // ================= V10: осмотр, пробуждение, продажа =================
  unitDps(u: Unit): number {
    let dmg = (u.hybrid ? 5 * Math.pow(2.55, Math.min(u.tier, 12) - 1) * u.hybrid.dmg * 0.8 : unitBaseDamage(u.tier)) * this.st.dmgMul * u.syn.dmg;
    if (u.tier > 12) dmg *= Math.pow(1.6, u.tier - 12);
    if (u.golden) dmg *= GOLDEN_MUL;
    if (u.hybrid?.triple) dmg *= TRIPLE_DPS_BONUS;
    const cr = critResolve(this.st.crit + u.syn.crit + (u.hybrid?.crit || 0), this.st.critMul);
    dmg *= 1 + cr.chance * (cr.mul - 1);
    const rr = rateResolve(u.syn.rate * this.st.rateMul * this.odMul() * (this.surgeT > 0 ? 1.5 : 1));
    dmg *= rr.dmg;
    const rate = (u.hybrid ? u.hybrid.rate : unitDef(u.tier).rate) * rr.rate;
    return dmg * rate;
  }
  sellValue(u: Unit): number {
    const base = this.spawnGoldCost() * Math.pow(2, Math.max(0, u.tier - this.st.spawnTier));
    const k = (u.hybrid ? (u.hybrid.triple ? 3 : u.hybrid.legendary ? 2.5 : 1.6) : 1) * (u.golden ? 1.5 : 1);
    return Math.max(5, Math.floor(base * k * 0.5));
  }
  sellUnit(idx: number): number {
    const u = this.units[idx]; if (!u) return 0;
    if (this.units.filter(Boolean).length <= 1) { this.hooks.toast('Нельзя продать последнюю турель'); sfx.error(); return 0; }
    const v = this.sellValue(u); const wp = this.world.tileWorld(idx);
    if (this.selected === idx) this.select(-1);
    this.removeUnit(idx); this.computeSynergies();
    S.gold += v; addStat('sold');
    this.fx.coinBurst(wp.clone().setY(1.2), 14); this.fx.burst(wp.clone().setY(1.2), 0xffd34a, 24, 5, 0.12, 0.5, -6, 0.9);
    this.fx.text(wp.clone().setY(2.4), '+' + fmt(v) + ' 🪙', 'gold big');
    sfx.coinCascade(6); haptic(10);
    save(); this.hooks.dirty();
    return v;
  }
  /** V14: траты кристаллов в забеге */
  gemSurge(): boolean {
    if (S.crystals < GEM_SURGE) return false;
    S.crystals -= GEM_SURGE; this.adrenalineT = Math.max(this.adrenalineT, SURGE_SECONDS); this.refreshStats();
    addStat('gemBoosts'); this.fx.shake(0.12); sfx.fanfare();
    this.hooks.banner('⚡ УСИЛЕНИЕ ВОЛНЫ', 'Урон и скорострельность ×' + this.adrMul().toFixed(1) + ' на ' + SURGE_SECONDS + ' с', 'skill');
    save(); this.hooks.dirty(); return true;
  }
  gemCrate(): boolean {
    if (S.crystals < GEM_CRATE) return false;
    let idx = this.emptySlots()[0];
    if (idx === undefined) { let low = 99; for (const i of this.openSlots()) { const u = this.units[i]; if (u && u.tier < low) { low = u.tier; idx = i; } } }
    if (idx === undefined) return false;
    S.crystals -= GEM_CRATE; addStat('gemBoosts');
    const tier = this.st.spawnTier + 2;
    this.spawnUnit(tier, idx, true, true);
    this.fx.shake(0.25); this.juice(0.05, 0.8); sfx.coinCascade(6);
    this.hooks.banner('★ ЗОЛОТОЙ ЯЩИК', unitDef(tier).name + ' (T' + tier + ') · урон ×1.5', 'gold');
    save(); this.hooks.dirty(); return true;
  }
  awakenUnit(idx: number): boolean {
    const u = this.units[idx]; if (!u || u.golden) return false;
    const dd = u.damageDealt;
    const nu = this.placeUnit(idx, u.tier, false, true, u.hybrid?.id || ''); nu.damageDealt = dd;
    const wp = this.world.tileWorld(idx);
    this.fx.burst(wp.clone().setY(1.6), 0xffd34a, 60, 7, 0.16, 0.9, -4, 1); this.fx.ring(wp.clone(), 0xffd34a, 2.4, 0.5);
    this.fx.beam(wp.clone().setY(9), wp.clone().setY(0.9), 0xffd34a, 0.4, 0.5, 2);
    addStat('golden'); sfx.fanfare(); haptic(18); this.fx.shake(0.12);
    this.hooks.banner('★ ПРОБУЖДЕНИЕ!', (u.hybrid ? u.hybrid.name : unitDef(u.tier).name) + ' T' + u.tier + ' · урон ×1.6', 'gold');
    if (this.selected === idx) this.highlightFor(idx);
    save(); this.hooks.dirty();
    return true;
  }
  // ================= V10: события арены =================
  startArenaEvent(kind?: ArenaKind): boolean {
    if (this.raid || this.blitz) return false;
    const order: ArenaKind[] = ['caravan', 'meteor', 'surge', 'chest'];
    const k = kind || order[this.arenaCount % 4]; this.arenaCount++;
    const ev = ARENA_EVENTS[k];
    this.arena = { kind: k, t: ev.dur, max: ev.dur, n: 0, nextT: 0.4, marks: [] };
    this.hooks.banner(ev.icon + ' ' + ev.name.toUpperCase(), ev.sub, k === 'meteor' ? 'boss' : 'gold');
    sfx.arena(k); this.fx.shake(0.1); haptic(15); addStat('arenaEvents');
    if (k === 'caravan') {
      for (let i = 0; i < 5; i++) { this.spawnMonster('goblin', true, 1.4); const m = this.monsters[this.monsters.length - 1]; m.caravan = true; m.speed *= 1.1; m.pos.z -= i * 1.3; m.pos.x = (i - 2) * 1.1; }
    } else if (k === 'surge') {
      this.surgeT = ev.dur;
      this.fx.ring(new THREE.Vector3(0, 0.2, WALL_Z), 0xffd34a, 8, 0.8);
    } else if (k === 'chest') {
      if (this.chestVis) { this.world.scene.remove(this.chestVis); this.chestVis = null; }
      this.spawnMonster('golem', true, 6); const m = this.monsters[this.monsters.length - 1];
      m.chest = true; m.speed *= 0.75; m.pos.x = 0; m.gold *= 4; m.name = 'Бронированный сундук';
      this.chestMon = m; this.chestVis = makeChestMesh(); this.world.scene.add(this.chestVis);
    }
    this.hooks.dirty();
    return true;
  }
  updateArena(dt: number) {
    if (this.arenaPendingT > 0) { this.arenaPendingT -= dt; if (this.arenaPendingT <= 0) this.startArenaEvent(); }
    if (this.surgeT > 0) { this.surgeT = Math.max(0, this.surgeT - dt); if (Math.random() < 0.7) this.fx.spark(_tm.set((Math.random() - 0.5) * 9, 0.8 + Math.random() * 2.6, WALL_Z + 0.5 + Math.random() * 6), _tm2.set((Math.random() - 0.5) * 1.5, 3.5 + Math.random() * 2, 0), Math.random() < 0.5 ? 0xffd34a : 0xfff2a8, 0.13, 0.6, -3); }
    for (const m of this.monsters) if (m.caravan && !m.dead && Math.random() < 0.45) this.fx.spark(_tm.copy(m.pos).setY(0.7 + Math.random() * 0.4), _tm2.set(Math.random() - 0.5, 1.5 + Math.random(), -1.5), 0xffd34a, 0.11, 0.5, -6);
    if (this.chestVis) {
      const cm = this.chestMon;
      if (!cm || cm.dead || cm.gone || !this.monsters.includes(cm)) { this.world.scene.remove(this.chestVis); this.chestVis = null; this.chestMon = null; }
      else { this.chestVis.position.set(cm.pos.x, cm.pos.y + 1.75, cm.pos.z); this.chestVis.rotation.y = Math.sin(this.time * 3) * 0.15; if (Math.random() < 0.3) this.fx.spark(_tm.copy(cm.pos).setY(2.2), _tm2.set(Math.random() - 0.5, 1.2, Math.random() - 0.5), 0xffe27a, 0.1, 0.5, -2); }
    }
    const a = this.arena; if (!a) return;
    a.t -= dt;
    if (a.kind === 'meteor') {
      a.nextT -= dt;
      if (a.nextT <= 0 && a.n < 6 && a.t > 0) {
        a.n++; a.nextT = 1.2;
        const tg = this.frontTargets(5); const m = tg[Math.floor(Math.random() * tg.length)];
        const pos = m ? new THREE.Vector3(m.pos.x, 0, Math.min(WALL_Z - 1.5, m.pos.z + 1.2)) : new THREE.Vector3((Math.random() - 0.5) * 6, 0, WALL_Z - 6 - Math.random() * 10);
        a.marks.push({ pos, t: 0.9 });
        this.fx.vfx.puddle(pos.x, pos.z, 2.3, 0xff5a2a, 1.0, 3); this.fx.ring(pos.clone().setY(0.1), 0xffa040, 2.6, 0.9);
      }
      for (let i = a.marks.length - 1; i >= 0; i--) { const mk = a.marks[i]; mk.t -= dt; if (mk.t <= 0) { a.marks.splice(i, 1); this.meteorSlam(mk.pos); } }
    }
    if (a.t <= 0 && !a.marks.length) this.arena = null;
  }
  meteorSlam(at: THREE.Vector3) {
    this.fx.orbital(at.clone().add(new THREE.Vector3(3, 26, -6)), at, 0xff5a2a, 0xffd27a, 0.9);
    const dmg = unitBaseDamage(this.bestTier()) * this.st.dmgMul * 10;
    this.curUnit = null; this.curEl = 'pyro';
    this.splash(at, 2.6, dmg, true, 6);
    this.fx.shake(0.22); sfx.boom(true);
  }
  chestBurst(m: Monster) {
    const at = m.pos.clone().setY(1.4);
    const c = Math.round(15 * this.st.cryMul); S.crystals += c;
    this.fx.text(at.clone().setY(3.6), '+' + c + ' 💎', 'gold big');
    this.fx.coinBurst(at, 30); this.fx.burst(at, 0xffd34a, 70, 9, 0.18, 0.9, -5, 1); this.fx.ring(at.clone().setY(0.2), 0xffd34a, 5, 0.6);
    let extra = '';
    if (this.emptySlots().length) { const t = Math.max(this.st.spawnTier + 2, Math.min(12, this.bestTier() - 1)); extra = ' + турель T' + t; setTimeout(() => { const free = this.emptySlots(); if (free.length) this.spawnUnit(t, free[0], true); }, 500); }
    else { const gld = goldPerKill(S.wave) * 25 * this.st.goldMul; S.gold += gld; extra = ' + ' + fmt(gld) + ' 🪙'; }
    sfx.jackpot(); haptic(25); this.fx.shake(0.35);
    this.hooks.banner('🎁 СУНДУК ВСКРЫТ!', '+' + c + ' 💎' + extra, 'gold');
  }

  // ================= ввод =================
  private ray(clientX: number, clientY: number) {
    const rect = this.world.renderer.domElement.getBoundingClientRect();
    this.mouse.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.world.pick.setFromCamera(this.mouse, this.world.camera);
    return this.world.pick.ray;
  }
  tileAt(clientX: number, clientY: number): number {
    const p = this.ray(clientX, clientY).intersectPlane(this.world.deckPlane, _v2);
    if (!p) return -1;
    if (p.z < WALL_Z + 0.4) return -1;
    const lx = p.x - this.world.gridGroup.position.x;
    const c = Math.round(lx / STEP + 1.5), r = Math.round((p.z - (WALL_Z + 1.7)) / STEP);
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return -2;
    const cx = (c - 1.5) * STEP, cz = WALL_Z + 1.7 + r * STEP;
    if (Math.abs(lx - cx) > STEP * 0.5 || Math.abs(p.z - cz) > STEP * 0.5) return -2;
    return r * GRID_COLS + c;
  }
  onDown(x: number, y: number) {
    if (this.paused || this.defeated) return;
    // ящик снабжения
    if (this.world.crate.visible) {
      const ray = this.ray(x, y);
      if (ray.distanceToPoint(this.world.crate.position) < 1.1) { this.hooks.megaOffer(); return; }
    }
    if (this.tryBossTap(x, y)) return;
    const idx = this.tileAt(x, y);
    if (idx >= 0) {
      if (!this.openSlots().includes(idx)) {
        if (this.world.lockMarker.visible && idx === this.world.lockMarker.userData.idx) this.hooks.openTab('up');
        return;
      }
      if (this.units[idx]) { this.drag = { idx, sx: x, sy: y, moving: false }; return; }
      if (this.selected >= 0) { this.moveUnit(this.selected, idx); this.select(-1); }
      return;
    }
    if (idx === -2) { if (this.selected >= 0) this.select(-1); return; } // клик по бастиону мимо клеток
    if (this.selected >= 0) this.select(-1);
    const p = this.ray(x, y).intersectPlane(this.world.groundPlane, _v2);
    if (p && p.z < WALL_Z - 0.5) { this.pokeBoss(x, y); if (!this.fireTapCannon(p.clone())) this.tapStrike(p.clone()); }
  }
  onMove(x: number, y: number) {
    const d = this.drag; if (!d) return;
    if (!d.moving && Math.hypot(x - d.sx, y - d.sy) > 10) { d.moving = true; this.select(-1); this.highlightFor(d.idx); this.showMergePreview(d.idx, -1); }
    if (d.moving) {
      const u = this.units[d.idx]; if (!u) { this.drag = null; return; }
      const p = this.ray(x, y).intersectPlane(this.world.deckPlane, _v2);
      if (p) { u.vis.root.position.set(p.x - this.world.gridGroup.position.x, 1.6, p.z); const to = this.tileAt(x, y); this.crossPreview(d.idx, to, u.vis.root.position); this.showMergePreview(d.idx, to); }
    }
  }
  onUp(x: number, y: number) {
    const d = this.drag; this.drag = null;
    this.hideCrossPreview();
    if (!d) return;
    const u = this.units[d.idx];
    if (d.moving) {
      const to = this.tileAt(x, y);
      const out = to >= 0 && to !== d.idx && this.openSlots().includes(to) ? this.fusionOutcome(d.idx, to) : null;
      this.clearHighlights();
      if (u) { const p = this.world.tileLocal(d.idx); u.vis.root.position.set(p.x, 0.96, p.z); }
      const res = to >= 0 && to !== d.idx ? this.moveUnit(d.idx, to) : 'none';
      this.hideMergePreview(out && (res === 'merge' || res === 'cross' || res === 'triple') ? out : null);
      return;
    }
    this.hideMergePreview(null);
    // тап-выбор
    if (this.selected < 0) this.select(d.idx);
    else if (this.selected === d.idx) this.select(-1);
    else { this.moveUnit(this.selected, d.idx); this.select(-1); }
  }
  select(idx: number) {
    this.selected = idx;
    this.clearHighlights();
    if (idx >= 0) { this.highlightFor(idx); sfx.click(); }
    this.hooks.inspect(idx);
  }
  onboardPulse(idxs: number[] | null, color = 0xffe27a) {
    if (this.drag || this.selected >= 0) return;
    const k = 0.75 + 0.35 * Math.sin(this.time * 6);
    for (const i of this.openSlots()) {
      const hl = this.world.tileHighlights[i]; const on = !!idxs && idxs.includes(i);
      hl.visible = on;
      if (on) (hl.material as THREE.MeshBasicMaterial).color.set(color).multiplyScalar(k);
    }
  }
  /** V17: что получится, если положить турель from на to (тот же порядок, что в moveUnit). */
  fusionOutcome(from: number, to: number): FuseOutcome | null {
    const a = this.units[from], b = this.units[to];
    if (!a || !b || from === to) return null;
    const tri = this.tripleOf(from, to);
    if (tri) { const c = this.units[tri.c]!; return { kind: 'tri', name: tri.h.name, icon: tri.h.icon, tier: tripleTier(a.tier, b.tier, c.tier), tag: 'ТРОЙНОЙ СИНТЕЗ', desc: (tri.h.formula ? tri.h.formula + ' · ' : '') + tri.h.desc, isNew: !S.discoveredTriples.includes(tri.h.id), legendary: true, c: tri.c }; }
    if (this.canMerge(from, to)) {
      const t = a.tier + 1;
      if (a.hybrid) return { kind: 'merge', name: a.hybrid.name, icon: a.hybrid.icon, tier: t, tag: 'СЛИЯНИЕ · T' + t, desc: a.hybrid.desc, isNew: false, legendary: !!a.hybrid.legendary, c: -1 };
      const d = unitDef(t);
      return { kind: 'merge', name: t <= 12 ? d.name : d.name + '+', icon: d.icon, tier: t, tag: 'СЛИЯНИЕ · T' + t, desc: d.desc, isNew: !S.discovered.includes(t), legendary: false, c: -1 };
    }
    const h = this.crossOf(from, to);
    if (h) return { kind: 'hyb', name: h.name, icon: h.icon, tier: crossTier(a.tier, b.tier), tag: h.legendary ? 'ЛЕГЕНДАРНЫЙ ГИБРИД' : 'ГИБРИД', desc: h.desc, isNew: !S.discoveredHybrids.includes(h.id), legendary: !!h.legendary, c: -1 };
    return null;
  }
  highlightFor(idx: number) {
    const u = this.units[idx]; if (!u) return;
    this.hintKinds.clear();
    for (const i of this.openSlots()) {
      const hl = this.world.tileHighlights[i];
      if (i === idx) { hl.visible = true; (hl.material as THREE.MeshBasicMaterial).color.set(0x8a96b8); continue; }
      const o = this.fusionOutcome(idx, i);
      if (o) { this.hintKinds.set(i, o.kind); hl.visible = true; (hl.material as THREE.MeshBasicMaterial).color.set(HINT_COL[o.kind]); }
    }
    this.placeHintBadges(idx);
  }
  /** Экранная точка клетки (px). */
  cellScreen(idx: number, y = 1.2, dz = 0): { x: number; y: number } {
    const p = this.world.tileWorld(idx); p.y = y; p.z += dz;
    const v = p.project(this.world.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }
  /** Верхняя кромка открытой сетки на экране (над ней — превью и подсказки, не под пальцем). */
  boardTopY(): number { let m = innerHeight; for (const i of this.openSlots()) m = Math.min(m, this.cellScreen(i, 2.6).y); return Math.max(150, m - 8); }
  placeHintBadges(from: number) {
    this.clearHintBadges();
    const hud = document.getElementById('hud'); if (!hud) return;
    for (const [i, kd] of this.hintKinds) {
      const o = this.fusionOutcome(from, i); if (!o) continue;
      const el = document.createElement('div');
      el.className = 'fz-badge ' + kd + (o.isNew ? ' new' : '');
      el.textContent = o.isNew && kd !== 'merge' ? 'НОВЫЙ' : kd === 'merge' ? 'T' + o.tier : kd === 'hyb' ? 'ГИБРИД' : 'СИНТЕЗ';
      const p = this.cellScreen(i, 0.9, 0.72);
      el.style.left = p.x.toFixed(0) + 'px'; el.style.top = p.y.toFixed(0) + 'px';
      hud.appendChild(el); this.hintBadges.push(el);
    }
  }
  clearHintBadges() { for (const e of this.hintBadges) e.remove(); this.hintBadges = []; }
  /** V17: живое превью результата — карточка над сеткой. to < 0 — сводка по совместимым целям. */
  showMergePreview(from: number, to: number) {
    if (!this.mpv) { this.mpv = document.createElement('div'); this.mpv.id = 'mpv'; document.getElementById('hud')!.appendChild(this.mpv); }
    const el = this.mpv;
    clearTimeout(this.mpvTimer);
    const o = to >= 0 && to !== from && this.openSlots().includes(to) ? this.fusionOutcome(from, to) : null;
    const key = o ? o.kind + ':' + to + ':' + o.name + ':' + o.c : 'sum:' + from + ':' + this.hintKinds.size;
    if (key !== this.mpvKey) {
      this.mpvKey = key;
      if (o) {
        el.className = 'on ' + o.kind + (o.isNew ? ' isnew' : '') + (o.legendary && o.kind === 'hyb' ? ' leg' : '');
        el.innerHTML = '<div class="mp-ic">' + iconize(o.icon) + '</div><div class="mp-b"><div class="mp-h"><span class="mp-tag">' + o.tag + '</span>' + (o.isNew ? '<span class="mp-new">НОВЫЙ!</span>' : '') + '</div>'
          + '<div class="mp-n">' + o.name + ' <small>T' + o.tier + '</small></div><div class="mp-d">' + o.desc + '</div></div>';
        sfx.tap();
      } else {
        let m = 0, hy = 0, tr = 0; for (const k of this.hintKinds.values()) { if (k === 'merge') m++; else if (k === 'hyb') hy++; else tr++; }
        el.className = 'on sum';
        el.innerHTML = m + hy + tr === 0 ? '<div class="mp-b"><div class="mp-n">Пар нет</div><div class="mp-d">Перемести турель на свободную клетку</div></div>'
          : '<div class="mp-b"><div class="mp-n">Тащи на подсветку</div><div class="mp-chips">' + (m ? '<span class="chip merge">' + m + ' · слияние</span>' : '') + (hy ? '<span class="chip hyb">' + hy + ' · гибрид</span>' : '') + (tr ? '<span class="chip tri">' + tr + ' · синтез</span>' : '') + '</div></div>';
      }
    }
    el.style.top = this.boardTopY().toFixed(0) + 'px';
  }
  hideMergePreview(done: FuseOutcome | null) {
    const el = this.mpv; if (!el) return;
    clearTimeout(this.mpvTimer);
    if (done) {
      this.mpvKey = 'done';
      el.className = 'on done ' + done.kind;
      el.innerHTML = '<div class="mp-ic">' + iconize(done.icon) + '</div><div class="mp-b"><div class="mp-h"><span class="mp-tag">' + (done.kind === 'merge' ? 'ГОТОВО' : 'СОЗДАНО') + '</span></div><div class="mp-n">' + done.name + ' <small>T' + done.tier + '</small></div></div>';
      haptic(done.kind === 'merge' ? 6 : 14);
      this.mpvTimer = setTimeout(() => { if (this.mpvKey === 'done' && this.mpv) { this.mpv.className = ''; this.mpvKey = ''; } }, 750) as unknown as number;
    } else { el.className = ''; this.mpvKey = ''; }
  }
  // ---------- V9: скульптурные 3D-снаряды ----------
  projShape(p: Projectile): ProjShape {
    const h = p.hy;
    if (h) {
      if (h.style === 'homing') return 'rocket';
      if (h.mat === 'toxic') return 'acid';
      return ARCH_SHAPE[h.archA];
    }
    return KIND_SHAPE[p.kind];
  }
  drawProjectile(p: Projectile, dt: number) {
    const sh = this.projShape(p);
    _pd.subVectors(p.pos, _pp); if (_pd.lengthSq() < 1e-8) _pd.copy(p.vel);
    _pd.normalize();
    let s = Math.min(1.7, Math.max(0.32, p.size * 4.2)) * (p.hy?.triple ? 1.22 : 1) * (p.cannon ? 1.25 : 1);
    if (sh === 'solar' || sh === 'icicle') s *= 1.15;
    this.proj.add(sh, p.pos, _pd, s, p.color, this.time);
    this.fx.orb(p.pos, p.size * HALO[sh], p.color);
    // характерные следы
    const back = _v.copy(p.pos).addScaledVector(_pd, -0.45 * s), r = Math.random();
    switch (sh) {
      case 'bullet': if (r < 0.55) this.fx.beam(back, p.pos, 0xffb050, 0.04 * s, 0.06); break;
      case 'rocket': if (r < 0.5) this.fx.smoke(back, _v2.set((Math.random() - 0.5) * 0.4, 0.5, (Math.random() - 0.5) * 0.4), 0.16 * s, 0.75, 0xbab4ac); if (r < 0.8) this.fx.spark(back, _v2.copy(_pd).multiplyScalar(-3), 0xffb050, 0.12 * s, 0.18); break;
      case 'magma': if (r < 0.75) this.fx.spark(back, _v2.set((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2), Math.random() < 0.5 ? 0xff6a1a : 0xffd04a, 0.1 * s, 0.45, -7); if (r < 0.2) this.fx.smoke(back, _v2.set(0, 0.6, 0), 0.14 * s, 0.6, 0x4a3a36); break;
      case 'icicle': if (r < 0.4) this.fx.smoke(back, _v2.set(0, 0.2, 0), 0.12 * s, 0.5, 0xeaf8ff); if (r < 0.6) this.fx.spark(back, _v2.set((Math.random() - 0.5), (Math.random() - 0.5), (Math.random() - 0.5)), 0xbff4ff, 0.08 * s, 0.3); break;
      case 'plasma': if (r < 0.8) this.fx.spark(back, _v2.set((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3), p.color, 0.1 * s, 0.22); if (r < 0.12 && dt > 0) this.fx.lightning(p.pos, _v2.copy(p.pos).add(_v.set((Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.4)), p.color, 0.03); break;
      case 'acid': if (r < 0.6) this.fx.spark(back, _v2.set((Math.random() - 0.5), 0.3, (Math.random() - 0.5)), 0x9aff5a, 0.1 * s, 0.5, -9); break;
      case 'void': if (r < 0.7) this.fx.spark(back, _v2.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2), Math.random() < 0.5 ? 0xc08aff : 0xff8af0, 0.09 * s, 0.35); break;
      case 'solar': if (r < 0.7) this.fx.spark(back, _v2.copy(_pd).multiplyScalar(-2), 0xfff0a0, 0.11 * s, 0.25); break;
    }
  }
  // ---------- V8: слоу-мо ----------
  slowMo(d = 0.42) { this.slowMoT = Math.max(this.slowMoT, d + 0.3); this.slowMoN++; }
  tickSlowMo(rdt: number) {
    if (this.slowMoT <= 0) { this.timeScale = 1; return; }
    this.slowMoT = Math.max(0, this.slowMoT - rdt);
    const ease = 0.3;
    if (this.slowMoT > ease) this.timeScale = 0.35;
    else { const k = 1 - this.slowMoT / ease; this.timeScale = 0.35 + 0.65 * (k * k * (3 - 2 * k)); }
  }
  // ---------- V8: дуга-превью скрещивания ----------
  crossPreview(from: number, to: number, local: THREE.Vector3) {
    const valid = to >= 0 && to !== from && this.openSlots().includes(to);
    const tri = valid ? this.tripleOf(from, to) : null;
    const h = tri ? tri.h : valid ? this.crossOf(from, to) : null;
    if (!h) { this.hideCrossPreview(); return; }
    const a = new THREE.Vector3(local.x + this.world.gridGroup.position.x, local.y + 0.5, local.z);
    const b = this.world.tileWorld(to).setY(1.7);
    const mid = a.clone().lerp(b, 0.5); mid.y += 1.3 + a.distanceTo(b) * 0.35;
    this.xCurve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const geo = new THREE.TubeGeometry(this.xCurve, 28, tri ? 0.08 : 0.06, 6, false);
    const arcMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    if (!this.xArc) {
      this.xArc = new THREE.Mesh(geo, arcMat());
      this.xArc.renderOrder = 12; this.xArc.frustumCulled = false; this.world.scene.add(this.xArc);
      this.xBeads = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 12);
      this.xBeads.renderOrder = 13; this.xBeads.frustumCulled = false; this.world.scene.add(this.xBeads);
    } else { this.xArc.geometry.dispose(); this.xArc.geometry = geo; }
    (this.xArc.material as THREE.MeshBasicMaterial).color.set(h.c1);
    (this.xBeads!.material as THREE.MeshBasicMaterial).color.set(tri ? 0xfff0a0 : h.c2);
    this.xArc.visible = true; this.xBeads!.visible = true;
    // V9: вторая дуга C→B и призматическая подсветка обеих клеток
    if (tri) {
      const c = this.world.tileWorld(tri.c).setY(1.7);
      const mid2 = c.clone().lerp(b, 0.5); mid2.y += 1.6;
      this.xCurve2 = new THREE.QuadraticBezierCurve3(c, mid2, b);
      const g2 = new THREE.TubeGeometry(this.xCurve2, 20, 0.08, 6, false);
      if (!this.xArc2) { this.xArc2 = new THREE.Mesh(g2, arcMat()); this.xArc2.renderOrder = 12; this.xArc2.frustumCulled = false; this.world.scene.add(this.xArc2); }
      else { this.xArc2.geometry.dispose(); this.xArc2.geometry = g2; }
      (this.xArc2.material as THREE.MeshBasicMaterial).color.set(h.c2);
      this.xArc2.visible = true;
      for (const i of this.xTri) if (i !== to && i !== tri.c && !this.hintKinds.has(i)) { this.world.tileHighlights[i].visible = false; this.world.tileHighlights[i].scale.setScalar(1); }
      this.xTri = [to, tri.c];
    } else {
      if (this.xArc2) this.xArc2.visible = false; this.xCurve2 = null;
      for (const i of this.xTri) if (!this.hintKinds.has(i)) { this.world.tileHighlights[i].visible = false; this.world.tileHighlights[i].scale.setScalar(1); }
      this.xTri = [];
    }
    this.xTarget = to;
    this.animCrossPreview();
  }
  animCrossPreview() {
    if (!this.xBeads || !this.xBeads.visible || !this.xCurve) return;
    const d = _xd;
    for (let i = 0; i < 12; i++) {
      const two = !!this.xCurve2, cv = two && i >= 6 ? this.xCurve2! : this.xCurve, j = two ? i % 6 : i, n = two ? 6 : 12;
      const k = (this.time * 0.9 + j / n) % 1;
      cv.getPoint(k, d.position); d.rotation.set(0, 0, 0);
      d.scale.setScalar((0.6 + 0.6 * Math.sin(k * Math.PI)) * (two ? 1.25 : 1)); d.updateMatrix(); this.xBeads.setMatrixAt(i, d.matrix);
    }
    this.xBeads.instanceMatrix.needsUpdate = true;
    (this.xArc!.material as THREE.MeshBasicMaterial).opacity = 0.65 + 0.3 * Math.sin(this.time * 12);
    if (this.xArc2 && this.xArc2.visible) (this.xArc2.material as THREE.MeshBasicMaterial).opacity = 0.65 + 0.3 * Math.sin(this.time * 12 + 1.5);
    // призматическое золото-радужное кольцо на B и C
    for (let n = 0; n < this.xTri.length; n++) {
      const hl = this.world.tileHighlights[this.xTri[n]]; hl.visible = true;
      (hl.material as THREE.MeshBasicMaterial).color.setHSL((this.time * 0.6 + n * 0.33) % 1, 1, 0.62);
      hl.scale.setScalar(1.12 + 0.1 * Math.sin(this.time * 10 + n));
    }
  }
  hideCrossPreview() {
    if (this.xArc) this.xArc.visible = false; if (this.xBeads) this.xBeads.visible = false; if (this.xArc2) this.xArc2.visible = false;
    for (const i of this.xTri) if (!this.hintKinds.has(i)) { this.world.tileHighlights[i].visible = false; this.world.tileHighlights[i].scale.setScalar(1); }
    this.xTri = []; this.xCurve2 = null;
    this.xTarget = -1; this.xKey = ''; this.xCurve = null;
  }
  /** V8: визуальный множитель эффектов по тиру. */
  tierFx(tier: number) { return tier >= 10 ? 2.0 : tier >= 7 ? 1.5 : tier >= 4 ? 1.12 : 0.8; }
  clearHighlights() { this.hintKinds.clear(); this.clearHintBadges(); for (const hl of this.world.tileHighlights) { hl.visible = false; hl.scale.setScalar(1); } }

  // ================= главный цикл =================
  update(dt: number) {
    if (this.paused) return;
    this.time += dt;
    // V18: окружение всегда соответствует текущей волне (загрузка, прыжок по главам, перерождение, откат)
    { const bi = biomeIndexForWave(S.wave); if (bi !== this.world.biomeIndex) this.world.setBiome(bi, this.world.biomeIndex < 0); }
    this.curUnit = null; this.updateArena(dt);
    this.animCrossPreview();
    const st = this.st;
    // таймеры бустов
    const hadTurbo = this.turboT > 0, hadRush = this.rushT > 0;
    this.turboT = Math.max(0, this.turboT - dt); this.rushT = Math.max(0, this.rushT - dt);
    this.trialMergeT = Math.max(0, this.trialMergeT - dt); this.stasisT = Math.max(0, this.stasisT - dt);
    for (const k in this.skillCd) this.skillCd[k] = Math.max(0, this.skillCd[k] - dt);
    this.tapCannonCd = Math.max(0, this.tapCannonCd - dt); this.tapAimT = Math.max(0, this.tapAimT - dt);
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.overT > 0) { this.overT = Math.max(0, this.overT - dt); if (Math.random() < 0.6) this.fx.spark(_v.set((Math.random() - 0.5) * 8, 0.6 + Math.random() * 2.4, WALL_Z + (Math.random() - 0.5) * 1.6), _v2.set((Math.random() - 0.5) * 2, 3 + Math.random() * 2, 0), 0xffd34a, 0.13, 0.55, -4); }
    this.statsT -= dt;
    if ((hadTurbo && this.turboT <= 0) || (hadRush && this.rushT <= 0) || this.statsT <= 0) { this.refreshStats(); this.statsT = 1; }

    if (this.defeated) { this.updateVisuals(dt); return; }

    // заряд бесплатного призыва
    if (S.charges < 3) {
      S.spawnCharge += dt / st.spawnInterval;
      while (S.spawnCharge >= 1 && S.charges < 3) { S.spawnCharge -= 1; S.charges++; }
    } else S.spawnCharge = Math.min(S.spawnCharge, 0.999);
    // автоматизация
    if ((S.techs.autoSpawn > 0 || pm(1)) && S.autoSpawnOn && S.charges > 0 && this.emptySlots().length) {
      this.autoSpawnT = (this.autoSpawnT || 0) - dt;
      if (this.autoSpawnT <= 0) { S.charges--; this.spawnUnit(); this.autoSpawnT = 0.35; }
    }
    if (this.autoMergeActive()) {
      this.autoMergeT -= dt;
      if (this.autoMergeT <= 0) { this.autoMergeStep(); this.autoMergeT = this.autoMergeInterval(); }
    }
    if (S.techs.autoCast > 0 && S.autoCastOn) {
      this.autoCastT -= dt;
      if (this.autoCastT <= 0) {
        this.autoCastT = 1;
        const alive = this.monsters.filter(m => !m.dead).length;
        if (alive >= 6 || this.boss) { this.castSkill('orbital') || this.castSkill('stasis'); }
        if (alive >= 1) this.castSkill('rush');
      }
    }
    // мега-ящик
    if (!this.megaReady && S.maxWave >= 2 && this.time >= this.megaReadyAt) {
      this.megaReady = true;
      this.world.crate.visible = true;
      this.world.crate.position.set(this.world.gridGroup.position.x + 3.9, 3, WALL_Z + 2.6);
      this.hooks.dirty();
    }
    // ярость / адреналин
    if (this.adrenalineT > 0) { this.adrenalineT -= dt; if (this.adrenalineT <= 0) { this.adrenalineT = 0; this.refreshStats(); } }
    else this.fever = Math.max(0, this.fever - dt * 0.018);
    this.updateHZones(dt);
    // лавовые зоны
    for (let i = this.lavaZones.length - 1; i >= 0; i--) {
      const z = this.lavaZones[i]; z.t -= dt; z.fx -= dt;
      if (z.t <= 0) { this.lavaZones.splice(i, 1); continue; }
      for (const m of this.monsters) if (!m.dead && !m.air && !m.fly && Math.hypot(m.pos.x - z.pos.x, m.pos.z - z.pos.z) < z.r) { m.hp -= z.dps * dt; m.burn = Math.max(m.burn, 0.5); if (m.hp <= 0) this.kill(m, 1); }
      if (z.fx <= 0) { z.fx = 0.12; const a = Math.random() * 6.28, rr = Math.random() * z.r; this.fx.spark(_v.set(z.pos.x + Math.cos(a) * rr, 0.1, z.pos.z + Math.sin(a) * rr), _v2.set(0, 2.5, 0), 0xff6a1a, 0.16, 0.5); }
    }
    // главная пушка цитадели
    this.cannonT -= dt * st.rateMul * this.odMul();
    const ctg = this.boss && !this.boss.dead && this.boss.pos.z >= ENGAGE_MIN_Z ? this.boss : this.frontTargets(1)[0];
    if (ctg) {
      const cw = this.world.cannon.getWorldPosition(_v);
      const yaw = Math.atan2(-(ctg.pos.x - cw.x), -(ctg.pos.z - cw.z));
      const hd = this.world.cannonHead; let df = yaw - hd.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); if (this.tapAimT <= 0) hd.rotation.y += df * Math.min(1, dt * 8);
      if (this.cannonT <= 0) {
        const stage = this.bastionStage();
        this.cannonT = 2.4 / (1 + stage * 0.2);
        const mz = this.world.cannonMuzzle.getWorldPosition(new THREE.Vector3());
        const dmg = unitBaseDamage(this.bestTier()) * this.st.dmgMul * (1.2 + stage * 0.6);
        const p: Projectile = { kind: 'shell', pos: mz.clone(), vel: new THREE.Vector3(), target: ctg, aim: ctg.pos.clone(), dmg, splash: 1.6 + stage * 0.3, knock: 4 + stage, color: 0xffd34a, size: 0.22, life: 3, homing: 5, crit: Math.random() < this.st.crit, cannon: true };
        p.vel.subVectors(ctg.pos, mz).normalize().multiplyScalar(26);
        this.projectiles.push(p);
        this.fx.flash(mz, 0xffd080, 2.2, 0.12); this.fx.burst(mz, 0xfff0c0, 10, 4, 0.12, 0.3, 0, 0.3);
        this.world.cannonRecoil = 1; sfx.shot('cannon'); this.fx.shake(0.04);
        this.fx.muzzleBlast(mz, p.vel.clone().normalize(), 0xffd080, 1.6, true);
        if (node('twin') > 0) {
          const mz2 = this.world.cannonMuzzle2.getWorldPosition(new THREE.Vector3());
          const p2: Projectile = { ...p, pos: mz2.clone(), vel: new THREE.Vector3(), aim: ctg.pos.clone(), color: 0x7af0ff };
          p2.vel.subVectors(ctg.pos, mz2).normalize().multiplyScalar(26); this.projectiles.push(p2);
          this.fx.muzzleBlast(mz2, p2.vel.clone().normalize(), 0x7af0ff, 1.4, true);
        }
      }
    }
    // Сет Вулкана: огненная волна от стены каждые 8 с
    if (setActive('vulcan')) {
      this.volcanoT -= dt;
      if (this.volcanoT <= 0 && this.monsters.some(m => !m.dead && m.pos.z > WALL_Z - 12)) {
        this.volcanoT = 8;
        const at = new THREE.Vector3(0, 0, WALL_Z - 0.5);
        this.fx.ring(at, 0xff6a2a, 12, 0.7); this.fx.ring(at, 0xffd34a, 8, 0.5);
        this.fx.burst(at.clone().setY(0.6), 0xff6a1a, 40, 9, 0.18, 0.6, 2, 0.5);
        const dmgV = unitBaseDamage(this.bestTier()) * this.st.dmgMul * 2;
        for (const m of this.monsters) if (!m.dead && m.pos.z > WALL_Z - 12) { m.burn = 3; m.burnDps = Math.max(m.burnDps, dmgV * 0.3); this.hit(m, dmgV, false, 5, at); if (!m.dead) this.stunMonster(m, 1.0); }
        this.fx.shake(0.2); sfx.boom(true);
      }
    }
    // Орбитальные пилоны: лазеры поддержки
    if (pm(2) && this.world.pylons.length) {
      this.pylonT -= dt * st.rateMul;
      if (this.pylonT <= 0) {
        const tg = this.frontTargets(2);
        if (tg.length) {
          this.pylonT = 2.2;
          tg.forEach((t, i) => {
            const pi = i % this.world.pylons.length; const from = this.world.pylonTip(pi, new THREE.Vector3()); const to = t.pos.clone().setY(t.pos.y + 0.6);
            this.fx.beam(from, to, 0x7af0ff, 0.14, 0.22); this.fx.beam(from, to, 0xffffff, 0.05, 0.18); this.fx.flash(from, 0x7af0ff, 1, 0.1);
            this.world.pylonFlash[pi] = 1;
            this.hit(t, unitBaseDamage(this.bestTier()) * this.st.dmgMul * 2.5, false, 2, from);
          });
          sfx.zap();
        }
      }
    }
    // регенерация бастиона
    S.bastionHp = Math.min(st.maxHp, S.bastionHp + st.maxHp * st.regen * dt * 0.25);
    if (this.invulnT > 0) this.invulnT -= dt;
    if (this.goldenDrop) { this.goldenDrop.t -= dt; if (this.goldenDrop.t <= 0) this.goldenDrop = null; }
    if (this.reserveTiers.length) { this.reserveT -= dt; if (this.reserveT <= 0) { this.reserveT = 1; const fr = this.emptySlots(); if (fr.length) { this.spawnUnit(this.reserveTiers.shift()!, fr[0], true, true); this.hooks.toast('🎁 Золотая турель из резерва выставлена'); } } }

    // волны
    this.dpsT += dt; if (this.dpsT >= 1) { this.dpsEma = this.dpsEma * 0.8 + (this.dmgAcc / this.dpsT) * 0.2; this.dmgAcc = 0; this.dpsT = 0; }
    if (this.raid) {
      this.raid.t -= dt;
      const rb = this.raid.boss;
      if (rb.phase === 1 && this.raid.t < 24) this.enrage(rb);
      if (this.raid.t <= 0) this.endRaid();
    } else if (this.blitz) {
      this.blitz.t -= dt; this.blitz.spawnT -= dt;
      if (this.blitz.spawnT <= 0) {
        this.blitz.spawnT = Math.max(0.18, 0.55 - (60 - this.blitz.t) * 0.006);
        const r = Math.random();
        this.spawnMonster(r < 0.5 ? 'slime' : r < 0.8 ? 'brute' : r < 0.93 ? 'flyer' : 'golem', true, 0.5);
      }
      if (this.blitz.t <= 0) this.endBlitz();
    } else if (!this.waveDone) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.queue.length) {
        { const qk = this.queue.shift()!; let champ = false; if (this.champAt.length && this.spawnedN >= this.champAt[0] && CHAMP_KINDS.includes(qk)) { champ = true; this.champAt.shift(); } this.spawnedN++; this.spawnMonster(qk, false, 1, champ ? { champ: true } : {}); }
        this.spawnTimer = Math.max(0.3, Math.max(0.35, 1.25 - S.wave * 0.012) * spawnGapMul(S.wave)) * (0.7 + Math.random() * 0.6);
      }
      if (!this.queue.length && !this.monsters.some(m => (!m.event || m.kid) && !m.dead)) this.waveCleared();
    } else {
      if (S.draftDue <= 0 && !this.draftOpen) this.nextWaveT -= dt;
      if (this.nextWaveT <= 0) this.startWave();
    }
    // золотой гоблин-раш
    if (S.maxWave >= 8 && !this.blitz) {
      if (this.goblinRushT > 0) {
        this.goblinRushT -= dt; this.goblinSpawnT -= dt;
        if (this.goblinSpawnT <= 0) { this.goblinSpawnT = 0.7; this.spawnMonster('goblin', true, 1); }
      } else {
        this.goblinNext -= dt;
        if (this.goblinNext <= 0) {
          this.goblinRushT = 30; this.goblinNext = 160 + Math.random() * 60;
          this.hooks.banner('💰 ЗОЛОТОЙ ГОБЛИН-РАШ!', '30 секунд · лови золото!', 'gold');
          sfx.fanfare();
        }
      }
    }

    // юниты
    const targets = this.frontTargets(1);
    const tgt = targets[0];
    for (const u of this.units) {
      if (!u) continue;
      if (this.drag && this.drag.moving && this.drag.idx === u.idx) continue;
      { // V10: живые турели — восходящие стихийные искры (батч glslVfx, 0 draw calls)
        const wl = u.hybrid ? (u.hybrid.triple ? 3 : 2) : u.tier >= 10 ? 2 : u.tier >= 7 ? 1 : 0;
        if (wl && Math.random() < dt * wl * 1.6) { const wp = this.world.tileWorld(u.idx); const c = u.hybrid ? (Math.random() < 0.5 ? u.hybrid.c1 : u.hybrid.c2) : unitDef(u.tier).glow; this.fx.spark(_tm.set(wp.x + (Math.random() - 0.5) * 0.9, 1.2 + Math.random() * 0.6, wp.z + (Math.random() - 0.5) * 0.9), _tm2.set((Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3), c, 0.07, 0.9, 0.6); }
      }
      const d = unitDef(u.tier);
      if (tgt) {
        u.vis.root.getWorldPosition(_v);
        const yaw = Math.atan2(-(tgt.pos.x - _v.x), -(tgt.pos.z - _v.z));
        const h = u.vis.head;
        let diff = yaw - h.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        h.rotation.y += diff * Math.min(1, dt * 12);
        // V16: своя дальность у класса турели (ближние / средние / дальние) и потолок скорострельности ×3.2
        const reach = ENGAGE_Z[engageClassOfKind(u.hybrid ? (u.hybrid.triple ? 'rail' : 'mid') : d.kind)];
        const rr = rateResolve(u.syn.rate * st.rateMul * this.odMul() * (this.surgeT > 0 ? 1.5 : 1));
        u.ovDmg = rr.dmg;
        if (tgt.pos.z >= reach) {
          u.cd -= dt * (u.hybrid ? u.hybrid.rate : d.rate) * rr.rate;
          if (u.cd <= 0) { u.cd += 1; if (u.cd < -1) u.cd = 0; this.fire(u, tgt); }
        } else u.cd = Math.max(u.cd, 0);
      } else u.cd = Math.max(u.cd, 0);
    }

    // снаряды
    this.fx.beginOrbs(); this.proj.begin();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      _pp.copy(p.pos);
      p.life -= dt;
      let done = p.life <= 0;
      if (p.arc) {
        p.arc.t += dt / p.arc.dur;
        const k = Math.min(1, p.arc.t);
        p.pos.lerpVectors(p.arc.from, p.arc.to, k); p.pos.y = p.arc.from.y * (1 - k) + Math.sin(k * Math.PI) * p.arc.h;
        if (k >= 1) { p.target = null; p.pos.copy(p.arc.to); this.impact(p); done = true; }
      } else {
        if (p.target && !p.target.dead) p.aim.copy(p.target.pos).setY(p.target.pos.y + 0.6 * (p.target.boss ? 2 : 1));
        if (p.homing > 0) {
          _v.subVectors(p.aim, p.pos);
          const spd = Math.max(p.vel.length(), 18);
          _v.normalize().multiplyScalar(spd + 6 * dt);
          p.vel.lerp(_v, Math.min(1, p.homing * dt));
          p.vel.setLength(Math.min(40, spd + 20 * dt));
        } else p.vel.y -= 6 * dt;
        // проверка по отрезку пути за кадр, чтобы быстрые снаряды не пролетали мимо
        _v.copy(p.vel).multiplyScalar(dt);
        const segLen = _v.length();
        _v2.subVectors(p.aim, p.pos);
        const tProj = segLen > 0 ? Math.max(0, Math.min(segLen, _v2.dot(_v) / segLen)) : 0;
        const closest = segLen > 0 ? _v2.addScaledVector(_v, -tProj / segLen).length() : _v2.length();
        p.pos.addScaledVector(p.vel, dt);
        const hitR = 0.45 + (p.target ? p.target.def.size * (p.target.boss ? 1.2 : 0.6) : 0);
        if (closest < hitR || p.pos.y < 0.05) { if (closest < hitR) p.pos.copy(p.aim); this.impact(p); done = true; }
      }
      if (done) { this.projectiles.splice(i, 1); continue; }
      this.drawProjectile(p, dt);
    }
    this.fx.endOrbs(); this.proj.end();

    // монстры
    this.starList.length = 0; this.champList.length = 0; this.aegisList.length = 0;
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      const root = m.vis.root;
      // V18: тёплый блик попадания вместо белой заливки — потолок ~40%, затухание ~85 мс
      m.flash = Math.max(0, m.flash - dt * 12);
      const fl = 0.4 * Math.min(1, m.flash * 1.25);
      for (const fm of m.vis.flashMats) { fm.emissive.setRGB(fl, fl * 0.8, fl * 0.5); fm.emissiveIntensity = 1; }
      if (m.recoil > 0) m.recoil = Math.max(0, m.recoil - dt * 7);
      { const u = root.userData; if (!u.st) { u.st = [0, 0, 0, 0]; u.st2 = [0, 0, 0]; }
        const st4 = u.st as number[], st3 = u.st2 as number[];
        st4[0] = m.slow > 0 && !m.dead ? 1 : 0; st4[1] = m.burn > 0 ? 1 : 0; st4[2] = (m.shredT || 0) > 0 ? 1 : 0; st4[3] = m.dazeT > 0 ? 1 : 0;
        st3[0] = m.shimT > 0 ? 1 : 0; st3[2] = m.recoil;
        st3[1] = m.kind === 'shellshed' && !m.shedDone ? Math.max(0, Math.min(1, (0.92 - m.hp / m.maxHp) / 0.4)) : 0; u.crack = st3[1]; }
      m.squash = Math.max(0, m.squash - dt * 7);
      root.userData.ph = m.wob;
      if (m.dead) {
        m.deathT += dt;
        m.vel.y -= 22 * dt; m.pos.addScaledVector(m.vel, dt);
        root.rotation.x += m.spin.x * dt; root.rotation.z += m.spin.z * dt; root.rotation.y += m.spin.y * dt;
        if (m.pos.y < 0 && m.vel.y < 0) { m.pos.y = 0; m.vel.y *= -0.35; m.vel.x *= 0.6; m.vel.z *= 0.6; }
        m.shadow.position.set(m.pos.x, 0.03, m.pos.z); m.shadow.scale.setScalar(m.shadow.userData.base * Math.max(0.3, 1 - m.pos.y * 0.15));
        if (m.deathT > 0.75) { this.burstMonster(m); this.dropVis(m); this.monsters.splice(i, 1); }
        continue;
      }
      if (m.burn > 0) { m.burn -= dt; m.hp -= m.burnDps * dt; if (m.hp <= 0) this.curEl = 'pyro'; if (Math.random() < 0.4) this.fx.spark(_v.copy(m.pos).setY(0.6 + Math.random() * 0.6), _v2.set(0, 2, 0), 0xff6a1a, 0.12, 0.35); if (m.hp <= 0) { this.kill(m, 2); continue; } }
      if (m.slow > 0) m.slow -= dt;
      if (m.dazeT > 0) m.dazeT -= dt;
      if (m.stunT > 0) m.stunT -= dt;
      if (m.stunCd > 0) m.stunCd -= dt;
      if (m.slow > 0) {
        if (Math.random() < 0.07) this.fx.spark(_v.copy(m.pos).setY(0.4 + Math.random() * 1.2), _v2.set((Math.random() - 0.5) * 0.6, 1.1, (Math.random() - 0.5) * 0.6), 0xaaf0ff, 0.13, 0.55);
        if (Math.random() < 0.02) this.fx.billow(_v.copy(m.pos).setY(0.5), 0.35, 0xcff4ff, 0.8);
      }
      if (m.burn > 0 && Math.random() < 0.12) this.fx.spark(_v.copy(m.pos).setY(1.1 + Math.random() * 0.6), _v2.set((Math.random() - 0.5) * 0.4, 2.6, (Math.random() - 0.5) * 0.4), 0xffd03a, 0.1, 0.7);
      if ((m.shredT || 0) > 0 && Math.random() < 0.08) this.fx.spark(_v.copy(m.pos).setY(0.5 + Math.random()), _v2.set(0, 1.0, 0), 0x8aff4a, 0.11, 0.6);
      if (m.dazeT > 0 && Math.random() < 0.25) this.fx.spark(_v.copy(m.pos).setY(this.headY(m)), _v2.set(Math.cos(this.time * 9) * 1.4, 1.2, Math.sin(this.time * 9) * 1.4), 0xfff08a, 0.12, 0.35);
      if (m.stunT > 0) { this.starList.push({ x: m.pos.x, y: m.pos.y + this.headY(m), z: m.pos.z, s: Math.max(0.75, root.scale.x * 0.85) }); if (Math.random() < 0.1) this.fx.spark(_v.copy(m.pos).setY(this.headY(m)), _v2.set((Math.random() - 0.5) * 2, 1.4, (Math.random() - 0.5) * 2), 0xffe14a, 0.1, 0.4); }
      if (m.champ) this.champList.push({ x: m.pos.x, y: m.pos.y + this.headY(m), z: m.pos.z, s: root.scale.x });
      if (m.aegis > 0) this.aegisList.push({ x: m.pos.x, y: m.pos.y + this.headY(m), z: m.pos.z, s: root.scale.x, f: m.aegis / Math.max(1, m.aegisMax) });
      this.updateSpecial(m, dt);
      const frozen = this.stasisT > 0 || m.stagger > 0 || m.stunT > 0 || m.assault || (m.raid && m.pos.z >= WALL_Z - 9);
      if (m.air) {
        m.vel.y -= 20 * dt;
        m.pos.addScaledVector(m.vel, dt);
        root.rotation.x += m.spin.x * dt; root.rotation.z += m.spin.z * dt;
        if (m.pos.y <= 0) {
          m.pos.y = 0;
          if (m.vel.y < -4) { m.vel.y *= -0.35; m.vel.x *= 0.5; m.vel.z *= 0.5; m.spin.multiplyScalar(0.5); this.fx.burst(_v.copy(m.pos).setY(0.1), 0xccbb99, 3, 2, 0.1, 0.3); }
          else { m.air = false; m.vel.set(0, 0, 0); m.squash = Math.max(m.squash, 0.75); m.landT = 0.6; m.spin.set(0, 0, 0); }
        }
        m.pos.x = Math.max(-LANE_HALF - 1, Math.min(LANE_HALF + 1, m.pos.x));
        m.pos.z = Math.max(SPAWN_Z - 6, m.pos.z);
      } else {
        root.rotation.x *= 0.85; root.rotation.z *= 0.85;
        if (!frozen) {
          const spd = m.speed * (m.slow > 0 ? 0.55 : 1) * (m.dazeT > 0 ? 0.55 : 1) * st.enemySpeed;
          m.pos.z += spd * dt;
          m.wob += dt * spd * 4;
          if (m.kind === 'slime' || m.kind === 'matryoshka') { const s = 1 + Math.sin(m.wob * 1.5) * 0.12; m.vis.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s)); m.vis.body.position.y = Math.max(0, Math.sin(m.wob * 1.5)) * (m.kind === 'slime' ? 0.25 : 0.3); }
          else if (m.kind === 'raider') { m.vis.body.position.y = 1.15 + Math.sin(m.wob * 0.45) * 0.2 + Math.sin(m.wob * 0.13) * 0.08; m.vis.body.rotation.x = Math.sin(m.wob * 0.45 + 1) * 0.07; m.vis.body.rotation.z = Math.sin(m.wob * 0.3) * 0.09; }
          else if (m.kind === 'flyer') { m.vis.body.position.y = 1.5 + Math.sin(m.wob) * 0.2; if (m.vis.wings) { m.vis.wings[0].rotation.z = Math.sin(m.wob * 3) * 0.6; m.vis.wings[1].rotation.z = -Math.sin(m.wob * 3) * 0.6; } }
          else if (m.boss) {
            const s = Math.sin(m.wob * 0.7);
            m.vis.body.rotation.z = s * 0.05; m.vis.body.position.y = Math.abs(s) * 0.16;
            const stp = Math.floor(m.wob * 0.7 / Math.PI), prevStp = root.userData.stompN as number | undefined;
            if (prevStp !== undefined && stp !== prevStp) { this.fx.burst(_v.copy(m.pos).setY(0.1).setX(m.pos.x + (stp % 2 ? 0.9 : -0.9)), 0xccbb99, 5, 2.4, 0.16, 0.5, 1, 0.3); this.fx.shake(0.06); }
            root.userData.stompN = stp;
          }
          else { m.vis.body.rotation.z = Math.sin(m.wob) * 0.08; m.vis.body.position.y = Math.abs(Math.sin(m.wob)) * 0.08; }
        }
      }
      if (m.assault) { // V15: ритмичный выпад-таран по воротам
        const cd = m.boss ? 1.3 : 0.95, ph = 1 - Math.max(0, m.atkT) / cd;
        m.lunge = Math.max(0, m.lunge - dt * 3.4);
        const wind = ph > 0.6 ? -Math.sin((ph - 0.6) / 0.4 * Math.PI * 0.5) : 0, pose = wind + m.lunge * m.lunge * 1.5;
        m.vis.body.position.z = -pose * 0.38; m.vis.body.rotation.x = -pose * 0.5; root.userData.lng = 1;
      } else if (root.userData.lng) { m.vis.body.position.z = 0; m.vis.body.rotation.x = 0; root.userData.lng = 0; }
      if (this.stasisT > 0) for (const fm of m.vis.flashMats) { fm.emissive.setRGB(0.2, 0.5, 0.9); }
      if (m.squash > 0) {
        const q = Math.sin(m.squash * Math.PI) * 0.28;
        if (m.kind === 'slime' || m.kind === 'matryoshka') m.vis.body.scale.multiply(_v2.set(1 + q, 1 - q, 1 + q));
        else m.vis.body.scale.set(1 + q, 1 - q * 1.1, 1 + q);
      } else if (m.kind !== 'slime' && m.kind !== 'matryoshka') m.vis.body.scale.set(1, 1, 1);
      if (m.popIn < 1) { // V11: мягкое появление (easeOutBack)
        m.popIn = Math.min(1, m.popIn + dt * 3.2); const kk = m.popIn - 1; const ps = Math.max(0.01, 1 + 2.70158 * kk * kk * kk + 1.70158 * kk * kk);
        if (frozen && (m.kind === 'slime' || m.kind === 'matryoshka')) m.vis.body.scale.set(1, 1, 1);
        m.vis.body.scale.multiplyScalar(ps);
      }
      if (m.landT > 0) { m.landT = Math.max(0, m.landT - dt); const tt = 0.6 - m.landT; const kk2 = Math.exp(-5.5 * tt) * Math.cos(tt * 19); m.vis.body.scale.multiply(_v2.set(1 + 0.22 * kk2, 1 - 0.3 * kk2, 1 + 0.22 * kk2)); const sy2 = 1 - 0.3 * kk2; root.userData.landMin = Math.min((root.userData.landMin as number | undefined) ?? 9, sy2); root.userData.landMax = Math.max((root.userData.landMax as number | undefined) ?? 0, sy2); }
      if (m.boss) { const br = Math.sin(this.time * 1.8); m.vis.body.scale.multiply(_v2.set(1 - br * 0.012, 1 + br * 0.03, 1 - br * 0.012)); }
      if (m.roarT && m.roarT > 0) { m.roarT = Math.max(0, m.roarT - dt); const r = Math.sin((1 - m.roarT / 0.5) * Math.PI); m.vis.body.scale.set(1 - r * 0.12, 1 + r * 0.28, 1 - r * 0.12); m.vis.body.rotation.x = -r * 0.18; }
      m.shadow.position.set(m.pos.x, 0.03, m.pos.z);
      m.shadow.scale.setScalar(m.shadow.userData.base * Math.max(0.35, 1 - m.pos.y * 0.15));
      // прорыв к воротам — V15: враги упираются в стену и бьют ритмичными выпадами (3 удара), пока их не добьют
      if (m.pos.z >= WALL_Z - 0.4 - m.def.size * 0.4) {
        if (m.kind !== 'goblin' && !this.blitz && !this.raid) {
          if (!m.assault) { m.assault = true; m.atkT = 0.3; m.atkN = 0; m.lunge = 0; }
          if (m.kind === 'raider' || m.kind === 'flyer') m.wob += dt * 9;
          const held = this.stasisT > 0 || m.stagger > 0 || m.stunT > 0;
          if (!held) m.atkT -= dt;
          if (!held && m.atkT <= 0) {
            m.atkT = m.boss ? 1.3 : 0.95; m.atkN++; m.lunge = 1;
            let dmgB = m.dmg * (m.boss ? 3 : 1) * 0.4;
            if (S.shield > 0) { const ab = Math.min(S.shield, dmgB); S.shield -= ab; dmgB -= ab; this.fx.ring(new THREE.Vector3(m.pos.x, 0, WALL_Z), 0x5ae0ff, 2, 0.4); }
            S.bastionHp -= this.invulnT > 0 ? 0 : dmgB;
            this.fx.burst(_v.set(m.pos.x, 1, WALL_Z), 0xff4a3a, 14, 5, 0.14, 0.4); this.fx.burst(_v.set(m.pos.x, 1.2, WALL_Z), 0xffd34a, 10, 6.5, 0.1, 0.35, -2);
            this.world.wallShake = Math.min(1.5, this.world.wallShake + (m.boss ? 1.5 : m.champ ? 1 : 0.5));
            this.fx.shake(m.boss ? 0.5 : m.champ ? 0.2 : 0.07); if (this.time - this.gateSfxT > 0.15) { this.gateSfxT = this.time; sfx.boom(m.boss); }
            this.fx.text(_v.set(m.pos.x, 2.4, WALL_Z), '-' + fmt(m.dmg * (m.boss ? 3 : 1) * 0.4) + ' 🛡️', 'hurt');
            if (S.bastionHp <= 0 && !this.defeated) { S.bastionHp = 0; this.defeated = true; this.hooks.defeat(); sfx.alarm(); }
          }
          if (m.atkN < 3) continue;
        }
        if (m.boss) this.boss = null;
        if (!m.event) this.waveKills++;
        this.dropVis(m); this.monsters.splice(i, 1);
        if (S.bastionHp <= 0 && !this.defeated) { S.bastionHp = 0; this.defeated = true; this.hooks.defeat(); sfx.alarm(); }
      } else if (m.assault) m.assault = false;
    }
    this.updateVisuals(dt);
  }
  autoSpawnT = 0;

  updateVisuals(dt: number) {
    const t = this.time;
    for (const u of this.units) {
      if (!u) continue;
      if (u.pop < 1) {
        u.pop = Math.min(1, u.pop + dt * 3.2);
        const k = u.pop; const s = k < 1 ? Math.max(0.01, 1 + Math.sin(k * Math.PI) * 0.45 - (1 - k) * 0.5) : 1;
        u.vis.root.scale.setScalar(s * (u.vis.root.userData.tScale || 1));
      }
      u.recoil = Math.max(0, u.recoil - dt * 8);
      const h = u.vis.head;
      h.position.z = u.recoil * 0.06;
      if (!u.vis.recoil) { const k = u.recoil * u.recoil * 0.2; h.position.x = Math.sin(h.rotation.y) * k; h.position.z = Math.cos(h.rotation.y) * k; }
      if (u.vis.recoil) { u.vis.recoil.position.z = u.recoil * u.recoil * 0.24; u.vis.recoil.rotation.x = -u.recoil * u.recoil * 0.08; }
      if (u.vis.float) h.position.y = u.vis.baseY + Math.sin(t * 2 + u.idx) * 0.08;
      for (let i = 0; i < u.vis.spin.length; i++) { const s = u.vis.spin[i]; s.rotation.y += dt * (1.5 + i * 0.7); }
      if (this.selected === u.idx) u.vis.root.position.y = 0.96 + 0.2 + Math.sin(t * 8) * 0.06;
      else if (!(this.drag && this.drag.moving && this.drag.idx === u.idx)) u.vis.root.position.y = 0.96;
    }
    if (this.hintKinds.size) { const k = 0.5 + 0.5 * Math.sin(t * 7); for (const [i, kd] of this.hintKinds) { if (this.xTri.includes(i)) continue; const hl = this.world.tileHighlights[i]; hl.visible = true; (hl.material as THREE.MeshBasicMaterial).color.set(HINT_COL[kd]).multiplyScalar(i === this.xTarget ? 1.5 : 0.7 + 0.4 * k); } }
    for (const l of this.world.linkGroup.children) { const mm = (l as THREE.Mesh).material as THREE.MeshBasicMaterial; mm.opacity = 0.55 + Math.sin(t * 6) * 0.3; }
    const turbo = this.turboT > 0;
    const trm = this.world.turboRing.material as THREE.MeshBasicMaterial;
    trm.color.set(this.adrenalineT > 0 ? 0xff5a2a : 0x3affff);
    trm.opacity = turbo || this.adrenalineT > 0 ? 0.55 + Math.sin(t * 10) * 0.35 : 0;
    (this.world.auraRing.material as THREE.MeshBasicMaterial).opacity = this.st.golden ? 0.35 + Math.sin(t * 2) * 0.15 : 0;
    this.world.turboRing.rotation.z = t;
    this.fx.coinTarget.set(0, 2.2, WALL_Z + 3);
  }
}

export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  n = Math.floor(n);
  if (n < 1000) return String(n);
  const u = ['K', 'M', 'B', 'T', 'aa', 'ab', 'ac', 'ad', 'ae', 'af', 'ag', 'ah'];
  let i = -1; let v = n;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$/, '') + u[i];
}
