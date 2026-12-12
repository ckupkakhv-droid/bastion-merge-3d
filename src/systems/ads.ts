// Адаптер рекламы с вознаграждением.
// Поддерживает Yandex Games, Poki, CrazyGames, AdMob (через Capacitor) и встроенный симулятор.
// Чтобы подключить реальную площадку — подключите её SDK-скрипт в index.html, адаптер найдёт его сам.

import { S } from '../state';

/**
 * V12: именованные плейсменты rewarded-рекламы. Каждый вызов game.watchAd(<плейсмент>) уходит в AdSDK.rewarded(<плейсмент>),
 * а провайдер (Yandex Games / CrazyGames / Poki / AdMob / симулятор) получает это имя 1:1 — подключить аналитику или
 * отдельные блоки (adv placement id) можно в одном месте: AdProvider.showRewarded(placement).
 *   Yandex:  ysdk.adv.showRewardedVideo({ callbacks })      CrazyGames: SDK.ad.requestAd('rewarded')
 *   Poki:    PokiSDK.rewardedBreak()                        AdMob:      prepareRewardVideoAd + showRewardVideoAd
 */
export type AdPlacement = 'revive_second_wind' | 'boss_loot_x2' | 'offline_income_x2' | 'perk_reroll' | 'perk_double_pick'
  | 'golden_drop_turret' | 'turbo_boost' | 'auto_merge' | 'lucky_wheel' | 'daily_x2' | 'turret_awaken'
  | 'raid_hunt' | 'pass_boost' | 'loyalty_gems';

export interface AdProvider {
  name: string;
  init(): Promise<void>;
  showRewarded(placement: AdPlacement): Promise<boolean>;
  gameplayStart?(): void;
  gameplayStop?(): void;
}

const PLACEMENT_TEXT: Record<AdPlacement, { title: string; icon: string }> = {
  revive_second_wind: { title: 'ВТОРОЙ ШАНС', icon: '🛡️' },
  boss_loot_x2: { title: 'x2 ДОБЫЧА', icon: '💰' },
  offline_income_x2: { title: 'ОФФЛАЙН ×2', icon: '🌙' },
  perk_reroll: { title: 'НОВЫЕ ПЕРКИ', icon: '🃏' },
  perk_double_pick: { title: '2 ПЕРКА', icon: '🃏' },
  golden_drop_turret: { title: 'ЗОЛОТАЯ ТУРЕЛЬ', icon: '🎁' },
  turbo_boost: { title: 'ТУРБО x3', icon: '⚡' },
  auto_merge: { title: 'АВТО-СЛИЯНИЕ', icon: '♻️' },
  lucky_wheel: { title: 'ЕЩЁ ВРАЩЕНИЕ', icon: '🎡' },
  daily_x2: { title: 'x2 НАГРАДА', icon: '💰' },
  turret_awaken: { title: '★ ПРОБУЖДЕНИЕ', icon: '★' },
  raid_hunt: { title: 'ОХОТА НА БОССА', icon: '🐉' },
  pass_boost: { title: 'ОЧКИ ПУТИ', icon: '🏆' },
  loyalty_gems: { title: '+3 КРИСТАЛЛА', icon: '💎' },
};

/** Встроенный симулятор: 3-секундный «ролик» с прогресс-баром. */
class SimulatorProvider implements AdProvider {
  name = 'simulator';
  async init() {}
  showRewarded(placement: AdPlacement): Promise<boolean> {
    return new Promise(resolve => {
      const p = PLACEMENT_TEXT[placement];
      const wrap = document.createElement('div');
      wrap.className = 'ad-sim';
      wrap.id = 'adSim';
      wrap.innerHTML = '<div class="ad-card">' +
        '<div class="ad-tag">РЕКЛАМА · демо</div>' +
        '<div class="ad-stage"><div class="ad-orb"></div><div class="ad-orb o2"></div><div class="ad-orb o3"></div>' +
        '<div class="ad-brand">Здесь будет<br>ролик рекламодателя</div></div>' +
        '<div class="ad-reward">' + p.icon + ' Награда: <b>' + p.title + '</b></div>' +
        '<div class="ad-bar"><i></i></div>' +
        '<div class="ad-count">3</div>' +
        '<button class="ad-skip" disabled>Подождите…</button>' +
        '</div>';
      document.body.appendChild(wrap);
      const bar = wrap.querySelector('.ad-bar i') as HTMLElement;
      const cnt = wrap.querySelector('.ad-count') as HTMLElement;
      const btn = wrap.querySelector('.ad-skip') as HTMLButtonElement;
      const dur = 3000; const t0 = performance.now();
      let done = false;
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / dur);
        bar.style.width = (k * 100).toFixed(1) + '%';
        cnt.textContent = String(Math.max(0, Math.ceil((1 - k) * 3)));
        if (k < 1) requestAnimationFrame(tick);
        else if (!done) {
          done = true;
          cnt.textContent = '✓';
          btn.disabled = false; btn.textContent = 'Забрать награду';
          wrap.classList.add('done');
          const finish = () => { wrap.remove(); resolve(true); };
          btn.onclick = finish;
          setTimeout(() => { if (wrap.isConnected) finish(); }, 900);
        }
      };
      requestAnimationFrame(tick);
    });
  }
}

