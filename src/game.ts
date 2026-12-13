[... earlier output omitted: 1666 lines, 106374 characters dropped from the start ...]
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
