import atlasUrl from '../assets/ui-atlas.webp';

export const UI_ATLAS_URL = atlasUrl;
export const UI_ATLAS_COLS = 8;
export const UI_ATLAS_ROWS = 4;

export const UI_ICON_MAP = {
  coin: [0, 0] as const,
  crystal: [1, 0] as const,
  stardust: [2, 0] as const,
  shield: [3, 0] as const,
  swords: [4, 0] as const,
  flask: [5, 0] as const,
  codex: [6, 0] as const,
  target: [7, 0] as const,
  castle: [0, 1] as const,
  crate: [1, 1] as const,
  lightning: [2, 1] as const,
  auto: [3, 1] as const,
  meteor: [4, 1] as const,
  frost: [5, 1] as const,
  goldbag: [6, 1] as const,
  adplay: [7, 1] as const,
  boss: [0, 2] as const,
  trophy: [1, 2] as const,
  crown: [2, 2] as const,
  flame: [3, 2] as const,
  anvil: [4, 2] as const,
  wall: [5, 2] as const,
  stopwatch: [6, 2] as const,
  perkcard: [7, 2] as const,
  ricochet: [0, 3] as const,
  cannon: [1, 3] as const,
  volcano: [2, 3] as const,
  storm: [3, 3] as const,
  hourglass: [4, 3] as const,
  worldmap: [5, 3] as const,
  portal: [6, 3] as const,
  sound: [7, 3] as const,
} as const;

export type UiIconName = keyof typeof UI_ICON_MAP;

export function atlasIconHtml(name: UiIconName, size = 24, cls = ''): string {
  const [col, row] = UI_ICON_MAP[name];
  const px = (col / (UI_ATLAS_COLS - 1)) * 100;
  const py = (row / (UI_ATLAS_ROWS - 1)) * 100;
  return `<span class="ui-ico ${cls}" style="width:${size}px;height:${size}px;background-image:url('${UI_ATLAS_URL}');background-size:${UI_ATLAS_COLS * 100}% ${UI_ATLAS_ROWS * 100}%;background-position:${px.toFixed(4)}% ${py.toFixed(4)}%"></span>`;
}