class YandexProvider implements AdProvider {
  name = 'yandex'; private ysdk: any;
  async init() { this.ysdk = await (window as any).YaGames.init(); this.ysdk?.features?.LoadingAPI?.ready?.(); }
  showRewarded(): Promise<boolean> {
    return new Promise(res => {
      let rewarded = false;
      this.ysdk.adv.showRewardedVideo({ callbacks: {
        onRewarded: () => { rewarded = true; },
        onClose: () => res(rewarded),
        onError: () => res(false),
      } });
    });
  }
  gameplayStart() { this.ysdk?.features?.GameplayAPI?.start?.(); }
  gameplayStop() { this.ysdk?.features?.GameplayAPI?.stop?.(); }
}

class PokiProvider implements AdProvider {
  name = 'poki';
  async init() { await (window as any).PokiSDK.init(); }
  async showRewarded() { return !!(await (window as any).PokiSDK.rewardedBreak()); }
  gameplayStart() { (window as any).PokiSDK.gameplayStart(); }
  gameplayStop() { (window as any).PokiSDK.gameplayStop(); }
}

class CrazyProvider implements AdProvider {
  name = 'crazygames';
  async init() { await (window as any).CrazyGames.SDK.init?.(); }
  showRewarded(): Promise<boolean> {
    return new Promise(res => {
      (window as any).CrazyGames.SDK.ad.requestAd('rewarded', {
        adFinished: () => res(true), adError: () => res(false), adStarted: () => {},
      });
    });
  }
}

class AdMobProvider implements AdProvider {
  name = 'admob';
  private get m() { return (window as any).Capacitor?.Plugins?.AdMob; }
  async init() { await this.m.initialize?.({}); }
  async showRewarded() {
    try {
      await this.m.prepareRewardVideoAd({ adId: (window as any).ADMOB_REWARDED_ID || 'ca-app-pub-3940256099942544/5224354917' });
      const r = await this.m.showRewardVideoAd();
      return !!r;
    } catch { return false; }
  }
}

function detect(): AdProvider {
  const w = window as any;
  if (w.YaGames) return new YandexProvider();
  if (w.PokiSDK) return new PokiProvider();
  if (w.CrazyGames?.SDK) return new CrazyProvider();
  if (w.Capacitor?.Plugins?.AdMob) return new AdMobProvider();
  return new SimulatorProvider();
}

class AdSDKImpl {
  provider: AdProvider = new SimulatorProvider();
  busy = false;
  /** Статистика сессии; общая и по плейсментам лежит в сохранении (S.adStats). */
  session = { total: 0, by: {} as Record<string, number>, lastAt: 0, lastOfferAt: 0 };
  /** Анти-усталость: проактивные офферы (Золотой груз) не показываются чаще, чем раз в gapSec, и не стакаются с просмотром. */
  offerReady(gapSec = 45): boolean { const n = Date.now(); return !this.busy && n - this.session.lastAt > gapSec * 1000 && n - this.session.lastOfferAt > gapSec * 1000; }
  markOffer() { this.session.lastOfferAt = Date.now(); }
  watched(pl: AdPlacement): number { return S.adStats.by[pl] || 0; }
  onShowStart: () => void = () => {};
  onShowEnd: () => void = () => {};
  async init() {
    const p = detect();
    try { await p.init(); this.provider = p; } catch { this.provider = new SimulatorProvider(); }
  }
  async rewarded(placement: AdPlacement): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    this.onShowStart();
    let ok = false;
    try { ok = await this.provider.showRewarded(placement); } catch { ok = false; }
    this.busy = false;
    this.onShowEnd();
    if (ok) {
      const n = Date.now();
      this.session.total++; this.session.by[placement] = (this.session.by[placement] || 0) + 1; this.session.lastAt = n;
      S.adStats.total++; S.adStats.by[placement] = (S.adStats.by[placement] || 0) + 1; S.adStats.lastAt = n;
    }
    return ok;
  }
  gameplayStart() { this.provider.gameplayStart?.(); }
  gameplayStop() { this.provider.gameplayStop?.(); }
}

export const AdSDK = new AdSDKImpl();
