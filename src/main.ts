import './style.css';
import { HYBRIDS, TRIPLES } from './fusions';
import * as THREE from 'three';
import { World } from './scene/world';
import { FX } from './scene/fx';
import { Game } from './game';
import { UI } from './ui';
import { S, load, save, setState, freshState, SAVE_KEY } from './state';
import { unlockAudio } from './systems/audio';
import { AdSDK } from './systems/ads';
import { initDebug } from './debug';
import * as meta from './meta';
import { installIcons } from './ui/icons';
import * as BAL from './balance';
import { monsterHp, goldPerKill, UPGRADES, biomeIndexForWave, MONSTERS } from './config';
import { WALL_Z } from './scene/world';
import { initCrowd, crowdSync, crowdStats, setStunStars, setAuraFx } from './scene/crowdEnemies';
import { UNIT_TIME } from './scene/models';

async function boot() {
  const canvas = document.getElementById('c') as HTMLCanvasElement;
  const { state, awaySec, isNew } = load();
  setState(state);

  installIcons();
  const world = new World(canvas);
  initCrowd(world.scene, world.blobGeo, world.blobMat);
  const fx = new FX(world.scene, world.camera, document.getElementById('ftxt')!);
  const game = new Game(world, fx);
  const ui = new UI(game);
  ui.applySettings();
  await AdSDK.init();
  game.init();

  // ввод: касания и мышь по 3D-сцене
  canvas.addEventListener('pointerdown', e => { unlockAudio(); if (ui.modalOpen) return; if (ui.tab) ui.open(null); canvas.setPointerCapture(e.pointerId); game.onDown(e.clientX, e.clientY); });
  canvas.addEventListener('pointermove', e => game.onMove(e.clientX, e.clientY));
  canvas.addEventListener('pointerup', e => game.onUp(e.clientX, e.clientY));
  canvas.addEventListener('pointercancel', e => game.onUp(e.clientX, e.clientY));
  window.addEventListener('resize', () => world.resize());
  window.addEventListener('contextmenu', e => e.preventDefault());

  // автосохранение
  setInterval(save, 5000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { save(); return; }
    // V12: вернулся в игру спустя ≥2 минут → оффлайн-доход (×2 за рекламу)
    const away = (Date.now() - (S.lastActiveAt || Date.now())) / 1000;
    if (away >= 120 && !ui.modalOpen) { if (ui.offlineModal(away)) save(); }
    S.lastActiveAt = Date.now();
  });
  window.addEventListener('pagehide', save);

  const dbg = initDebug(game);

  // главный цикл
  const clock = new THREE.Clock();
  let t = 0;
  const shakeOff = new THREE.Vector3();
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 20);
    t += dt;
    // микро хит-стоп: игра замирает на доли секунды для веса удара
    game.tickSlowMo(dt);
    let gdt = dt * game.timeScale;   // V8: кинематографичное слоу-мо добиваний
    if (game.hitStop > 0) { game.hitStop -= dt; gdt = 0; }
    game.update(gdt);
    fx.update(game.paused ? 0 : gdt);
    world.update(dt, t);
    ui.update(dt);
    // камера с тряской
    const tr = fx.trauma * fx.trauma;
    shakeOff.set((Math.random() - 0.5) * tr * 1.2, (Math.random() - 0.5) * tr * 0.9, (Math.random() - 0.5) * tr * 0.6);
    world.camera.position.copy(world.camBase).lerp(world.camLook, world.punch * 0.05).add(shakeOff);
    world.camera.lookAt(world.camLook);
    UNIT_TIME.value = t; setStunStars(game.starList, t); setAuraFx(game.champList, game.aegisList, t, world.camera.quaternion); crowdSync(t);
    world.renderer.render(world.scene, world.camera);
    dbg?.(dt);
  }
  frame();

  document.getElementById('boot')!.classList.add('hide');
  ui.welcome(awaySec, isNew);
  AdSDK.gameplayStart();

  // хуки для автотестов и отладки
  (window as any).__BASTION__ = {
    game, world, fx, ui, meta, ads: AdSDK, get state() { return S; },
    reset() { localStorage.removeItem(SAVE_KEY); setState(freshState()); location.reload(); },
    info: () => ({ calls: world.renderer.info.render.calls, tris: world.renderer.info.render.triangles }),
    hybrids: HYBRIDS, triples: TRIPLES, crowd: crowdStats, bal: { ...BAL, monsterHp, goldPerKill, UPGRADES, biomeIndexForWave, MONSTERS, WALL_Z },
  };
}

boot().catch(err => {
  console.error(err);
  const b = document.getElementById('boot');
  if (b) b.innerHTML = '<div style="padding:24px;text-align:center;font-weight:800">Не удалось запустить игру.<br>Обновите страницу.<br><small>' + String(err) + '</small></div>';
});
