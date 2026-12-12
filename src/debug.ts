import type { Game } from './game';
import { S, save } from './state';
import { biomeIndexForWave } from './config';

/** Панель отладки: откройте игру с ?debug=1 */
export function initDebug(game: Game): ((dt: number) => void) | null {
  if (!new URLSearchParams(location.search).has('debug')) return null;
  const el = document.getElementById('debug')!;
  el.classList.add('on');
  el.innerHTML = '<div id="dbgInfo">…</div>' +
    '<button data-d="gold">+1M 🪙</button><button data-d="cry">+100 💎</button><button data-d="dust">+50 ✨</button>' +
    '<button data-d="skip">Пропустить волну</button><button data-d="w10">Волна +10</button><button data-d="tier">Юнит T+3</button><button data-d="hp">Полное HP</button><button data-d="draft">Выбор перка</button><button data-d="fever">Адреналин</button><button data-d="xp">+500 XP Командира</button><button data-d="pres">+1 Перерождение</button><button data-d="raid">Охота на Босса</button><button data-d="boss">Босс сейчас</button><button data-d="newen">💣 Новые враги</button><button data-d="v15">🦇 Новые V15</button><button data-d="weak">Крит-разлом</button><button data-d="rage">Ярость босса</button><button data-d="gold1">★ Золотой юнит</button><button data-d="hyb">🧬 Случайный гибрид</button><button data-d="tri">🔱 Тройной синтез</button><button data-d="wheel">🎡 Колесо</button><button data-d="arena">🎲 Событие арены</button><button data-d="mat">🪆 Матрёшка</button><button data-d="sw">💀 Тест 2-й шанс</button><button data-d="off">💤 Оффлайн ×2</button><button data-d="gdrop">🎁 Золотой груз</button><button data-d="rank">⚡ Ранг +1</button>';
  el.addEventListener('click', e => {
    const d = (e.target as HTMLElement).dataset.d; if (!d) return;
    if (d === 'gold') S.gold += 1e6;
    if (d === 'cry') S.crystals += 100;
    if (d === 'dust') S.dust += 50;
    if (d === 'skip') { for (const m of game.monsters) game.dropVis(m); game.monsters = []; game.queue = []; game.boss = null; }
    if (d === 'w10') { S.wave += 10; S.maxWave = Math.max(S.maxWave, S.wave); S.maxWaveRun = Math.max(S.maxWaveRun, S.wave); game.world.setBiome(biomeIndexForWave(S.wave)); }
    if (d === 'tier') game.spawnUnit(game.st.spawnTier + 3, -1, true);
    if (d === 'hp') S.bastionHp = game.st.maxHp;
    if (d === 'draft') { S.draftDue = Math.max(5, S.wave); game.hooks.perkDraft(); }
    if (d === 'fever') game.addFever(1);
    if (d === 'xp') game.xp(500);
    if (d === 'pres') { S.prestiges++; game.refreshStats(); game.world.setBastionStage(game.bastionStage(), game.st.golden); game.updateEvolution(); game.hooks.banner('🌟 ПЕРЕРОЖДЕНИЕ ' + S.prestiges, 'debug', 'biome'); }
    if (d === 'raid') game.startRaid(true);
    if (d === 'boss') game.debugBoss();
    if (d === 'weak') { const b = game.raid ? game.raid.boss : game.boss; if (b) b.weakT = 0; }
    if (d === 'rage') { const b = game.raid ? game.raid.boss : game.boss; if (b) game.enrage(b); }
    if (d === 'hyb') game.debugHybrid();
    if (d === 'tri') game.debugTriple();
    if (d === 'arena') game.startArenaEvent();
    if (d === 'mat') game.debugMatryoshka();
    if (d === 'sw') game.debugSecondWind();
    if (d === 'off') (window as any).__BASTION__?.ui.offlineModal(3 * 3600, true);
    if (d === 'gdrop') game.offerGoldenDrop(true);
    if (d === 'newen') game.debugNewEnemies();
    if (d === 'v15') game.debugV15();
    if (d === 'rank') { S.wave += 10; S.maxWave = Math.max(S.maxWave, S.wave); S.maxWaveRun = Math.max(S.maxWaveRun, S.wave); game.world.setBiome(biomeIndexForWave(S.wave)); }
    if (d === 'wheel') (window as any).__BASTION__?.ui.openWheel();
    if (d === 'gold1') game.spawnUnit(Math.max(5, game.st.spawnTier + 3), -1, true, true);
    game.refreshStats(); save(); game.hooks.dirty();
  });
  const info = document.getElementById('dbgInfo')!;
  let acc = 0, frames = 0;
  return (dt: number) => {
    acc += dt; frames++;
    if (acc >= 0.5) {
      const r = game.world.renderer.info.render;
      info.innerHTML = 'FPS ' + (frames / acc).toFixed(0) + '<br>calls ' + r.calls + '<br>tris ' + (r.triangles / 1000).toFixed(1) + 'k<br>mobs ' + game.monsters.length + '<br>fx ' + game.fx.particles.length;
      acc = 0; frames = 0;
    }
  };
}
