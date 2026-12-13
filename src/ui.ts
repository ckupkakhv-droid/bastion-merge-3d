import {
  UNITS, unitDef, UPGRADES, TECHS, TALENTS, RELICS, DIFFICULTIES, BIOMES, biomeIndexForWave, MONSTERS, BOSS_NAMES,
  ACHIEVEMENTS, PRESTIGE_WAVE, AD_LOYALTY_STEP, SYNERGIES, type RelicId, type UpgradeId, type TechId, type TalentId,
} from './config';
import { HYBRIDS, TRIPLES, ARCH, STYLE_LABEL, archOfTier } from './fusions';
import { MAT_LABEL } from './scene/turretMaterials';
import { wheelInfo } from './state';
import { goldPerKill } from './config';
import { awakenCost, GEM_SURGE, GEM_CRATE, SURGE_SECONDS, goldTrim } from './balance';
import { S, save, questProgress, achValue, achClaimable, refreshDaily, stat, loginInfo, markLoginClaimed, LOGIN_REWARDS } from './state';
import { Game, fmt, MILESTONES, ARENA_EVENTS, type GameHooks } from './game';
import { PERKS, RARITY, perkDef, rollDraft, type PerkId } from './perks';
import { sfx, setMuted, unlockAudio, haptic } from './systems/audio';
import { SLOT_ORDER } from './scene/world';
import { iconHtml } from './ui/icons';
import { RELIC_SETS, RELIC_MAX } from './config';
import {
  TERRITORIES, conquered, tributePending, tributeRate, TRIBUTE_CAP_H, cmdLevel, cmdPoints, CMD_BRANCHES, node, nodeUnlocked, buyNode,
  setActive, setProgress, relicUpCost, grantRelic, upgradeRelic, PASS, passNeed, passReady, passClaimable, passLabel, addPass, SKINS,
  rollRelicId, PRESTIGE_MILESTONES, pm, addXp,
} from './meta';

const $ = (id: string) => document.getElementById(id)!;
type Tab = 'up' | 'tech' | 'codex' | 'goals' | 'prestige';
const TAB_TITLES: Record<Tab, [string, string]> = { up: ['⚔️', 'Апгрейды'], tech: ['🧪', 'Технологии'], codex: ['📖', 'Кодекс'], goals: ['🎯', 'Цели'], prestige: ['🏰', 'Империя'] };
const SUBS: Partial<Record<Tab, [string, string][]>> = {
  codex: [['arsenal', 'Арсенал'], ['hybrids', 'Парные'], ['triples', 'Тройные'], ['relics', 'Реликвии']],
  goals: [['pass', 'Путь Бастиона'], ['quests', 'Задания'], ['road', 'Дорожная карта']],
  prestige: [['map', 'Карта мира'], ['cmd', 'Командир'], ['rebirth', 'Перерождение']],
};

interface ModalBtn { label: string; cls: string; act: () => void | Promise<void>; id?: string }

export class UI implements GameHooks {
  g: Game;
  tab: Tab | null = null;
  private dirtyFlag = true;
  private drawT = 0; private hudT = 0;
  private lastGold = 0;
  private bannerT: number | undefined;
  private modalQueue: (() => void)[] = [];
  modalOpen = false;
  sub: Record<string, string> = { codex: 'arsenal', goals: 'pass', prestige: 'map' };

  constructor(g: Game) {
    this.g = g;
    g.hooks = this;
    this.bind();
  }

