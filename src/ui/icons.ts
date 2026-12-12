// V4: иконки интерфейса из объёмного атласа (src/assets/ui-atlas.webp, карта — ./atlas.ts).
// Атлас подключается один раз через CSS-переменную --ui-atlas (в single-file сборке это data URI,
// поэтому в разметке каждой иконки только позиция кадра). Плюс автозамена эмодзи в DOM.
import { UI_ATLAS_URL, UI_ATLAS_COLS, UI_ATLAS_ROWS, UI_ICON_MAP, type UiIconName } from './atlas';

/** Логические имена → кадр атласа (+ CSS-модификатор). */
const ALIAS: Record<string, [UiIconName, string?]> = {
  coin: ['coin'], crystal: ['crystal'], shard: ['crystal', 'hue-blue'], dust: ['stardust'], star: ['portal'], cards: ['perkcard'],
  sound: ['sound'], mute: ['sound', 'muted'], swords: ['swords'], shield: ['shield'], castle: ['castle'], wall: ['wall'], crown: ['crown'],
  gift: ['crate'], crate: ['crate'], bolt: ['lightning'], recycle: ['auto'], auto: ['auto'], ad: ['adplay'], meteor: ['meteor'], snow: ['frost'],
  bag: ['goldbag'], gear: ['auto'], brain: ['portal'], fire: ['flame'], skull: ['boss'], rage: ['boss', 'rage'], boss: ['boss'], warn: ['boss'],
  trophy: ['trophy'], timer: ['stopwatch'], hourglass: ['hourglass'], flag: ['worldmap'], map: ['worldmap'], lock: ['wall', 'dim'], unlock: ['crown'],
  burst: ['flame'], medal: ['trophy'], up: ['lightning'], heart: ['volcano'], volcano: ['volcano'], book: ['codex'], codex: ['codex'], flask: ['flask'],
  target: ['target'], anvil: ['anvil'], cannon: ['cannon'], ricochet: ['ricochet'], calendar: ['hourglass'], clover: ['stardust'], link: ['storm'],
  orb: ['storm'], storm: ['storm'], portal: ['portal'],
};
const MAP: Record<string, string> = {
  '🪙': 'coin', '💎': 'crystal', '✨': 'dust', '🃏': 'cards', '🔊': 'sound', '🔇': 'mute', '⚔': 'swords', '🗡': 'swords', '🛡': 'shield', '🏰': 'castle', '🗼': 'castle', '🏛': 'castle', '🧱': 'wall',
  '👑': 'crown', '🎁': 'gift', '⚡': 'bolt', '🌩': 'storm', '⛈': 'storm', '♻': 'recycle', '📺': 'ad', '☄': 'meteor', '🚀': 'meteor', '☢': 'meteor', '🧊': 'snow', '❄': 'snow',
  '🤑': 'bag', '💰': 'bag', '🤖': 'auto', '⚙': 'auto', '🧠': 'brain', '🔥': 'fire', '♨': 'fire', '😤': 'fire', '💀': 'skull', '🐉': 'boss', '👹': 'skull', '😡': 'rage', '⚠': 'warn',
  '🏆': 'trophy', '⭐': 'star', '🌟': 'star', '★': 'star', '🔆': 'star', '🔷': 'shard', '⏱': 'timer', '⏳': 'hourglass', '⌛': 'hourglass', '🕰': 'hourglass', '🚩': 'flag', '🗺': 'map',
  '🔒': 'lock', '🔓': 'unlock', '💥': 'burst', '🎖': 'medal', '📯': 'medal', '⏫': 'up', '⏩': 'up', '❤': 'heart', '📖': 'book', '🧪': 'flask', '⚗': 'flask', '🎯': 'target',
  '🧰': 'anvil', '🔨': 'anvil', '⚒': 'anvil', '📅': 'calendar', '🍀': 'clover', '🔗': 'link', '🔮': 'orb', '🌀': 'storm', '💫': 'dust', '🕳': 'portal', '🎨': 'dust', '🎟': 'cards',
  '🌋': 'volcano', '🌌': 'portal',
};
const KEYS = Object.keys(MAP).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^$|()[\]{}\\]/g, '\\$&'));
const RE = new RegExp('(' + KEYS.join('|') + ')\\uFE0F?', 'gu');
const TEST = new RegExp('(' + KEYS.join('|') + ')', 'u');

/** Разметка объёмной иконки из атласа. size — px (по умолчанию 1.3em, чтобы масштабироваться с текстом). */
export function iconHtml(name: string, size?: number, cls = ''): string {
  const a = ALIAS[name] || ((name in UI_ICON_MAP) ? [name as UiIconName] : ['portal' as UiIconName]);
  const [col, row] = UI_ICON_MAP[a[0]];
  const px = (col / (UI_ATLAS_COLS - 1)) * 100, py = (row / (UI_ATLAS_ROWS - 1)) * 100;
  const sz = size ? 'width:' + size + 'px;height:' + size + 'px;' : '';
  return '<span class="ui-ico noic ' + (a[1] || '') + ' ' + cls + '" data-ic="' + name + '" style="' + sz + 'background-position:' + px.toFixed(3) + '% ' + py.toFixed(3) + '%"></span>';
}
/** Заменяет известные эмодзи в html-строке на объёмные иконки. */
export function iconize(html: string): string { return html.replace(RE, (_m, e) => iconHtml(MAP[e])); }

function processText(t: Text) {
  const s = t.nodeValue || ''; if (!TEST.test(s)) return;
  const p = t.parentElement; if (!p || p.closest('svg,script,style,.noic,textarea,input,canvas')) return;
  const span = document.createElement('span');
  span.innerHTML = iconize(s.replace(/&/g, '&amp;').replace(/</g, '&lt;'));
  t.replaceWith(...Array.from(span.childNodes));
}
function walk(n: Node) {
  if (n.nodeType === 3) { processText(n as Text); return; }
  if (n.nodeType !== 1 || (n as Element).classList?.contains('noic')) return;
  const tw = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); const list: Text[] = [];
  while (tw.nextNode()) list.push(tw.currentNode as Text);
  for (const t of list) processText(t);
}
/** Подключает атлас и включает автозамену эмодзи во всём интерфейсе. */
export function installIcons() {
  const root = document.documentElement;
  root.style.setProperty('--ui-atlas', 'url("' + UI_ATLAS_URL + '")');
  root.style.setProperty('--ui-atlas-size', UI_ATLAS_COLS * 100 + '% ' + UI_ATLAS_ROWS * 100 + '%');
  walk(document.body);
  new MutationObserver(recs => {
    for (const r of recs) {
      if (r.type === 'characterData') processText(r.target as Text);
      else r.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