  // ================= GameHooks =================
  toast(msg: string) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    const box = $('toasts'); box.appendChild(el);
    while (box.childElementCount > 3) box.firstElementChild!.remove();
    setTimeout(() => el.remove(), 2700);
  }
  banner(title: string, sub = '', cls = '') {
    const b = $('banner');
    b.className = ''; void b.offsetWidth;
    $('bnT').textContent = title; $('bnS').textContent = sub;
    b.className = 'on ' + cls;
    clearTimeout(this.bannerT);
    this.bannerT = window.setTimeout(() => { b.className = cls; }, cls === 'wave' ? 1300 : 2200);
  }
  dirty() { this.dirtyFlag = true; }
  openTab(t: string) { this.open(t as Tab); }
  megaOffer() {
    this.modal({ icon: '🎁', title: 'МЕГА-ЯЩИК', body: 'Редкий юнит на <b>+2 уровня</b> выше призыва!<br>' + unitDef(this.g.st.spawnTier + 2).icon + ' <b>' + unitDef(this.g.st.spawnTier + 2).name + '</b> (T' + (this.g.st.spawnTier + 2) + ')',
      btns: (S.megaTokens > 0 ? [{ label: '🎟️ Жетоном (' + S.megaTokens + ')', cls: 'mb-ok', id: 'mTokMega', act: () => { S.megaTokens--; this.g.adMegaBox(true); } }] : [] as ModalBtn[]).concat([{ label: '📺 Открыть за рекламу', cls: 'mb-ad', id: 'mAdMega', act: () => this.g.adMegaBox() }, { label: 'Позже', cls: 'mb-no', act: () => {} }]) });
  }
  bossChest(gold: number, crystals: number, relic: RelicId | null) {
    const r = relic ? RELICS.find(x => x.id === relic)! : null;
    const give = (mult: number) => {
      S.gold += gold * mult; S.crystals += crystals * mult;
      for (let i = 0; r && i < mult; i++) this.relicToast(r.id, grantRelic(r.id));
      this.g.refreshStats(); sfx.reward(); this.pulse('gold'); this.pulse('cry'); save(); this.dirty();
    };
    this.modal({ icon: '🧰', title: 'СУНДУК БОССА', body: 'Босс повержен! Трофеи:',
      rew: ['🪙 ' + fmt(gold), '💎 ' + crystals].concat(r ? [r.icon + ' ' + r.name] : []),
      btns: [
        { label: '▶ AD · Забрать ×2<small>двойная награда</small>', cls: 'mb-ad', id: 'mAdDouble', act: async () => { const ok = await this.g.watchAd('boss_loot_x2'); give(ok ? 2 : 1); } },
        { label: 'Забрать', cls: 'mb-ok', act: () => give(1) },
      ] });
  }
  defeat() {
    const can = this.g.canSecondWind();
    const btns: ModalBtn[] = [];
    if (can) btns.push({ label: '▶ AD · ВТОРОЙ ШАНС<small>+60% HP и ударная волна</small>', cls: 'mb-ad', id: 'mAdRevive', act: async () => {
      const ok = await this.g.adRevive();
      if (!ok) { this.toast('Реклама не загрузилась — попробуй ещё раз'); this.defeat(); }
    } });
    btns.push({ label: 'Завершить забег<small>откат на 2 волны, серия сохранится</small>', cls: 'mb-no', id: 'mEndRun', act: () => this.g.retreat() });
    this.modal({ icon: '🏰', title: can ? 'БАСТИОН ПОД УГРОЗОЙ!' : 'БАСТИОН ПАЛ!', cls: 'sw',
      body: can ? 'Ещё не всё потеряно, Командир!<br>Второй шанс вернёт <b>60% HP</b>, отбросит врагов <b>ударной волной</b> и даст <b>щит на 3 с</b>.' : 'Стены не выдержали натиск.<br>Серия волн сохранится — вернёмся сильнее!',
      rew: ['🌊 Серия: ' + S.streak, '⚔️ Волна ' + S.wave], btns, noClose: true });
  }
  blitzResult(kills: number, crystals: number, relic: RelicId | null) {
    const r = relic ? RELICS.find(x => x.id === relic)! : null;
    S.crystals += crystals; if (r) this.relicToast(r.id, grantRelic(r.id));
    this.g.refreshStats(); save();
    this.modal({ icon: '⏱️', title: 'БЛИЦ ЗАВЕРШЁН', body: 'Побеждено врагов: <b>' + kills + '</b>', rew: ['💎 ' + crystals].concat(r ? [r.icon + ' ' + r.name] : []), btns: [{ label: 'Отлично!', cls: 'mb-ok', act: () => {} }] });
    sfx.reward();
  }

  relicToast(id: RelicId, res: { isNew: boolean; shards: number; setDone: string | null }) {
    const r = RELICS.find(x => x.id === id)!;
    if (res.isNew) this.toast(r.icon + ' Новая реликвия: ' + r.name);
    else this.toast(r.icon + ' Дубликат → 🔷 +' + res.shards + ' осколков');
    if (res.setDone) { const s = RELIC_SETS.find(x => x.id === res.setDone)!; setTimeout(() => this.banner('✨ СЕТ СОБРАН!', s.icon + ' ' + s.bonus + ' · ' + s.desc, 'biome'), 500); sfx.fanfare(); }
    this.g.refreshStats();
  }
  // ================= Roguelite: выбор перка =================
  perkDraft() {
    if (this.g.draftOpen || S.draftDue <= 0) return;
    if (this.modalOpen) { this.modalQueue.push(() => this.perkDraft()); return; }
    this.g.draftOpen = true; this.g.paused = true; this.modalOpen = true;
    const nCards = pm(3) ? 4 : 3;
    let cards = rollDraft(S.perks, false, nCards);
    let rerolled = false, double = false; const picked: PerkId[] = [];
    const wrap = document.createElement('div'); wrap.id = 'draft'; wrap.className = 'draft';
    document.body.appendChild(wrap);
    const close = (ids: PerkId[]) => {
      for (const id of ids) S.perks[id] = (S.perks[id] || 0) + 1;
      S.perkDrafts++; S.draftDue = 0; this.g.xp(15); addPass(5);
      wrap.classList.add('out');
      setTimeout(() => wrap.remove(), 260);
      this.g.draftOpen = false; this.g.paused = false; this.modalOpen = false;
      this.g.refreshStats(); this.g.computeSynergies();
      const best = Math.max(...ids.map(id => ['common', 'rare', 'epic', 'legendary'].indexOf(perkDef(id).rarity)));
      sfx.perkPick(best);
      this.banner(ids.length > 1 ? '🃏 ' + ids.length + ' ПЕРКА!' : perkDef(ids[0]).icon + ' ' + perkDef(ids[0]).name.toUpperCase(), ids.length > 1 ? ids.map(i => perkDef(i).icon).join(' ') : perkDef(ids[0]).desc, 'unit');
      this.g.fx.shake(0.25); save(); this.dirty();
      const next = this.modalQueue.shift(); if (next) next();
    };
    const render = () => {
      wrap.innerHTML = '<div class="dr-wrap"><div class="dr-top"><div class="dr-k">ВОЛНА ' + S.draftDue + ' ПРОЙДЕНА</div><div class="dr-h">ВЫБОР ПЕРКА</div><div class="dr-s">' + (double ? 'Выбери 2 карты · осталось ' + (2 - picked.length) : 'Выбери 1 карту — действует до перерождения') + '</div></div><div class="cards' + (cards.length > 3 ? ' four' : '') + '">' +
        cards.map((id, i) => {
          const p = perkDef(id); const lv = S.perks[id] || 0; const r = RARITY[p.rarity];
          return '<button class="pcard r-' + p.rarity + (picked.includes(id) ? ' picked' : '') + '" data-id="' + id + '" style="--rc:' + r.color + ';--pc:' + p.color + ';animation-delay:' + (i * 0.12) + 's"><span class="pc-r">' + r.name + '</span><span class="pc-ic">' + p.icon + '</span><span class="pc-n">' + p.name + '</span><span class="pc-d">' + p.desc + '</span><span class="pc-l">' + (lv ? 'ур. ' + lv + ' → ' + (lv + 1) : 'НОВЫЙ') + '</span></button>';
        }).join('') + '</div><div class="dr-btns">' +
        (rerolled || double || picked.length ? '' : '<button class="dbtn re" id="drReroll">▶ AD · Новые перки<small>3 новые карты · реже обычные</small></button>') +
        (cards.length > 1 && !double ? '<button class="dbtn all" id="drAll">▶ AD · Взять 2 перка<small>выбери две карты сразу</small></button>' : '') + '</div></div>';
      wrap.querySelectorAll<HTMLButtonElement>('.pcard').forEach(b => b.onclick = () => { const id = b.dataset.id as PerkId; if (!double) { close([id]); return; } if (picked.includes(id)) return; picked.push(id); sfx.cardFlip(0); if (picked.length >= 2) close([...picked]); else render(); });
      const re = wrap.querySelector('#drReroll') as HTMLButtonElement | null;
      if (re) re.onclick = async () => { const ok = await this.g.watchAd('perk_reroll'); this.g.paused = true; if (ok) { rerolled = true; cards = rollDraft(S.perks, true, nCards); render(); sfx.whoosh(); cards.forEach((_, i) => sfx.cardFlip(i)); } };
      const all = wrap.querySelector('#drAll') as HTMLButtonElement | null;
      if (all) all.onclick = async () => { const ok = await this.g.watchAd('perk_double_pick'); this.g.paused = true; if (ok) { double = true; render(); sfx.whoosh(); } };
    };
    render();
    sfx.whoosh(); cards.forEach((_, i) => sfx.cardFlip(i));
  }
  showPerks() { this.showBuild(); }
  /** V4: лист «Текущий билд» — перки, сеты, синергии, множители. */
  showBuild() {
    const g = this.g; const st = g.st;
    const owned = PERKS.filter(p => (S.perks[p.id] || 0) > 0);
    let h = '<div class="bsec">🃏 Перки забега</div>';
    h += owned.length ? owned.map(p => { const rr = (RARITY as any)[p.rarity] || {}; return '<div class="brow" style="--rc:' + (rr.color || '#9ab') + '"><span class="br-ic">' + p.icon + '</span><span class="br-m"><b>' + p.name + '</b><small>' + p.desc + '</small></span><span class="br-lv">ур.' + S.perks[p.id] + '</span></div>'; }).join('') : '<div class="bempty">Перки выдаются каждые 5 волн</div>';
    h += '<div class="bsec">💎 Сеты реликвий</div>';
    h += RELIC_SETS.map(s => { const p = setProgress(s.id), on = setActive(s.id); return '<div class="brow' + (on ? ' on' : '') + '" style="--rc:' + s.color + '"><span class="br-ic">' + s.icon + '</span><span class="br-m"><b>' + s.name + ' · ' + s.bonus + '</b><small>' + s.desc + '</small></span><span class="br-lv">' + (on ? 'АКТИВЕН' : p + '/3') + '</span></div>'; }).join('');
    h += '<div class="bsec">🔗 Синергии сетки</div>';
    const syn = Object.entries(g.activeSyn);
    h += syn.length ? syn.map(([id, n]) => { const s = SYNERGIES.find(x => x.id === id)!; return '<div class="brow on" style="--rc:#' + s.color.toString(16).padStart(6, '0') + '"><span class="br-ic">' + s.icon + '</span><span class="br-m"><b>' + s.name + '</b><small>' + s.desc + '</small></span><span class="br-lv">×' + n + '</span></div>'; }).join('') : '<div class="bempty">Поставь разные типы юнитов рядом</div>';
    const gold = g.units.filter(u => u && u.golden).length;
    h += '<div class="bsec">⚔️ Общие множители</div><div class="bmul">' +
      '<div><span>💥 Урон</span><b>×' + st.dmgMul.toFixed(2) + '</b></div>' +
      '<div><span>⚡ Скорострельность</span><b>×' + st.rateMul.toFixed(2) + '</b></div>' +
      '<div><span>🎯 Крит</span><b>' + Math.round(st.crit * 100) + '% · ×' + st.critMul.toFixed(1) + '</b></div>' +
      '<div><span>🪙 Золото</span><b>×' + st.goldMul.toFixed(2) + '</b></div>' +
      '<div><span>★ Золотые юниты</span><b>' + gold + ' · шанс ' + Math.round(g.goldenChance() * 100) + '%</b></div>' +
      '<div><span>🔗 Сила синергий</span><b>×' + st.synergy.toFixed(2) + '</b></div></div>';
    this.modal({ icon: '🃏', title: 'ТЕКУЩИЙ БИЛД', body: h, cls: 'build', btns: [{ label: 'Закрыть', cls: 'mb-ok', act: () => {} }] });
  }
  raidResult(dmg: number, tier: number, rw: { shards: number; crystals: number; xp: number }, thr: number[]) {
    const names = ['Без медали', 'Бронза', 'Серебро', 'Золото', 'Мифический'];
    void thr;
    this.modal({ icon: tier >= 4 ? '👑' : tier >= 3 ? '🏆' : tier >= 1 ? '🎖️' : '🐉', title: 'РЕЙД ЗАВЕРШЁН', cls: 'raidres t' + tier,
      body: 'Урон рейда: <b class="rr-dmg">' + fmt(dmg) + '</b><div class="rr-tier">' + names[tier] + '</div>',
      rew: ['🔷 ' + rw.shards, '💎 ' + rw.crystals, '⭐ ' + rw.xp + ' XP'], btns: [
        { label: '▶ AD · Забрать ×2<small>двойная награда рейда</small>', cls: 'mb-ad', id: 'mAdRaid', act: async () => { const ok = await this.g.watchAd('boss_loot_x2'); if (ok) { S.relicShards += rw.shards; S.crystals += rw.crystals; this.g.xp(rw.xp); this.g.refreshStats(); save(); } this.pulse('cry'); } },
        { label: 'Забрать', cls: 'mb-ok', act: () => { this.pulse('cry'); } }] });
    sfx.fanfare();
  }

  // ================= V8: Колесо удачи =================
  wheelRot = 0; wheelSpinning = false; wheelLast: { idx: number; label: string } | null = null;
  static WHEEL = [
    { ic: 'coin', label: '🪙 ×8 Золота', short: '×8', w: 18, col: '#ffcf3a', col2: '#ffa21a' },
    { ic: 'crystal', label: '💎 15 Кристаллов', short: '15', w: 17, col: '#4ac8ff', col2: '#1a88e8' },
    { ic: 'shard', label: '💠 15 Осколков', short: '15', w: 16, col: '#8a7aff', col2: '#5a3ae8' },
    { ic: 'gift', label: '🎁 Мега-ящик', short: 'МЕГА', w: 12, col: '#ff7aa8', col2: '#e83a7a' },
    { ic: 'bolt', label: '⚡ Турбо ×3 (60с)', short: '60с', w: 14, col: '#4affd0', col2: '#10b890' },
    { ic: 'crystal', label: '💎 30 Кристаллов', short: '30', w: 10, col: '#3a8aff', col2: '#1a4ad8' },
    { ic: 'shard', label: '💠 30 Осколков', short: '30', w: 9, col: '#c06aff', col2: '#8a2ae0' },
    { ic: 'crown', label: '👑 ДЖЕКПОТ 100 💎!', short: '100', w: 4, col: '#ffb02a', col2: '#ff5a10' },
  ];
  wheelBanner(): string {
    const wi = wheelInfo();
    return '<button class="wheelban' + (wi.free ? ' ready' : '') + '" data-a="wheel" data-id=""><span class="wb-ic"><i class="wb-mini"></i></span><span class="wb-mid"><b>🎡 Колесо удачи</b><small>' +
      (wi.free ? 'Бесплатное вращение готово!' : 'Бесплатно через ' + Math.ceil(wi.wait / 60000) + ' мин · ▶ AD ' + wi.adLeft + '/3') + '</small></span>' +
      (wi.free ? '<span class="wb-badge">FREE</span>' : '<span class="wb-badge ad">▶ ' + wi.adLeft + '</span>') + '</button>';
  }
  openWheel() {
    if (document.getElementById('wheelM')) return;
    if (this.modalOpen) { this.modalQueue.push(() => this.openWheel()); return; }
    this.modalOpen = true; unlockAudio();
    const W = UI.WHEEL; const n = W.length, step = 360 / n;
    const grad = 'conic-gradient(' + W.map((s, i) => s.col + ' ' + (i * step) + 'deg, ' + s.col2 + ' ' + ((i + 1) * step - 0.01) + 'deg').join(', ') + ')';
    let secs = '';
    W.forEach((s, i) => { secs += '<div class="wh-sec" style="transform:rotate(' + (i * step + step / 2) + 'deg)"><div class="wh-in">' + iconHtml(s.ic, 36) + '<b>' + s.short + '</b></div></div>'; });
    let pegs = ''; for (let i = 0; i < n; i++) pegs += '<i style="transform:rotate(' + (i * step) + 'deg)"></i>';
    const el = document.createElement('div'); el.id = 'wheelM';
    el.innerHTML = '<div class="wh-box"><div class="wh-t">🎡 КОЛЕСО УДАЧИ</div><div class="wh-sub" id="whSub"></div>' +
      '<div class="wh-wrap"><div class="wh-glow"></div><div class="wh-wheel" id="whWheel" style="background:' + grad + ';transform:rotate(' + this.wheelRot + 'deg)">' +
      '<div class="wh-lines"></div>' + secs + '<div class="wh-pegs">' + pegs + '</div></div><div class="wh-ptr"></div><button class="wh-cap" id="whCap">SPIN</button></div>' +
      '<div class="wh-res" id="whRes">8 секторов · джекпот 100 💎</div>' +
      '<div class="wh-btns"><button class="wh-go" id="whFree"></button><button class="wh-ad" id="whAd"></button></div><button class="wh-x" id="whClose">Закрыть</button></div>';
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    const upd = () => {
      const wi = wheelInfo(); const f = $('whFree') as HTMLButtonElement, a = $('whAd') as HTMLButtonElement;
      f.textContent = wi.free ? '🎡 Крутить бесплатно' : '⏳ ' + Math.ceil(wi.wait / 60000) + ' мин'; f.disabled = !wi.free || this.wheelSpinning;
      a.textContent = '▶ AD · ещё ' + wi.adLeft + '/3'; a.disabled = wi.adLeft <= 0 || this.wheelSpinning;
      $('whSub').textContent = wi.free ? '1 бесплатное вращение каждые 15 минут' : 'Бесплатное вращение через ' + Math.ceil(wi.wait / 60000) + ' мин';
    };
    upd();
    const close = () => { if (this.wheelSpinning) return; el.remove(); this.modalOpen = false; this.dirty(); if (this.tab) this.renderDrawer(); const nx = this.modalQueue.shift(); if (nx) nx(); };
    $('whClose').onclick = () => { sfx.click(); close(); };
    $('whFree').onclick = () => { if (wheelInfo().free) { S.luckyWheel.lastFreeAt = Date.now(); save(); this.spinWheel(upd); } };
    $('whCap').onclick = () => { if (wheelInfo().free && !this.wheelSpinning) { S.luckyWheel.lastFreeAt = Date.now(); save(); this.spinWheel(upd); } };
    $('whAd').onclick = async () => { if (this.wheelSpinning || wheelInfo().adLeft <= 0) return; const ok = await this.g.watchAd('lucky_wheel'); if (!ok) return; S.luckyWheel.adSpinsToday++; save(); this.spinWheel(upd); };
  }
  spinWheel(upd: () => void) {
    const W = UI.WHEEL; const n = W.length, step = 360 / n;
    let tot = 0; for (const s of W) tot += s.w; let r = Math.random() * tot, idx = 0;
    for (let i = 0; i < n; i++) { r -= W[i].w; if (r <= 0) { idx = i; break; } }
    const start = this.wheelRot; const jitter = (Math.random() - 0.5) * step * 0.6;
    const base = start - (start % 360) + 360 * 6;
    const end = base + (360 - (idx * step + step / 2)) + jitter;
    const dur = 3800; const t0 = performance.now(); let lastPeg = Math.floor(start / step);
    this.wheelSpinning = true; upd(); sfx.whoosh();
    const wheel = $('whWheel'); const res = $('whRes'); res.className = 'wh-res'; res.textContent = 'Крутится…';
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      const rot = start + (end - start) * e; wheel.style.transform = 'rotate(' + rot + 'deg)';
      const peg = Math.floor(rot / step); if (peg !== lastPeg) { lastPeg = peg; sfx.wheelTick(1 - k); }
      if (k < 1 && document.getElementById('wheelM')) requestAnimationFrame(tick);
      else { this.wheelRot = end % 360; this.wheelSpinning = false; this.grantWheel(idx); upd(); }
    };
    requestAnimationFrame(tick);
  }
  grantWheel(idx: number) {
    const g = this.g; const s = UI.WHEEL[idx];
    let txt = s.label;
    switch (idx) {
      case 0: { const gold = Math.round(goldPerKill(Math.max(1, S.wave)) * 8 * 12 * g.st.goldMul); S.gold += gold; txt = '🪙 +' + fmt(gold) + ' золота'; this.pulse('gold'); break; }
      case 1: S.crystals += 15; this.pulse('cry'); break;
      case 2: S.relicShards += 15; break;
      case 3: S.megaTokens += 1; setTimeout(() => { if (S.megaTokens > 0) { S.megaTokens--; g.adMegaBox(true); } }, 900); break;
      case 4: g.turboT = Math.max(g.turboT, 0) + 60; g.refreshStats(); break;
      case 5: S.crystals += 30; this.pulse('cry'); break;
      case 6: S.relicShards += 30; break;
      case 7: S.crystals += 100; this.pulse('cry'); break;
    }
    S.stats.wheelSpins = (S.stats.wheelSpins || 0) + 1;
    this.wheelLast = { idx, label: s.label };
    const res = document.getElementById('whRes'); if (res) { res.className = 'wh-res win' + (idx === 7 ? ' jack' : ''); res.innerHTML = '🎉 ' + txt; }
    document.getElementById('wheelM')?.classList.add('flash'); setTimeout(() => document.getElementById('wheelM')?.classList.remove('flash'), 700);
    if (idx === 7) sfx.jackpot(); else { sfx.fanfare(); sfx.reward(); }
    this.toast('🎡 Колесо удачи: ' + txt);
    save(); this.dirty();
  }

  // ================= V10: настройки =================
  applySettings() {
    const q = S.settings.gfx;
    this.g.world.applyGfx(q);
    this.g.fx.vfx.setQuality(q === 'lite' ? 0.45 : 1);
    setMuted(S.muted);
  }
  openSettings() {
    if (this.modalOpen || document.getElementById('settings')) return;
    this.modalOpen = true;
    const el = document.createElement('div'); el.id = 'settings';
    const tg = (k: string, on: boolean) => '<button class="tg' + (on ? ' on' : '') + '" data-k="' + k + '" aria-label="' + k + '"><i></i></button>';
    const NOTE: Record<string, string> = { lite: 'Плотность пикселей 1.0 · без теней · меньше частиц — максимум FPS', auto: 'Сбалансировано для Samsung S24 · тени · полные эффекты', ultra: 'Полное разрешение экрана · максимум частиц' };
    const draw = () => {
      const s = S.settings;
      el.innerHTML = '<div class="setbox"><button class="set-x" data-k="x">×</button><div class="set-t">⚙️ Настройки</div>' +
        '<div class="set-row"><span class="set-ic">' + (S.muted ? '🔇' : '🔊') + '</span><span class="set-l">Звук<small>Эффекты и музыка боя</small></span>' + tg('sound', !S.muted) + '</div>' +
        '<div class="set-row"><span class="set-ic">📳</span><span class="set-l">Виброотклик (S24)<small>Слияния, сундуки, крит-разломы</small></span>' + tg('haptics', s.haptics) + '</div>' +
        '<div class="set-row"><span class="set-ic">💥</span><span class="set-l">Цифры урона<small>Всплывающий урон и криты</small></span>' + tg('dmg', s.dmgNumbers) + '</div>' +
        '<div class="set-row col"><span class="set-l">🎨 Графика</span><div class="seg">' + ([['lite', 'Лёгкая'], ['auto', 'Авто'], ['ultra', 'Ультра']] as const).map(([k, l]) => '<button data-g="' + k + '" class="' + (s.gfx === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div><div class="set-note">' + NOTE[s.gfx] + '</div></div>' +
        '<div class="set-ver">БАСТИОН: СЛИЯНИЕ И БОЙ · V10</div></div>';
    };
    const close = () => { el.remove(); this.modalOpen = false; this.dirty(); const nx = this.modalQueue.shift(); if (nx) nx(); };
    el.addEventListener('click', e => {
      const t = e.target as HTMLElement; if (t === el) { close(); return; }
      const b = t.closest('button') as HTMLButtonElement | null; if (!b) return;
      unlockAudio();
      const k = b.dataset.k, gm = b.dataset.g;
      if (k === 'x') { sfx.click(); close(); return; }
      if (k === 'sound') { S.muted = !S.muted; setMuted(S.muted); }
      if (k === 'haptics') { S.settings.haptics = !S.settings.haptics; haptic(15); }
      if (k === 'dmg') S.settings.dmgNumbers = !S.settings.dmgNumbers;
      if (gm === 'lite' || gm === 'auto' || gm === 'ultra') { S.settings.gfx = gm; this.applySettings(); }
      sfx.click(); save(); draw();
    });
    draw(); document.body.appendChild(el);
  }
  // ================= V10: карточка осмотра турели =================
  inspIdx = -1; private inspEl: HTMLElement | null = null; private inspT = 0;
  inspect(idx: number) {
    if (idx < 0 || !this.g.units[idx]) { this.closeInspect(); return; }
    this.inspIdx = idx;
    if (!this.inspEl) this.inspEl = this.makeInspect();
    this.renderInspect(true); this.inspEl.classList.add('on');
  }
  closeInspect() { this.inspIdx = -1; this.inspEl?.classList.remove('on'); }
  private makeInspect(): HTMLElement {
    const el = document.createElement('div'); el.id = 'inspect'; document.body.appendChild(el);
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled) return;
      unlockAudio(); const a = b.dataset.a, g = this.g, i = this.inspIdx; if (i < 0) return;
      if (a === 'x') { sfx.click(); g.select(-1); this.closeInspect(); }
      else if (a === 'sell') { if (g.sellUnit(i)) { this.pulse('gold'); this.closeInspect(); } }
      else if (a === 'gem') { const uu = g.units[i]; const ac = awakenCost(uu ? uu.tier : 1); if (S.crystals < ac) { sfx.error(); this.toast('Нужно ' + ac + ' 💎 — или смотри рекламу'); return; } S.crystals -= ac; g.awakenUnit(i); this.pulse('cry'); this.renderInspect(true); }
      else if (a === 'ad') {
        if (Date.now() < g.awakenAdAt) { this.toast('★ Пробуждение за рекламу перезаряжается'); return; }
        g.watchAd('turret_awaken').then(ok => { const u = g.units[i]; if (ok && u && !u.golden) { g.awakenAdAt = Date.now() + 5 * 60 * 1000; g.awakenUnit(i); } if (this.inspIdx === i) this.renderInspect(true); });
      }
      this.dirty();
    });
    return el;
  }
  renderInspect(full = false) {
    const el = this.inspEl, g = this.g; if (!el) return;
    const u = this.inspIdx >= 0 ? g.units[this.inspIdx] : null;
    if (!u) { this.closeInspect(); return; }
    const sell = g.sellValue(u);
    if (full) {
      const h = u.hybrid, d = unitDef(u.tier);
      const name = h ? h.name : (u.tier > 12 ? 'Архонт ' + u.tier : d.name);
      const icon = h ? h.icon : d.icon;
      const kind = h ? (h.triple ? '🔱 Тройной синтез' : h.legendary ? '👑 Легендарный гибрид' : '🧬 Гибрид') : 'Турель · ' + d.short;
      const recipe = h ? (h.triple ? (h.formula || '') : ARCH[h.archA].icon + ' ' + ARCH[h.archA].name + ' + ' + ARCH[h.archB].icon + ' ' + ARCH[h.archB].name) : ARCH[archOfTier(u.tier)].icon + ' ' + ARCH[archOfTier(u.tier)].name;
      const matK = h ? h.mat : ARCH[archOfTier(u.tier)].mat;
      const adCd = Date.now() < g.awakenAdAt;
      el.className = (el.classList.contains('on') ? 'on ' : '') + (u.golden ? 'gold' : '') + (h && h.triple ? ' tri' : '');
      el.innerHTML = '<i class="in-arrow"></i><button class="in-x" data-a="x" aria-label="Закрыть">×</button>' +
        '<div class="in-head"><div class="in-ic">' + icon + '</div><div class="in-nm"><b>' + name + '<span class="in-tier' + (u.golden ? ' g' : '') + '">' + (u.golden ? '★ ' : '') + 'T' + u.tier + '</span></b><span class="in-sub">' + kind + '</span></div></div>' +
        '<div class="in-pills"><span class="in-pill rec">' + recipe + '</span><span class="in-pill mat">💠 ' + (u.golden ? '★ Позолота · ' : '') + MAT_LABEL[matK] + '</span></div>' +
        '<div class="in-stats"><div><span>DPS</span><b class="in-dps">' + fmt(g.unitDps(u)) + '</b></div><div><span>Урон в бою</span><b class="in-dmg">' + fmt(u.damageDealt) + '</b></div></div>' +
        '<div class="in-btns">' + (u.golden ? '<div class="in-gold">★ Пробуждена · урон ×1.6</div>' : '<button class="in-aw" data-a="gem">★ Пробудить <b>' + awakenCost(u.tier) + ' 💎</b></button><button class="in-ad" data-a="ad"' + (adCd ? ' disabled' : '') + '>▶ AD ★</button>') +
        '<button class="in-sell" data-a="sell">Продать <b class="in-sv">+' + fmt(sell) + ' 🪙</b></button></div>';
      // позиция: прямо над сеткой турелей, стрелка — на выбранную турель
      const cam = g.world.camera, W = window.innerWidth, H = window.innerHeight;
      const tp = g.world.tileWorld(u.idx).setY(1.2).project(cam);
      const top = g.world.tileWorld(u.idx % 4).setY(1.6).project(cam);
      const sx = (tp.x * 0.5 + 0.5) * W, syTop = (-top.y * 0.5 + 0.5) * H;
      const w = Math.min(340, W - 16), left = Math.max(8, Math.min(W - w - 8, sx - w / 2));
      el.style.width = w + 'px'; el.style.left = left + 'px';
      el.style.bottom = Math.max(8, Math.min(H - 220, H - syTop + 22)) + 'px';
      el.style.setProperty('--ax', Math.max(18, Math.min(w - 18, sx - left)) + 'px');
    } else {
      const q = (c: string) => el.querySelector(c) as HTMLElement | null;
      const a = q('.in-dps'), b = q('.in-dmg'), c = q('.in-sv');
      if (a) a.textContent = fmt(g.unitDps(u)); if (b) b.textContent = fmt(u.damageDealt); if (c) c.textContent = '+' + fmt(sell) + ' 🪙';
    }
  }

  // ================= модалки =================
  modal(o: { icon: string; title: string; body: string; rew?: string[]; btns: ModalBtn[]; noClose?: boolean; cls?: string }) {
    const show = () => {
      this.modalOpen = true;
      const m = $('modal');
      m.innerHTML = '<div class="mbox ' + (o.cls || '') + '"><div class="m-ic">' + o.icon + '</div><div class="m-t">' + o.title + '</div><div class="m-b">' + o.body + '</div>' +
        (o.rew ? '<div class="m-rew">' + o.rew.map(r => '<span>' + r + '</span>').join('') + '</div>' : '') +
        '<div class="m-btns">' + o.btns.map((b, i) => '<button class="' + b.cls + '" data-i="' + i + '"' + (b.id ? ' id="' + b.id + '"' : '') + '>' + b.label + '</button>').join('') + '</div></div>';
      m.classList.add('on');
      m.querySelectorAll<HTMLButtonElement>('.m-btns button').forEach(btn => {
        btn.onclick = async () => {
          sfx.click();
          const b = o.btns[Number(btn.dataset.i)];
          m.classList.remove('on'); m.innerHTML = '';
          await b.act();
          this.modalOpen = false;
          this.dirty();
          const next = this.modalQueue.shift(); if (next) next();
        };
      });
    };
    if (this.modalOpen) this.modalQueue.push(show); else show();
  }

  // ================= привязка событий =================
  bind() {
    const spawn = $('spawn');
    spawn.addEventListener('pointerdown', e => {
      e.preventDefault(); unlockAudio();
      spawn.classList.add('press'); setTimeout(() => spawn.classList.remove('press'), 90);
      const r = this.g.pressSpawn();
      if (r !== 'full') this.dirty();
    });
    document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => b.addEventListener('click', () => { unlockAudio(); sfx.click(); const t = b.dataset.tab as Tab; this.open(this.tab === t ? null : t); }));
    $('drClose').addEventListener('click', () => this.open(null));
    $('mute').addEventListener('click', () => { unlockAudio(); sfx.click(); this.openSettings(); });
    $('gdrop').addEventListener('click', () => { unlockAudio(); this.goldenOffer(); });
    $('btnMega').addEventListener('click', () => { unlockAudio(); if (this.g.megaReady) this.megaOffer(); else this.toast('Мега-ящик готовится…'); });
    $('btnTurbo').addEventListener('click', () => { unlockAudio(); this.modal({ icon: '⚡', title: 'ТУРБО x3', body: 'На <b>2 минуты</b>:<br>призыв x3 · скорострельность x2 · золото x2', btns: [{ label: '📺 Включить', cls: 'mb-ad', id: 'mAdTurbo', act: () => this.g.adTurbo() }, { label: 'Позже', cls: 'mb-no', act: () => {} }] }); });
    $('btnAMerge').addEventListener('click', () => { unlockAudio(); this.modal({ icon: '♻️', title: 'АВТО-СЛИЯНИЕ', body: '<b>3 минуты</b> юниты сливаются сами.<br>Навсегда — в Техно за 💎', btns: [{ label: '📺 Попробовать', cls: 'mb-ad', act: () => this.g.adAutoMerge() }, { label: 'Позже', cls: 'mb-no', act: () => {} }] }); });
    document.querySelectorAll<HTMLButtonElement>('.skill').forEach(b => b.addEventListener('click', () => { unlockAudio(); const id = b.dataset.skill as 'orbital' | 'stasis' | 'rush'; if (!this.g.castSkill(id)) this.toast('Навык перезаряжается'); }));
    $('togSpawn').addEventListener('click', () => { S.autoSpawnOn = !S.autoSpawnOn; sfx.click(); this.dirty(); });
    $('togMerge').addEventListener('click', () => { S.autoMergeOn = !S.autoMergeOn; sfx.click(); this.dirty(); });
    $('togCast').addEventListener('click', () => { S.autoCastOn = !S.autoCastOn; sfx.click(); this.dirty(); });
    $('drBody').addEventListener('click', e => this.onDrawerClick(e));
    $('nextTier').addEventListener('click', () => this.open('codex'));
    $('goal').addEventListener('click', () => this.open('goals'));
    $('perkChip').addEventListener('click', () => this.showPerks());
  }

  open(t: Tab | null) {
    if (t === 'tech' && S.maxWave < 5 && S.crystals <= 0) { this.toast('🔒 Техно откроется на волне 5'); return; }
    this.tab = t;
    document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => b.classList.toggle('act', b.dataset.tab === t));
    $('drawer').classList.toggle('open', !!t);
    if (t) { this.renderDrawer(); $('drBody').scrollTop = 0; }
  }

  pulse(id: string) { const el = $(id).parentElement!; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }

  // ================= клики в шторке =================
  onDrawerClick(e: Event) {
    const el = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (!el) return;
    const a = el.dataset.a!, id = el.dataset.id || '';
    const g = this.g;
    const fail = () => { sfx.error(); el.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 180 }); };
    switch (a) {
      case 'up': {
        const uid = id as UpgradeId; const d = UPGRADES.find(x => x.id === uid)!;
        const cost = g.upgradeCost(uid);
        if (S.upgrades[uid] >= d.max || S.gold < cost) return fail();
        S.gold -= cost; S.upgrades[uid]++;
        const prevStage = g.bastionStage();
        g.refreshStats();
        if (uid === 'grid') { g.world.setSlots(g.st.slots, SLOT_ORDER[g.st.slots - 1]); this.toast('🧱 Новая клетка открыта!'); g.fx.shake(0.15); }
        if (uid === 'hp') { S.bastionHp = Math.min(g.st.maxHp, S.bastionHp + g.st.maxHp * 0.2); }
        g.world.setBastionStage(g.bastionStage(), g.st.golden);
        if (g.bastionStage() > prevStage) this.banner('🏰 БАСТИОН УЛУЧШЕН', ['Частокол', 'Каменная крепость', 'Кристальная цитадель', 'Орбитальный бастион'][g.bastionStage()], 'biome');
        sfx.fanfare(); break;
      }
      case 'gemSurge': { if (!g.gemSurge()) return fail(); this.pulse('cry'); break; }
      case 'gemCrate': { if (!g.gemCrate()) return fail(); this.pulse('cry'); break; }
      case 'tech': {
        const tid = id as TechId; const d = TECHS.find(x => x.id === tid)!;
        const cost = g.techCost(tid);
        if (S.techs[tid] >= d.max || S.crystals < cost || S.maxWave < d.fromWave) return fail();
        S.crystals -= cost; S.techs[tid]++;
        g.refreshStats(); g.computeSynergies();
        if (S.techs[tid] === 1 && d.max === 1) this.banner('🔓 ' + d.name.toUpperCase(), d.desc, 'unlock');
        if (tid.startsWith('skill') && S.techs[tid] === 1) this.banner('НОВЫЙ НАВЫК!', d.icon + ' ' + d.name, 'skill');
        sfx.fanfare(); break;
      }
      case 'talent': {
        const tid = id as TalentId; const d = TALENTS.find(x => x.id === tid)!;
        const cost = g.talentCost(tid);
        if (S.talents[tid] >= d.max || S.dust < cost) return fail();
        S.dust -= cost; S.talents[tid]++;
        g.refreshStats(); g.world.setBastionStage(g.bastionStage(), g.st.golden);
        sfx.fanfare(); break;
      }
      case 'claimUnit': {
        const t = Number(id); if (S.claimedUnits.includes(t) || !S.discovered.includes(t)) return fail();
        S.claimedUnits.push(t); S.crystals += 2 + Math.ceil(t / 2); g.refreshStats(); sfx.reward(); this.pulse('cry'); break;
      }
      case 'claimBeast': {
        if (S.claimedBeasts.includes(id) || !S.bestiary.includes(id)) return fail();
        S.claimedBeasts.push(id); S.crystals += id.startsWith('boss') ? 5 : 2; g.refreshStats(); sfx.reward(); this.pulse('cry'); break;
      }
      case 'quest': {
        const q = S.quests[Number(id)]; if (!q || q.claimed || questProgress(q) < q.goal) return fail();
        q.claimed = true; S.crystals += q.reward; addPass(40); sfx.reward(); this.pulse('cry'); this.toast('🏆 +40 очков Пути'); break;
      }
      case 'wheel': this.openWheel(); return;
      case 'login7': {
        const li = loginInfo(); if (!li.claimable) return fail();
        this.giveLogin(li.next, 1); sfx.reward(); break;
      }
      case 'login7ad': {
        const li = loginInfo(); if (!li.claimable) return fail();
        g.watchAd('daily_x2').then(ok => { if (!ok || !loginInfo().claimable) return; this.giveLogin(li.next, 2); sfx.reward(); save(); this.dirty(); this.renderDrawer(); });
        break;
      }
      case 'ach': {
        const ad = ACHIEVEMENTS.find(x => x.id === id)!; const c = S.achClaimed[id] || 0;
        if (c >= ad.tiers.length || achValue(ad.stat) < ad.tiers[c]) return fail();
        S.achClaimed[id] = c + 1; S.crystals += ad.reward * (c + 1); sfx.reward(); this.pulse('cry'); break;
      }
      case 'blitz': if (!g.startBlitz()) return fail(); this.open(null); break;
      case 'raid': if (!g.startRaid()) return fail(); this.open(null); break;
      case 'raidad': this.open(null); g.raidAd().then(ok => { if (!ok) this.toast('Попытки на сегодня закончились'); }); break;
      case 'diff': {
        const d = DIFFICULTIES[Number(id)]; if (S.maxWave < d.unlock || S.prestiges < (d.prestige || 0)) return fail();
        S.difficulty = d.id; g.refreshStats(); sfx.click(); this.toast(d.icon + ' Угроза: ' + d.name + ' · награды x' + d.reward); break;
      }
      case 'prestige': {
        const dust = g.prestigeDust(); if (dust <= 0) return fail();
        this.modal({ icon: '🌟', title: 'ПЕРЕРОЖДЕНИЕ', body: 'Волны, золото, сетка и апгрейды сбросятся.<br>Останутся 💎, реликвии, техно, кодекс и достижения.', rew: ['✨ +' + dust],
          btns: [{ label: '🌟 Переродиться', cls: 'mb-ok', act: () => { g.prestige(); this.open('prestige'); } }, { label: 'Отмена', cls: 'mb-no', act: () => {} }] });
        break;
      }
      case 'sub': if (this.tab) this.sub[this.tab] = id; sfx.click(); $('drBody').scrollTop = 0; break;
      case 'tribute': case 'tributeAd': {
        const p = tributePending(); if (p.gold < 1 && p.cry < 1) return fail();
        const give = (k: number) => { S.gold += p.gold * k; S.crystals += p.cry * k; S.tributeAt = Date.now(); this.pulse('gold'); this.pulse('cry'); sfx.coinCascade(6); this.toast('💰 Дань собрана: 🪙 ' + fmt(p.gold * k) + ' 💎 ' + p.cry * k); save(); this.dirty(); this.renderDrawer(); };
        if (a === 'tributeAd') { g.watchAd('daily_x2').then(ok => give(ok ? 2 : 1)); } else give(1);
        break;
      }
      case 'node': {
        if (!buyNode(id)) return fail();
        g.refreshStats(); g.computeSynergies(); g.updateEvolution(); sfx.perkPick(2);
        if (id === 'twin') this.banner('💥 ДВУСТВОЛЬНАЯ ПУШКА', 'Второй светящийся ствол цитадели', 'unlock');
        break;
      }
      case 'relicUp': {
        if (!upgradeRelic(id as RelicId)) return fail();
        g.refreshStats(); sfx.reward(); this.toast('🔷 ' + RELICS.find(x => x.id === id)!.name + ' → ур. ' + S.relics[id as RelicId]); break;
      }
      case 'pass': case 'passX2': {
        const i = Number(id); if (!passReady(i)) return fail();
        const doIt = (k: number) => { this.claimPass(i, k); save(); this.dirty(); this.renderDrawer(); };
        if (a === 'passX2') g.watchAd('daily_x2').then(ok => doIt(ok ? 2 : 1)); else doIt(1);
        break;
      }
      case 'passAd': {
        const day = new Date().toDateString(); if (S.passAdDay !== day) { S.passAdDay = day; S.passAdN = 0; }
        if (S.passAdN >= 3) return fail();
        g.watchAd('pass_boost').then(ok => { if (ok) { S.passAdN++; addPass(100); this.toast('🏆 +100 очков Пути'); save(); this.dirty(); this.renderDrawer(); } });
        break;
      }
      case 'skin': { if (id && !S.skins.includes(id) && !(id === 'cosmic' && pm(5))) return fail(); S.skin = S.skin === id ? '' : id; g.updateEvolution(); sfx.click(); break; }
      case 'adLoyal': { g.watchAd('loyalty_gems').then(ok => { if (ok) { S.crystals += 3; this.toast('💎 +3 за просмотр'); this.dirty(); } }); break; }
    }
    save(); this.dirty(); this.renderDrawer();
  }

  claimPass(i: number, k: number) {
    const st = PASS[i]; S.passClaimed.push(i);
    const n = st.n * k;
    switch (st.t) {
      case 'cry': S.crystals += n; break;
      case 'shards': S.relicShards += n; break;
      case 'mega': S.megaTokens += n; break;
      case 'dust': S.dust += n; break;
      case 'chest': for (let j = 0; j < n; j++) { const id = rollRelicId(); this.relicToast(id, grantRelic(id)); } break;
      case 'skin': S.crystals += n; if (!S.skins.includes(st.skin!)) S.skins.push(st.skin!); S.skin = st.skin!; this.g.updateEvolution(); this.banner('🎨 НОВЫЙ ОБЛИК!', SKINS[st.skin!].name, 'biome'); break;
    }
    sfx.reward(); this.pulse('cry'); this.g.refreshStats();
  }
  private hybridsView(): string {
    const hx = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const known = S.discoveredHybrids;
    let h = '<div class="hy-intro">🧬 <b>Скрещивание:</b> перетащи турели <b>разных стихий</b> (разница ≤ 2 уровня) друг на друга — родится гибрид на уровень выше. Подходящие клетки мерцают <span style="color:#5affff">голубым</span>/<span style="color:#ff6bff">розовым</span>. Два особых гибрида пробуждают <b>легенду</b>!</div>';
    h += '<div class="sec">Гибриды · ' + known.length + '/' + HYBRIDS.length + ' · +5 💎</div><div class="hgrid">';
    const list = [...HYBRIDS].sort((a, b) => (known.includes(b.id) ? 1 : 0) - (known.includes(a.id) ? 1 : 0));
    for (const x of list) {
      const k = known.includes(x.id);
      const recipe = x.parents ? x.parents.map(p => { const ph = HYBRIDS.find(y => y.id === p)!; return k || known.includes(p) ? ph.icon + ' ' + ph.name : '🧬 ???'; }).join(' + ')
        : ARCH[x.archA].icon + ' ' + ARCH[x.archA].name + ' + ' + ARCH[x.archB].icon + ' ' + ARCH[x.archB].name;
      h += '<div class="hcard' + (k ? '' : ' unk') + (x.legendary ? ' leg' : '') + '" style="--c1:' + hx(x.c1) + ';--c2:' + hx(x.c2) + '">' +
        '<div class="hc-ic">' + (k ? x.icon : '❔') + '</div><div class="hc-b"><div class="hc-n">' + (k ? x.name : (x.legendary ? 'Легенда ???' : '???')) + '</div>' +
        '<div class="hc-r">' + recipe + '</div>' +
        (k ? '<div class="hc-tags"><span>' + MAT_LABEL[x.mat] + '</span><span>' + STYLE_LABEL[x.style] + '</span></div><div class="hc-d">' + x.desc + '</div>' : '<div class="hc-d">Ещё не открыт</div>') + '</div></div>';
    }
    return h + '</div>';
  }
  /** V9: Кодекс → Тройные (20 эксклюзивных турелей тройного синтеза). */
  private triplesView(): string {
    const hx = (c: number) => '#' + c.toString(16).padStart(6, '0');
    const known = S.discoveredTriples;
    const total = S.discoveredHybrids.length + known.length;
    let h = '<div class="hy-intro tri">🔱 <b>Тройной синтез:</b> перетащи турель на соседку, рядом с которой (сверху/снизу/слева/справа) стоит <b>третья</b> подходящая — все три сольются в эксклюзивную турель на <b>+2 уровня</b> с бонусом <b>×1.75 урона</b>. Обе клетки загораются <b>золотой радугой</b>. Первое открытие: <b>+10 💎</b>.</div>';
    h += '<div class="tri-sum"><span>🧬 Парные ' + S.discoveredHybrids.length + '/' + HYBRIDS.length + '</span><span>🔱 Тройные ' + known.length + '/' + TRIPLES.length + '</span><span>Всего ' + total + '/' + (HYBRIDS.length + TRIPLES.length) + '</span></div>';
    h += '<div class="sec">🔱 Тройные · ' + known.length + '/' + TRIPLES.length + ' · +10 💎</div><div class="hgrid">';
    const list = [...TRIPLES].sort((a, b) => (known.includes(b.id) ? 1 : 0) - (known.includes(a.id) ? 1 : 0));
    for (const x of list) {
      const k = known.includes(x.id);
      const names = [...new Set(x.triple!)].map(a => ARCH[a].name).join(' · ');
      h += '<div class="hcard tri' + (k ? '' : ' unk') + '" style="--c1:' + hx(x.c1) + ';--c2:' + hx(x.c2) + ';--c3:' + hx(x.c3 ?? 0xffffff) + '">' +
        '<div class="hc-ic">' + (k ? x.icon : '🔱') + '</div><div class="hc-b"><div class="hc-n">' + (k ? x.name : 'Тройной ???') + '</div>' +
        '<div class="hc-f">' + x.formula + '</div><div class="hc-r">' + names + '</div>' +
        '<div class="hc-tags"><span>' + MAT_LABEL[x.mat] + '</span><span>' + STYLE_LABEL[x.style] + '</span>' + (k ? '<span>×1.75</span>' : '<span class="bon">+10 💎</span>') + '</div>' +
        '<div class="hc-d">' + (k ? x.desc : 'Собери формулу из трёх соседних турелей') + '</div></div></div>';
    }
    return h + '</div>';
  }
  private pills(): string {
    const s = this.tab ? SUBS[this.tab] : undefined; if (!s) return '';
    return '<div class="pills">' + s.map(([id, n]) => '<button class="' + (this.sub[this.tab!] === id ? 'act' : '') + '" data-a="sub" data-id="' + id + '">' + (id === 'hybrids' ? '🧬 ' + S.discoveredHybrids.length + '/' + HYBRIDS.length : id === 'triples' ? '🔱 ' + S.discoveredTriples.length + '/' + TRIPLES.length : n) + '</button>').join('') + '</div>';
  }
  // ================= отрисовка шторки =================
  private card(icon: string, title: string, lv: string, desc: string, btn: string, extra = '', cls = '') {
    return '<div class="card ' + cls + '"><div class="c-ic">' + icon + '</div><div class="c-mid"><div class="c-t">' + title + (lv ? '<span class="lv">' + lv + '</span>' : '') + '</div><div class="c-d">' + desc + '</div>' + extra + '</div>' + btn + '</div>';
  }
  /** V7: награда 7-дневной серии (k = 2 после рекламы). */
  giveLogin(d: number, k: number) {
    const g = this.g;
    switch (d) {
      case 1: S.gold += 500 * k; this.pulse('gold'); break;
      case 2: S.crystals += 10 * k; this.pulse('cry'); break;
      case 3: S.relicShards += 10 * k; break;
      case 4: S.crystals += 20 * k; this.pulse('cry'); break;
      case 5: S.megaTokens += k; break;
      case 6: S.relicShards += 25 * k; S.crystals += 35 * k; this.pulse('cry'); break;
      default: S.crystals += 75 * k; this.pulse('cry'); for (let i = 0; i < k; i++) if (!g.spawnUnit(5, -1, true, true)) S.crystals += 35; break;
    }
    markLoginClaimed(d);
    this.toast('📅 День ' + d + ': ' + LOGIN_REWARDS[d - 1].text + (k > 1 ? ' ×2' : ''));
  }
  loginStrip(): string {
    const li = loginInfo();
    let s = '<div class="l7"><div class="l7-h"><b>📅 7 дней</b><span>' + (li.claimable ? 'День ' + li.next + ' — награда ждёт!' : 'Забрано ✔ · завтра день ' + (li.next % 7 + 1)) + '</span></div><div class="l7-row">';
    LOGIN_REWARDS.forEach((r, i) => {
      const d = i + 1; const done = li.claimable ? d <= li.day : d <= li.next; const today = li.claimable && d === li.next;
      s += '<div class="l7-d' + (done ? ' done' : '') + (today ? ' today' : '') + (d === 7 ? ' big' : '') + '"><i>Д' + d + '</i><span class="l7-ic">' + r.icon + '</span><small>' + r.short + '</small>' + (done ? '<em>✔</em>' : '') + '</div>';
    });
    s += '</div>';
    if (li.claimable) s += '<div class="l7-btns"><button class="l7-claim" data-a="login7" data-id="">Забрать</button><button class="l7-ad" data-a="login7ad" data-id="">▶ AD ×2</button></div>';
    return s + '</div>';
  }
  private btn(a: string, id: string, label: string, cls: string) { return '<button class="buy ' + cls + '" data-a="' + a + '" data-id="' + id + '">' + label + '</button>'; }
  private peek<T>(fn: () => void, read: () => T, undo: () => void): T { fn(); this.g.refreshStats(); const v = read(); undo(); this.g.refreshStats(); return v; }

  renderDrawer() {
    if (!this.tab) return;
    const g = this.g; const st = g.st;
    let h = '';
    let title = '<span class="dr-ic">' + TAB_TITLES[this.tab][0] + '</span><span class="dr-tt">' + TAB_TITLES[this.tab][1] + '</span>';
    h += this.pills();
    const sub = this.sub[this.tab];
    if (this.tab === 'up') {
      for (const d of UPGRADES) {
        const lv = S.upgrades[d.id]; const max = lv >= d.max; const cost = g.upgradeCost(d.id);
        const next = <T,>(read: () => T) => this.peek(() => S.upgrades[d.id]++, read, () => S.upgrades[d.id]--);
        let desc = '';
        switch (d.id) {
          case 'damage': desc = 'Урон x' + st.dmgMul.toFixed(2) + ' → <span class="nxt">x' + next(() => g.st.dmgMul).toFixed(2) + '</span>'; break;
          case 'spawnSpeed': desc = 'Заряд ' + st.spawnInterval.toFixed(2) + 'с → <span class="nxt">' + next(() => g.st.spawnInterval).toFixed(2) + 'с</span>'; break;
          case 'grid': desc = max ? 'Сетка 4×3 — максимум' : 'Клеток ' + st.slots + ' → <span class="nxt">' + (st.slots + 1) + '</span>' + (st.slots + 1 === 12 ? ' · сетка 4×3!' : ''); break;
          case 'spawnTier': desc = max ? 'Максимум' : 'Призыв ' + unitDef(st.spawnTier).icon + ' T' + st.spawnTier + ' → <span class="nxt">' + unitDef(Math.min(12, st.spawnTier + 1)).icon + ' T' + (st.spawnTier + 1) + '</span>'; break;
          case 'crit': desc = 'Шанс ' + Math.round(st.crit * 100) + '% → <span class="nxt">' + Math.round(next(() => g.st.crit) * 100) + '%</span> · x' + st.critMul.toFixed(1); break;
          case 'hp': {
            const stage = g.bastionStage(); const need = [6, 18, 35][stage - S.prestiges] ;
            desc = fmt(st.maxHp) + ' → <span class="nxt">' + fmt(next(() => g.st.maxHp)) + '</span> HP' + (need && stage < 3 ? ' · ур.' + need + ': 🏰 ' + ['каменная крепость', 'кристальная цитадель', 'орбитальный бастион'][Math.min(2, stage)] : '');
            break;
          }
          case 'gold': desc = 'Золото x' + st.goldMul.toFixed(2) + ' → <span class="nxt">x' + next(() => g.st.goldMul).toFixed(2) + '</span>'; break;
        }
        const can = S.gold >= cost;
        h += this.card(d.icon, d.name, max ? 'МАКС' : 'ур. ' + lv, desc, max ? this.btn('up', d.id, 'МАКС', 'max') : this.btn('up', d.id, '🪙 ' + fmt(cost), can ? '' : 'off'), '', can && !max ? 'hl' : '');
      }
      if (S.maxWave >= 3) {
        h += '<div class="sec">💎 Усиления за кристаллы</div>';
        h += this.card('⚡', 'Усиление волны', '', 'Урон и скорострельность ×' + g.adrMul().toFixed(1) + ' на ' + SURGE_SECONDS + ' с', this.btn('gemSurge', '', '💎 ' + GEM_SURGE, S.crystals >= GEM_SURGE ? '' : 'off'), '', S.crystals >= GEM_SURGE ? 'hl' : '');
        h += this.card('🎁', 'Золотой ящик', '', 'Золотая турель на +2 ур. выше призыва (T' + (st.spawnTier + 2) + ', урон ×1.6)', this.btn('gemCrate', '', '💎 ' + GEM_CRATE, S.crystals >= GEM_CRATE ? '' : 'off'), '', S.crystals >= GEM_CRATE ? 'hl' : '');
      }
      h += '<div class="sec">Синергии соседей</div>';
      for (const s of SYNERGIES) {
        const a = UNITS.find(u => u.kind === s.a)!, b = UNITS.find(u => u.kind === s.b)!;
        h += this.card(s.icon, s.name, '', a.icon + ' ' + a.short + ' + ' + b.icon + ' ' + b.short + ' → <b>' + s.desc + '</b>', '');
      }
    } else if (this.tab === 'tech') {
      title += ' <small>💎 ' + fmt(S.crystals) + '</small>';
      h += '<div class="sec">Навыки, автоматизация, сила</div>';
      for (const d of TECHS) {
        const lv = S.techs[d.id]; const max = lv >= d.max; const cost = g.techCost(d.id);
        const locked = S.maxWave < d.fromWave;
        const can = !locked && S.crystals >= cost && !max;
        const btn = locked ? this.btn('tech', d.id, '🔒 В' + d.fromWave, 'off') : max ? this.btn('tech', d.id, d.max === 1 ? '✔ ЕСТЬ' : 'МАКС', 'max') : this.btn('tech', d.id, '💎 ' + cost, 'cry' + (can ? '' : ' off'));
        let desc = d.desc;
        if (d.id === 'mergeSpeed') desc += ' · ' + g.autoMergeInterval().toFixed(1) + 'с';
        h += this.card(d.icon, d.name, d.max > 1 ? 'ур. ' + lv : '', desc, btn, '', (locked ? 'locked' : '') + (can ? ' hl' : ''));
      }
    } else if (this.tab === 'codex' && sub === 'hybrids') {
      h += this.hybridsView();
    } else if (this.tab === 'codex' && sub === 'triples') {
      h += this.triplesView();
    } else if (this.tab === 'codex' && sub === 'relics') {
      h += this.relicsView();
    } else if (this.tab === 'codex') {
      const disc = S.discovered;
      const claimU = UNITS.filter(u => disc.includes(u.tier) && !S.claimedUnits.includes(u.tier)).length;
      h += '<div class="sec">Арсенал · ' + disc.filter(t => t <= 12).length + '/12 · +2% урона за каждого</div><div class="grid12">';
      for (const u of UNITS) {
        const known = disc.includes(u.tier); const claimed = S.claimedUnits.includes(u.tier);
        h += '<div class="ucard ' + (known ? '' : 'unk') + '"><span class="u-t">T' + u.tier + '</span><div class="u-ic">' + u.icon + '</div><div class="u-n">' + (known ? u.short : '???') + '</div>' +
          (known && !claimed ? '<button class="claim" data-a="claimUnit" data-id="' + u.tier + '">💎 +' + (2 + Math.ceil(u.tier / 2)) + '</button>' : '') + '</div>';
      }
      h += '</div>';
      const beasts: [string, string, string][] = [['slime', MONSTERS.slime.icon, MONSTERS.slime.name], ['brute', MONSTERS.brute.icon, MONSTERS.brute.name], ['flyer', MONSTERS.flyer.icon, MONSTERS.flyer.name], ['golem', MONSTERS.golem.icon, MONSTERS.golem.name], ['goblin', MONSTERS.goblin.icon, MONSTERS.goblin.name], ['matryoshka', MONSTERS.matryoshka.icon, 'Матрёшка (3→9→27)'], ['shellshed', MONSTERS.shellshed.icon, MONSTERS.shellshed.name], ['brood', MONSTERS.brood.icon, MONSTERS.brood.name], ['bomber', MONSTERS.bomber.icon, MONSTERS.bomber.name], ['blinker', MONSTERS.blinker.icon, MONSTERS.blinker.name], ['caster', MONSTERS.caster.icon, MONSTERS.caster.name], ['raider', MONSTERS.raider.icon, MONSTERS.raider.name], ['champion', '👑', 'Элитный чемпион']];
      BOSS_NAMES.forEach((n, i) => beasts.push(['boss' + i, '💀', n]));
      h += '<div class="sec">Бестиарий · ' + S.bestiary.length + '/' + beasts.length + ' · +3% золота за каждого</div>';
      for (const [k, ic, n] of beasts) {
        const known = S.bestiary.includes(k), cl = S.claimedBeasts.includes(k);
        h += this.card(known ? ic : '❔', known ? n : '???', k.startsWith('boss') ? 'босс' : known ? (({ caster: 'щитует 3 союзников раз в 4.5 с', raider: 'летит над лужами', champion: '×2.8 HP · ворота ×1.6' } as Record<string, string>)[k] || '') : '', known ? (cl ? 'Изучен ✔' : 'Новый вид!') : 'Ещё не встречен', known && !cl ? this.btn('claimBeast', k, '💎 +' + (k.startsWith('boss') ? 5 : 2), 'cry') : '', '', known ? '' : 'locked');
      }
      title += ' <small>' + (claimU ? '🎁 ' + claimU : '') + '</small>';
    } else if (this.tab === 'goals' && sub === 'pass') {
      h += this.loginStrip() + this.passView();
    } else if (this.tab === 'goals' && sub === 'road') {
      h += this.loginStrip() + this.roadmap();
    } else if (this.tab === 'goals') {
      refreshDaily();
      h += this.wheelBanner();
      h += this.loginStrip();
      h += '<div class="sec">Задания дня</div>';
      S.quests.forEach((q, i) => {
        const p = questProgress(q); const done = p >= q.goal;
        h += this.card(q.icon, q.text, p + '/' + q.goal, '💎 ' + q.reward, q.claimed ? this.btn('quest', String(i), '✔', 'max') : this.btn('quest', String(i), done ? 'Забрать' : '💎 ' + q.reward, done ? 'cry' : 'off'), '<div class="prog"><i style="width:' + (p / q.goal * 100).toFixed(0) + '%"></i></div>', done && !q.claimed ? 'hl' : '');
      });
      h += '<div class="sec">Испытания</div>';
      const bl = S.maxWave >= 12; const wait = Math.max(0, S.blitzReadyAt - Date.now());
      h += this.card('⏱️', 'Блиц-испытание', '60 с', bl ? 'Волна врагов без урона по стенам. 💎 и шанс реликвии' : 'Откроется на волне 12', !bl ? this.btn('blitz', '', '🔒 В12', 'off') : g.blitz ? this.btn('blitz', '', 'Идёт…', 'off') : wait > 0 ? this.btn('blitz', '', '⏳ ' + Math.ceil(wait / 60000) + ' мин', 'off') : this.btn('blitz', '', 'Старт', ''), '', bl && !wait ? 'hl' : bl ? '' : 'locked');
      { const rs = g.raidStatus(); const ru = S.maxWave >= 5;
        const rbtn = !ru ? this.btn('raid', '', '🔒 В5', 'off') : rs.active ? this.btn('raid', '', 'Идёт…', 'off') : rs.free ? this.btn('raid', '', 'Охота!', '') : rs.adsLeft > 0 ? this.btn('raidad', '', '📺 Ещё', 'ad') : this.btn('raid', '', 'Завтра', 'off');
        h += this.card('🐉', 'Охота на Босса', '45 с', ru ? 'Мировой Босс бессмертен — нанеси максимум урона. Бронза/Серебро/Золото/Миф: 🔷 осколки, 💎, опыт Командира. ' + (rs.free ? '1 бесплатная попытка' : 'Ещё попытка за рекламу: ' + rs.adsLeft + '/3') + (S.raidBest ? ' · рекорд ' + fmt(S.raidBest) : '') : 'Откроется на волне 5', rbtn, '', ru && (rs.free || rs.adsLeft > 0) && !rs.active ? 'hl raidc' : ru ? 'raidc' : 'locked'); }
      const mil = Math.floor(S.adsWatched / AD_LOYALTY_STEP); const inStep = S.adsWatched % AD_LOYALTY_STEP;
      h += '<div class="sec">Бонус за рекламу</div>';
      h += this.card('📺', 'Лояльность', 'ур. ' + mil, '+5% урона за уровень (сейчас +' + mil * 5 + '%)' + (mil < 2 ? ' · ур.2: золотая отделка бастиона' : ''), this.btn('adLoyal', '', '📺 💎+3', 'ad'), '<div class="prog"><i style="width:' + (inStep / AD_LOYALTY_STEP * 100).toFixed(0) + '%"></i></div>');
      h += '<div class="sec">Достижения</div>';
      for (const a of ACHIEVEMENTS) {
        const c = S.achClaimed[a.id] || 0; const done = c >= a.tiers.length;
        const goal = a.tiers[Math.min(c, a.tiers.length - 1)]; const v = achValue(a.stat); const ready = !done && v >= goal;
        h += this.card(a.icon, a.name, '★'.repeat(c) + '☆'.repeat(a.tiers.length - c), done ? 'Все уровни пройдены!' : fmt(Math.min(v, goal)) + ' / ' + fmt(goal), done ? this.btn('ach', a.id, '✔', 'max') : this.btn('ach', a.id, ready ? 'Забрать' : '💎 ' + a.reward * (c + 1), ready ? 'cry' : 'off'),
          done ? '' : '<div class="prog"><i style="width:' + Math.min(100, v / goal * 100).toFixed(0) + '%"></i></div>', ready ? 'hl' : '');
      }
    } else if (this.tab === 'prestige' && sub === 'map') {
      h += this.mapView();
    } else if (this.tab === 'prestige' && sub === 'cmd') {
      h += this.cmdView();
    } else if (this.tab === 'prestige') {
      title += ' <small>✨ ' + fmt(S.dust) + '</small>';
      h += '<div class="sec">Уровень угрозы</div><div class="seg">';
      for (const d of DIFFICULTIES) {
        const lock = S.maxWave < d.unlock || S.prestiges < (d.prestige || 0);
        h += '<button class="' + (S.difficulty === d.id ? 'act' : '') + (lock ? ' lock' : '') + '" data-a="diff" data-id="' + d.id + '">' + d.icon + ' ' + d.name + '<small>' + (lock ? (d.prestige ? '🔒 ' + d.prestige + '-е перерожд.' : '🔒 волна ' + d.unlock) : 'HP x' + d.hp + ' · награды x' + d.reward) + '</small></button>';
      }
      h += '</div>';
      const dust = g.prestigeDust(); const ok = dust > 0;
      h += '<div class="sec">Звёздное перерождение</div><div class="pres-box"><div class="pd">' + (ok ? 'Ты получишь' : 'Откроется на волне ' + PRESTIGE_WAVE + ' (сейчас ' + S.maxWaveRun + ')') + '</div><div class="pv">✨ ' + (ok ? '+' + dust : '0') + '</div>' +
        '<div class="pd">Чем дальше волна — тем больше пыли. Перерождений: ' + S.prestiges + '</div>' +
        '<button class="big-cta ' + (ok ? '' : 'off') + '" data-a="prestige">🌟 ПЕРЕРОДИТЬСЯ</button></div>';
      h += '<div class="sec">Вехи перерождения</div><div class="road">';
      for (const m of PRESTIGE_MILESTONES) h += '<div class="rd ' + (pm(m.p) ? 'done' : S.prestiges + 1 === m.p || (m.p === 5 && S.prestiges >= 3 && !pm(5)) ? 'next' : '') + '"><span class="rd-ic">' + m.icon + '</span><span class="rd-t"><b>' + m.name + '</b><small>' + m.desc + '</small></span><span class="rd-w">' + (pm(m.p) ? '✅' : 'П' + m.p) + '</span></div>';
      h += '</div>';
      h += '<div class="sec">Звёздная кузня — навсегда</div>';
      for (const d of TALENTS) {
        const lv = S.talents[d.id]; const max = lv >= d.max; const cost = g.talentCost(d.id); const can = S.dust >= cost && !max;
        h += this.card(d.icon, d.name, d.max > 1 ? 'ур. ' + lv : '', d.desc, max ? this.btn('talent', d.id, '✔', 'max') : this.btn('talent', d.id, '✨ ' + cost, 'dust' + (can ? '' : ' off')), '', can ? 'hl' : '');
      }
    }
    $('drTitle').innerHTML = title;
    $('drBody').innerHTML = h;
  }

  private bar(k: number, cls = '') { return '<div class="prog ' + cls + '"><i style="width:' + Math.min(100, k * 100).toFixed(0) + '%"></i></div>'; }
  mapView(): string {
    const p = tributePending(); const r = tributeRate(); const n = S.conquered.length;
    let h = '<div class="sec">Карта мира · завоёвано ' + n + '/5</div><div class="wmap">';
    TERRITORIES.forEach((t, i) => {
      const done = conquered(i); const cur = !done && (i === 0 || conquered(i - 1));
      const k = Math.min(1, (S.maxWave - 1) / t.wave);
      h += '<div class="terr ' + (done ? 'done' : cur ? 'cur' : 'lock') + '" style="--tc:' + t.color + '"><div class="t-ic">' + t.icon + '</div><div class="t-mid"><div class="t-n">' + t.name + '</div><div class="t-b">' + (done ? '✅ ' : '🎯 пройди волну ' + t.wave + ' · ') + t.bonusText + '</div>' + (done ? '' : this.bar(k)) + '</div><div class="t-w">' + (done ? '🚩' : 'В' + t.wave) + '</div></div>';
    });
    h += '</div><div class="sec">Дань территорий</div>';
    if (!n) h += this.card('💰', 'Дань', '', 'Завоюй первую территорию — она начнёт приносить 🪙 и 💎 даже офлайн', '', '', 'locked');
    else {
      h += '<div class="tribute"><div class="tr-top"><span>🪙 ' + fmt(p.gold) + '</span><span>💎 ' + p.cry + '</span></div>' + this.bar(p.hours / TRIBUTE_CAP_H, 'gold') +
        '<div class="tr-s">' + fmt(r.gold) + ' 🪙/ч · ' + r.cry.toFixed(1) + ' 💎/ч · копится до ' + TRIBUTE_CAP_H + ' ч</div><div class="tr-btns"><button class="buy" data-a="tribute" id="tribClaim">Собрать дань</button><button class="buy ad" data-a="tributeAd" id="tribAd">📺 x2 за рекламу</button></div></div>';
    }
    return h;
  }
  cmdView(): string {
    const L = cmdLevel(); const pts = cmdPoints();
    let h = '<div class="cmd-head"><span class="pill-lv">⭐ Ур. ' + L.lvl + '</span><div class="cmd-x">' + this.bar(L.cur / L.need, 'cyan') + '<small>' + Math.floor(L.cur) + ' / ' + L.need + ' опыта · за убийства, слияния, боссов, перки, перерождения</small></div><span class="pill-pt ' + (pts > 0 ? 'on' : '') + '">🎖️ ' + pts + '</span></div>';
    h += '<div class="tree">';
    for (const b of CMD_BRANCHES) {
      h += '<div class="br" style="--bc:' + b.color + '"><div class="br-h">' + b.icon + ' ' + b.name + '</div>';
      for (const nd of b.nodes) {
        const lv = node(nd.id), un = nodeUnlocked(nd.id), max = lv >= nd.max, can = un && !max && pts > 0;
        h += '<button class="nd ' + (lv ? 'has ' : '') + (un ? '' : 'lock ') + (can ? 'can' : '') + '" data-a="node" data-id="' + nd.id + '"><span class="nd-ic">' + (un ? nd.icon : '🔒') + '</span><span class="nd-n">' + nd.name + '</span><span class="nd-d">' + nd.desc + '</span><span class="nd-l">' + lv + '/' + nd.max + '</span></button>';
      }
      h += '</div>';
    }
    return h + '</div>';
  }
  relicsView(): string {
    let h = '<div class="sec">Осколки реликвий: 🔷 ' + S.relicShards + ' · дубликаты из сундуков → осколки</div>';
    for (const s of RELIC_SETS) {
      const act = setActive(s.id); const pr = setProgress(s.id);
      h += '<div class="rset ' + (act ? 'on' : '') + '" style="--sc:' + s.color + '"><div class="rs-h"><span>' + s.icon + ' ' + s.name + '</span><span class="rs-p">' + pr + '/3</span></div><div class="rs-b">' + (act ? '✅ ' : '🔒 ') + '<b>' + s.bonus + '</b>: ' + s.desc + '</div>';
      for (const r of RELICS.filter(x => x.set === s.id)) {
        const lv = S.relics[r.id] || 0; const cost = relicUpCost(r.id); const max = lv >= RELIC_MAX;
        const rc = r.rarity === 'legendary' ? 'leg' : r.rarity === 'epic' ? 'epic' : 'rare';
        h += '<div class="rl ' + rc + (lv ? '' : ' unk') + '"><span class="rl-ic">' + (lv ? r.icon : '❔') + '</span><span class="rl-m"><b>' + (lv ? r.name : '???') + '</b><small>' + r.desc + '</small></span>' +
          (lv ? (max ? '<button class="buy max" data-a="relicUp" data-id="' + r.id + '">МАКС</button>' : '<button class="buy ' + (S.relicShards >= cost ? 'cry' : 'off') + '" data-a="relicUp" data-id="' + r.id + '">ур.' + lv + ' → 🔷' + cost + '</button>') : '<span class="rl-q">из сундуков</span>') + '</div>';
      }
      h += '</div>';
    }
    return h;
  }
  passView(): string {
    const pts = S.passPts; let idx = PASS.findIndex((_, i) => pts < passNeed(i)); if (idx < 0) idx = PASS.length;
    const prevNeed = idx > 0 ? passNeed(idx - 1) : 0; const need = idx < PASS.length ? passNeed(idx) : prevNeed;
    const day = new Date().toDateString(); const adLeft = S.passAdDay === day ? 3 - S.passAdN : 3;
    let h = '<div class="pass-head"><div><b>🏆 Путь Бастиона</b><small>Очки: волны, слияния, боссы, задания</small></div><span class="pill-lv">' + Math.min(idx, 20) + '/20</span></div>' + this.bar(idx >= PASS.length ? 1 : (pts - prevNeed) / Math.max(1, need - prevNeed), 'gold') +
      '<div class="pass-s">' + fmt(pts) + (idx < PASS.length ? ' / ' + fmt(need) + ' до награды ' + (idx + 1) : ' · все награды открыты!') + '</div>' +
      '<button class="buy ad wide" data-a="passAd" id="passAd">' + (adLeft > 0 ? '📺 +100 очков пути (' + adLeft + '/3 сегодня)' : '⏳ Завтра снова +100') + '</button><div class="ptrack">';
    PASS.forEach((st, i) => {
      const got = S.passClaimed.includes(i), ready = passReady(i);
      h += '<div class="pst ' + (got ? 'got ' : '') + (ready ? 'ready ' : '') + (st.major ? 'major' : '') + '"><span class="ps-n">' + (i + 1) + '</span><span class="ps-r">' + passLabel(st) + '</span>' +
        (got ? '<span class="ps-ok">✔</span>' : ready ? '<span class="ps-b"><button class="buy" data-a="pass" data-id="' + i + '">Забрать</button>' + (st.major ? '<button class="buy ad" data-a="passX2" data-id="' + i + '">📺 x2</button>' : '') + '</span>' : '<span class="ps-need">' + fmt(passNeed(i)) + '</span>') + '</div>';
    });
    h += '</div><div class="sec">Облик бастиона</div><div class="skins">';
    const all = ['emerald', 'fire', 'neon', 'cosmic'];
    for (const k of all) {
      const own = S.skins.includes(k) || (k === 'cosmic' && pm(5));
      h += '<button class="skin ' + (S.skin === k ? 'act ' : '') + (own ? '' : 'lock') + '" style="--kc:' + SKINS[k].css + '" data-a="skin" data-id="' + (own ? k : '') + '"><i></i>' + (own ? SKINS[k].name : '🔒 ' + (k === 'cosmic' ? '5-е перерожд.' : 'Путь')) + '</button>';
    }
    return h + '</div>';
  }
  /** Дорожная карта открытий: что откроется дальше и когда. */
  roadmap(): string {
    const g = this.g; const items: { ic: string; t: string; when: string; done: boolean; k: number }[] = [];
    for (const m of MILESTONES) items.push({ ic: m.icon, t: m.text, when: 'волна ' + m.wave, done: S.maxWave >= m.wave, k: m.wave });
    const nextDraft = Math.ceil((S.wave) / 5) * 5;
    items.push({ ic: '🃏', t: 'Выбор перка', when: 'волна ' + nextDraft, done: false, k: nextDraft - 0.5 });
    const h = S.upgrades.hp; const st = g.bastionStage();
    const need = [6, 18, 35].find(x => x > h);
    if (need && st < 3) items.push({ ic: '🏰', t: ['Каменная крепость', 'Кристальная цитадель', 'Орбитальный бастион'][Math.min(2, st)], when: '🛡️ стены ур.' + need, done: false, k: S.wave + (need - h) * 0.8 });
    const tw = (Math.floor(h / 4) + 1) * 4; if (tw <= 16) items.push({ ic: '🗼', t: 'Сторожевая башня у дорожки', when: '🛡️ стены ур.' + tw, done: false, k: S.wave + (tw - h) * 0.7 });
    if (S.upgrades.grid < 6) items.push({ ic: '🧱', t: S.upgrades.grid === 5 ? 'Сетка 4×3 (12 клеток)' : 'Новая клетка', when: '🪙 ' + fmt(g.upgradeCost('grid')), done: false, k: S.wave + 1 });
    const mt = Math.max(...S.discovered); if (mt < 12) items.push({ ic: unitDef(mt + 1).icon, t: 'Юнит: ' + unitDef(mt + 1).name, when: 'слей 2× T' + mt, done: false, k: S.wave + 0.5 });
    TERRITORIES.forEach((t, i) => { if (!conquered(i)) items.push({ ic: '🚩', t: 'Территория: ' + t.name, when: 'волна ' + t.wave, done: false, k: t.wave + 0.9 }); });
    for (const t of TECHS) if (S.maxWave < t.fromWave) { items.push({ ic: t.icon, t: 'Техно: ' + t.name, when: 'волна ' + t.fromWave, done: false, k: t.fromWave + 0.2 }); }
    const up = items.filter(i => !i.done).sort((a, b) => a.k - b.k).slice(0, 6);
    const done = items.filter(i => i.done).slice(-2);
    let html = '<div class="sec">🗺️ Дорожная карта открытий</div><div class="road">';
    for (const d of done) html += '<div class="rd done"><span class="rd-ic">' + d.ic + '</span><span class="rd-t">' + d.t + '</span><span class="rd-w">✅</span></div>';
    up.forEach((d, i) => { html += '<div class="rd ' + (i === 0 ? 'next' : '') + '"><span class="rd-ic">' + d.ic + '</span><span class="rd-t">' + d.t + '</span><span class="rd-w">' + d.when + '</span></div>'; });
    return html + '</div>';
  }

  // ================= красные точки =================
  badges(): Record<Tab, boolean> {
    const g = this.g;
    const up = UPGRADES.some(d => S.upgrades[d.id] < d.max && S.gold >= g.upgradeCost(d.id));
    const tech = TECHS.some(d => S.maxWave >= d.fromWave && S.techs[d.id] < d.max && S.crystals >= g.techCost(d.id));
    const codex = S.discovered.some(t => t <= 12 && !S.claimedUnits.includes(t)) || S.bestiary.some(b => !S.claimedBeasts.includes(b)) || RELICS.some(r => S.relics[r.id] > 0 && S.relics[r.id] < RELIC_MAX && S.relicShards >= relicUpCost(r.id));
    const goals = passClaimable() > 0 || loginInfo().claimable || wheelInfo().free || S.quests.some(q => !q.claimed && questProgress(q) >= q.goal) || achClaimable() > 0;
    const prestige = cmdPoints() > 0 || tributePending().hours >= 1 || g.prestigeDust() > 0 || TALENTS.some(d => S.talents[d.id] < d.max && S.dust >= g.talentCost(d.id));
    return { up, tech, codex, goals, prestige };
  }

  // ================= обновление HUD =================
  onbPulse = false; comboEl: HTMLElement | null = null;
  // ================= V17: обучение первых 60 секунд =================
  ftueEl: HTMLElement | null = null; ftueGuide: HTMLElement | null = null; ftueKey = '';
  ftueHide() {
    if (this.ftueEl) this.ftueEl.className = '';
    if (this.ftueGuide) this.ftueGuide.className = '';
    $('spawn').classList.remove('ftue-glow');
    if (this.onbPulse) { this.g.onboardPulse(null); this.onbPulse = false; }
    this.ftueKey = '';
  }
  ftueSkip() { S.ftue = 9; save(); this.ftueHide(); sfx.click(); }
  ftueTick() {
    const g = this.g;
    const hint = $('hint'); if (hint.className !== 'hint') hint.className = 'hint';
    if (S.ftue < 9 && (S.wave >= 4 || S.discoveredHybrids.length > 0 || S.discoveredTriples.length > 0)) S.ftue = 9;
    if (S.ftue >= 9 || this.modalOpen || !!this.tab || g.paused || g.draftOpen || g.defeated || !!g.drag || g.selected >= 0) { this.ftueHide(); return; }
    if (!this.ftueEl) {
      const el = document.createElement('div'); el.id = 'ftue';
      el.innerHTML = '<b class="ft-n"></b><span class="ft-t"></span><button class="ft-skip" type="button">Пропустить</button>';
      el.querySelector('.ft-skip')!.addEventListener('pointerdown', e => e.stopPropagation());
      el.querySelector('.ft-skip')!.addEventListener('click', e => { e.stopPropagation(); this.ftueSkip(); });
      $('hud').appendChild(el); this.ftueEl = el;
      const gd = document.createElement('div'); gd.id = 'ftueGuide'; gd.innerHTML = '<i class="fg-line"></i><i class="fg-orb"></i><i class="fg-orb o2"></i>';
      $('hud').appendChild(gd); this.ftueGuide = gd;
    }
    const open = g.openSlots();
    let step = 1, pair: number[] | null = null;
    if (S.ftue === 0) {
      for (const i of open) { if (pair) break; for (const j of open) if (i < j && g.canMerge(i, j) && !g.units[i]!.hybrid) { pair = [i, j]; break; } }
      if (pair) step = 2;
    } else {
      step = 3;
      for (const i of open) { if (pair) break; for (const j of open) if (i < j && g.crossOf(i, j)) { pair = [i, j]; break; } }
      if (!pair) { this.ftueHide(); return; }
    }
    if (step === 1 && g.emptySlots().length === 0) { this.ftueHide(); return; }
    const el = this.ftueEl!, gd = this.ftueGuide!;
    const txt = step === 1 ? 'Нажми <b>ПРИЗВАТЬ</b>, чтобы поставить турель' : step === 2 ? 'Перетащи <b>одинаковые</b> турели друг на друга' : 'Попробуй гибрид! Соедини <b>разные</b> турели с <b class="gold">золотой</b> подсветкой';
    const key = step + ':' + (pair ? pair.join(',') : '');
    if (key !== this.ftueKey) {
      this.ftueKey = key;
      el.className = 'on s' + step; el.dataset.step = String(step);
      el.querySelector('.ft-n')!.textContent = step + '/3';
      el.querySelector('.ft-t')!.innerHTML = txt;
    }
    $('spawn').classList.toggle('ftue-glow', step === 1);
    if (step === 1) {
      const r = $('spawn').getBoundingClientRect();
      el.style.top = (r.top - 16).toFixed(0) + 'px';
      gd.className = '';
      if (this.onbPulse) { g.onboardPulse(null); this.onbPulse = false; }
      return;
    }
    el.style.top = g.boardTopY().toFixed(0) + 'px';
    const pa = g.cellScreen(pair![0], 1.3), pb = g.cellScreen(pair![1], 1.3);
    const dx = pb.x - pa.x, dy = pb.y - pa.y;
    gd.className = 'on ' + (step === 2 ? 'merge' : 'hyb');
    gd.style.left = pa.x.toFixed(0) + 'px'; gd.style.top = pa.y.toFixed(0) + 'px';
    gd.style.setProperty('--dx', dx.toFixed(0) + 'px'); gd.style.setProperty('--dy', dy.toFixed(0) + 'px');
    const ln = gd.querySelector('.fg-line') as HTMLElement;
    ln.style.width = Math.hypot(dx, dy).toFixed(0) + 'px'; ln.style.transform = 'rotate(' + Math.atan2(dy, dx).toFixed(3) + 'rad)';
    g.onboardPulse(pair, step === 2 ? 0x2effb4 : 0xffb02e); this.onbPulse = true;
  }
  update(dt: number) {
    const g = this.g; const st = g.st;
    this.hudT -= dt; this.drawT -= dt;
    // каждый кадр: заряд призыва
    const cb = g.raid ? g.raid.boss : g.boss;
    $('bossCue').classList.toggle('on', !!cb && !cb.dead && cb.weakOpen > 0);
    const ring = $('spawnRing') as unknown as SVGCircleElement;
    const k = S.charges >= 3 ? 1 : S.spawnCharge;
    ring.style.strokeDashoffset = String(289 * (1 - k));
    if (this.hudT > 0) return;
    this.hudT = 0.1;
    $('gold').textContent = fmt(S.gold);
    $('cry').textContent = fmt(S.crystals);
    $('dust').textContent = fmt(S.dust);
    ($('dustChip') as HTMLElement).style.display = S.dust > 0 || S.prestiges > 0 ? '' : 'none';
    if (S.gold > this.lastGold * 1.5 + 50) this.pulse('gold');
    this.lastGold = S.gold;
    const bi = biomeIndexForWave(S.wave);
    $('waveNum').textContent = g.raid ? 'Охота' : (g.blitz ? 'Блиц' : 'Волна ' + S.wave) + (g.isBossWave() && !g.blitz ? ' 💀' : '');
    $('biomeName').textContent = BIOMES[bi].icon + ' ' + BIOMES[bi].name;
    const dt2 = $('diffTag'); dt2.className = 'diff' + (S.difficulty ? ' on' : ''); dt2.textContent = DIFFICULTIES[S.difficulty].name; dt2.style.background = S.difficulty === 2 ? '#e8203a' : '#ff7a2a';
    $('waveBar').style.width = (g.waveDone ? 100 : Math.min(100, g.waveKills / Math.max(1, g.waveTotal) * 100)).toFixed(0) + '%';
    const hpK = Math.max(0, S.bastionHp / st.maxHp);
    $('hpBar').style.width = (hpK * 100).toFixed(1) + '%';
    $('hpBar').parentElement!.classList.toggle('low', hpK < 0.35);
    $('hpTxt').textContent = '🛡️ ' + fmt(S.bastionHp) + ' / ' + fmt(st.maxHp) + (S.shield > 0 ? '  +' + fmt(S.shield) + ' щит' : '');
    const pc = Object.values(S.perks).reduce((a, b) => a + b, 0);
    ($('perkChip') as HTMLElement).style.display = pc > 0 ? '' : 'none'; $('perkN').textContent = String(pc);
    const fv = $('fever');
    fv.classList.toggle('on', S.maxWave >= 2 || g.fever > 0);
    fv.classList.toggle('adr', g.adrenalineT > 0);
    $('feverBar').style.width = (g.adrenalineT > 0 ? g.adrenalineT / 8 * 100 : g.fever * 100).toFixed(0) + '%';
    $('feverTxt').textContent = g.adrenalineT > 0 ? '🔥 АДРЕНАЛИН ' + Math.ceil(g.adrenalineT) + 'с' : '🔥 ЯРОСТЬ';
    // цель
    const ms = g.nextMilestone(); const prev = g.prevMilestoneWave(ms);
    const prog = Math.min(1, Math.max(0, ((S.maxWave - prev) + (S.wave >= S.maxWave ? g.waveKills / Math.max(1, g.waveTotal) : 0)) / Math.max(1, ms.wave - prev)));
    $('goalIc').textContent = ms.icon; $('goalTxt').textContent = ms.text; $('goalW').textContent = 'волна ' + ms.wave;
    $('goalBar').style.width = (prog * 100).toFixed(0) + '%';
    // босс
    const bb = $('bossBar');
    if (g.boss && !g.boss.dead) {
      const b = g.boss; bb.classList.add('on'); bb.classList.toggle('rage', b.phase === 2);
      $('bossName').textContent = (b.raid ? '🐉 ' : '💀 ') + b.name.toUpperCase() + (b.raid ? ' · БЕССМЕРТЕН' : b.phase === 2 ? ' · ЯРОСТЬ' : '');
      $('bossHp').style.width = Math.max(0, b.hp / b.maxHp * 100).toFixed(1) + '%';
      $('bossSh').style.width = b.shieldHp > 0 ? Math.min(100, b.shieldHp / (b.raid && g.raid ? g.raid.thr[0] * 0.12 : b.maxHp * 0.08) * 100).toFixed(0) + '%' : '0%';
    } else bb.classList.remove('on');
    const rh = $('raidHud');
    if (g.raid) {
      const r = g.raid; const tier = r.thr.filter(t => r.dmg >= t).length; const max = r.thr[3];
      const nm = ['—', 'БРОНЗА', 'СЕРЕБРО', 'ЗОЛОТО', 'МИФ'];
      rh.className = 'raidhud on t' + tier;
      rh.innerHTML = '<div class="rh-top"><span class="rh-k">УРОН РЕЙДА</span><b id="raidDmg">' + fmt(r.dmg) + '</b><span class="rh-t">⏱️ ' + Math.ceil(r.t) + 'с</span></div>' +
        '<div class="rh-bar"><i style="width:' + Math.min(100, r.dmg / max * 100).toFixed(1) + '%"></i>' + r.thr.map((t, i) => '<em class="' + (r.dmg >= t ? 'ok' : '') + '" style="left:' + (t / max * 100).toFixed(1) + '%"><s>' + ['Б', 'С', 'З', 'М'][i] + '</s></em>').join('') + '</div><div class="rh-tier">' + nm[tier] + '</div>';
    } else if (rh.className !== 'raidhud') { rh.className = 'raidhud'; rh.innerHTML = ''; }
    // события
    let ev = '';
    if (g.turboT > 0) ev += '<span class="evt turbo">⚡ ТУРБО ' + Math.ceil(g.turboT) + 'с</span>';
    if (g.goblinRushT > 0) ev += '<span class="evt gold">💰 ГОБЛИН-РАШ ' + Math.ceil(g.goblinRushT) + 'с</span>';
    if (g.blitz) ev += '<span class="evt blitz">⏱️ БЛИЦ ' + Math.ceil(g.blitz.t) + 'с · 💀 ' + g.blitz.kills + '</span>';
    if (g.rushT > 0) ev += '<span class="evt rush">🤑 x3 ' + Math.ceil(g.rushT) + 'с</span>';
    if (g.trialMergeT > 0) ev += '<span class="evt am">♻️ АВТО ' + Math.ceil(g.trialMergeT) + 'с</span>';
    if (g.stasisT > 0) ev += '<span class="evt turbo">🧊 СТАЗИС ' + Math.ceil(g.stasisT) + 'с</span>';
    if (g.arena || g.surgeT > 0) { const kk = g.arena ? g.arena.kind : 'surge'; const ae = ARENA_EVENTS[kk]; ev += '<span class="evt arena ' + kk + '">' + ae.icon + ' ' + ae.name.toUpperCase() + ' ' + Math.max(0, Math.ceil(kk === 'surge' ? g.surgeT : g.arena!.t)) + 'с</span>'; }
    if (this.inspIdx >= 0) { this.inspT -= dt; if (this.inspT <= 0) { this.inspT = 0.3; this.renderInspect(false); } }
    const evEl = $('events'); if (evEl.innerHTML !== ev) evEl.innerHTML = ev;
    // рекламные кнопки
    const mega = $('btnMega'); mega.classList.toggle('on', S.maxWave >= 2); mega.classList.toggle('ready', g.megaReady); mega.classList.toggle('wait', !g.megaReady);
    $('megaCd').textContent = g.megaReady ? '' : Math.max(0, Math.ceil(g.megaReadyAt - g.time)) + 'с';
    const gdd = g.goldenDrop; const gde = $('gdrop'); gde.classList.toggle('on', !!gdd);
    if (gdd) { $('gdS').textContent = Math.ceil(gdd.t) + ' с'; ($('gdB') as HTMLElement).style.width = (gdd.t / 25 * 100).toFixed(1) + '%'; }
    const tb = $('btnTurbo'); tb.classList.toggle('on', S.maxWave >= 4); tb.classList.toggle('ready', g.turboT <= 0);
    tb.classList.toggle('wait', g.turboT > 0); $('turboCd').textContent = g.turboT > 0 ? Math.ceil(g.turboT) + 'с' : '';
    const am = $('btnAMerge'); const amOwned = S.techs.autoMerge > 0 || S.talents.permMerge > 0;
    am.classList.toggle('on', S.maxWave >= 6 && !amOwned); am.classList.toggle('wait', g.trialMergeT > 0); $('amCd').textContent = g.trialMergeT > 0 ? Math.ceil(g.trialMergeT) + 'с' : '';
    const ly = $('loyal'); ly.classList.toggle('on', S.adsWatched > 0);
    $('loyalLvl').textContent = '+' + Math.floor(S.adsWatched / AD_LOYALTY_STEP) * 5 + '%';
    $('loyalBar').style.width = ((S.adsWatched % AD_LOYALTY_STEP) / AD_LOYALTY_STEP * 100).toFixed(0) + '%';
    // навыки
    for (const [id, el] of [['orbital', 'skOrbital'], ['stasis', 'skStasis'], ['rush', 'skRush']] as const) {
      const b = $(el); const un = g.skillUnlocked(id);
      b.classList.toggle('on', un); const cd = g.skillCd[id];
      b.classList.toggle('ready', un && cd <= 0);
      (b.querySelector('.cdm') as HTMLElement).style.setProperty('--p', (cd / g.skillMaxCd(id) * 100).toFixed(0) + '%');
    }
    // автоматизация
    const t1 = $('togSpawn'), t2 = $('togMerge'), t3 = $('togCast');
    t1.classList.toggle('on', S.techs.autoSpawn > 0); t1.classList.toggle('act', S.autoSpawnOn);
    t2.classList.toggle('on', S.techs.autoMerge > 0 || S.talents.permMerge > 0); t2.classList.toggle('act', S.autoMergeOn);
    t3.classList.toggle('on', S.techs.autoCast > 0); t3.classList.toggle('act', S.autoCastOn);
    // кнопка призыва
    const empty = g.emptySlots().length;
    const sp = $('spawn');
    const cost = g.spawnGoldCost();
    let sub = unitDef(st.spawnTier).icon + ' T' + st.spawnTier;
    if (!empty) sub = 'Сетка полна!';
    else if (S.charges <= 0) sub = S.gold >= cost ? '🪙 ' + fmt(cost) : 'Жми — заряжай!';
    $('spawnSub').textContent = sub;
    sp.classList.toggle('empty', !empty || (S.charges <= 0 && S.gold < cost));
    $('pips').querySelectorAll('i').forEach((p, i) => p.classList.toggle('on', i < S.charges));
    // следующий юнит
    const maxT = Math.max(...S.discovered);
    const nt = Math.min(maxT + 1, 99);
    const nd = unitDef(Math.min(nt, 12));
    $('nextTier').innerHTML = '<span class="nt-ic">' + nd.icon + '</span><b>T' + nt + '</b>' + (nt <= 12 ? nd.short : 'Архонт+');
    // V17: плавный старт первых 60 секунд (неблокирующие подсказки)
    this.ftueTick();
    // V8: умная подсветка рекламных медальонов в моменты напряжения
    { const tense = S.bastionHp < g.st.maxHp * 0.65 || !!g.boss;
      const tb2 = $('btnTurbo'), mg2 = $('btnMega');
      const tOn = tense && g.turboT <= 0 && tb2.classList.contains('on');
      const mOn = tense && !tOn && g.megaReady && mg2.classList.contains('on');
      tb2.classList.toggle('smart', tOn); mg2.classList.toggle('smart', mOn); }
    // V7: серия убийств / Сверхзаряд
    const od = g.overT > 0, showC = g.combo >= 5 || od;
    const cEl = this.comboEl || (this.comboEl = (() => { const e = document.createElement('div'); e.id = 'combo'; const bb = $('bossBar'); bb.parentElement!.insertBefore(e, bb.nextSibling); return e; })());
    const cCls = showC ? 'on' + (od ? ' od' : '') + (g.combo >= 25 ? ' hot' : '') : '';
    if (cEl.className !== cCls) cEl.className = cCls;
    if (showC) { const tx = (od ? '⚡ СВЕРХЗАРЯД ' + g.overT.toFixed(1) + 'с · ' : '') + '🔥 СЕРИЯ ×' + g.combo; if (cEl.textContent !== tx) cEl.textContent = tx; }
    // точки
    const bd = this.badges();
    document.querySelectorAll<HTMLButtonElement>('#nav button').forEach(b => {
      const t = b.dataset.tab as Tab;
      b.querySelector('.dot')!.classList.toggle('on', bd[t]);
      if (t === 'tech') b.classList.toggle('lock', S.maxWave < 5 && S.crystals <= 0);
    });
    if (this.tab && (this.dirtyFlag || this.drawT <= 0)) { this.drawT = 0.6; this.dirtyFlag = false; this.renderDrawerSafe(); }
  }
  private renderDrawerSafe() {
    // не перерисовывать во время скролла пальцем — сохраняем позицию
    const body = $('drBody'); const top = body.scrollTop;
    this.renderDrawer(); body.scrollTop = top;
  }

  // ================= старт: оффлайн и вход =================
  /** V12: «С возвращением, Командир!» — оффлайн-доход (до 8 ч), ×2 за рекламу. */
  offlineModal(awaySec: number, force = false): boolean {
    const g = this.g;
    const gps = (2 * Math.pow(1.14, S.maxWaveRun - 1)) * g.st.goldMul * 0.55 * goldTrim(S.maxWaveRun);
    const secs = Math.min(awaySec, 8 * 3600);
    const gold = Math.max(gps * secs * 0.5, force ? 100 : 0);
    if (gold <= 1) return false;
    const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
    this.modal({ icon: '⏳', title: 'С ВОЗВРАЩЕНИЕМ, КОМАНДИР!', cls: 'offl', body: 'Бастион сражался без тебя <b>' + (h ? h + ' ч ' : '') + m + ' мин</b><br><small>Волна ' + S.wave + ' · копили добычу до 8 часов</small>', rew: ['🪙 ' + fmt(gold)],
      btns: [
        { label: '▶ AD · Забрать ×2<small>🪙 ' + fmt(gold * 2) + '</small>', cls: 'mb-ad', id: 'mAdOffline', act: async () => { const ok = await g.watchAd('offline_income_x2'); S.gold += gold * (ok ? 2 : 1); this.pulse('gold'); save(); } },
        { label: 'Забрать', cls: 'mb-ok', id: 'mOffTake', act: () => { S.gold += gold; this.pulse('gold'); save(); } },
      ] });
    return true;
  }
  /** V12: «Золотой груз» — оффер золотой турели на +2 тира. */
  goldenOffer() {
    const g = this.g; if (!g.goldenDrop) return;
    const tier = g.goldenDropTier(); const d = unitDef(tier);
    this.modal({ icon: '🎁', title: 'ЗОЛОТОЙ ГРУЗ', cls: 'gdm',
      body: 'Подарок с неба: <b>★ золотая турель</b> на <b>+2 уровня</b> выше призыва!<br>' + d.icon + ' <b>' + d.name + '</b> (T' + tier + ') · урон ×1.6' + (g.emptySlots().length ? '' : '<br><small>Клеток нет — турель подождёт в резерве</small>'),
      btns: [
        { label: '▶ AD · Забрать турель<small>★ золотая · T' + tier + '</small>', cls: 'mb-ad', id: 'mAdGolden', act: async () => { await g.claimGoldenDrop(); } },
        { label: 'Не сейчас', cls: 'mb-no', id: 'mGoldenNo', act: () => {} },
      ] });
  }

  welcome(awaySec: number, isNew: boolean) {
    refreshDaily();
    if (!isNew && awaySec >= 120) this.offlineModal(awaySec);
    const li = loginInfo();
    if (!isNew && li.claimable && li.next > 1) {
      this.modal({ icon: '📅', title: 'ДЕНЬ ' + li.next + ' из 7!', body: 'Серия входа продолжается', rew: [LOGIN_REWARDS[li.next - 1].text],
        btns: [{ label: 'Забрать', cls: 'mb-ok', act: () => { this.giveLogin(li.next, 1); save(); } }, { label: 'К календарю', cls: 'mb-no', act: () => { this.sub.goals = 'quests'; this.open('goals'); } }] });
    }
    $('mute').textContent = '⚙️'; $('mute').setAttribute('aria-label', 'Настройки');
    setMuted(S.muted);
  }
}
