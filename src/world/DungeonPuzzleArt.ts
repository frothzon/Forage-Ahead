import Phaser from 'phaser';
import type { DungeonPuzzleKind } from './DungeonLayoutBuilder';

/**
 * Zelda-style cryptic riddles carved into ancient stone tablets.
 * Only placed in rooms where a subtle clue enriches the puzzle without spoiling it.
 */
export const DUNGEON_PUZZLE_RIDDLES: Partial<Record<DungeonPuzzleKind, string>> = {
  push_block_single:
    'A lone monolith yearns for the sunken seal. Should it wedge astray, pull the corner lever.',
  push_block_twin:
    'Twin stones seek their sunken resting places. If the path binds, the corner lever restores them.',
  ice_slide_block:
    'Once nudged across the slick stone, the block will not halt until it meets a wall or seal.',
  ordered_sigils:
    'Tread the carved flagstones in the order of their dots — one, then two, then three, then four.',
  timed_plates:
    'The stone plates hold their breath only briefly. Step swiftly from one to the next.',
  mirror_plates:
    'Two mirrored seals wait across the chamber; wake them both to break the ward.',
  memory_runes:
    'Watch the ancient runes shimmer in turn, then echo their cadence underfoot.',
  safe_path:
    'Only the worn flagstones bear weight safely; step upon the dark cracks and the ward resets.',
  brazier_chain:
    'Cold iron braziers hunger for a spark. Rouse them all before the first ember dies.',
  shadow_lanterns:
    'Strike the dim lanterns in the dark to banish the shadow ward.',
  frost_vents:
    'Chilled floor grates hiss with frost — seal or strike them to quiet the chamber.',
  lightning_pylons:
    'Copper pylons crackle when struck; link their charge to shatter the seal.',
  sentinel_statue:
    'The stone guardian sleeps until provoked. Best it to claim what it guards.',
  bridge_lever:
    'An iron lever rests beside the chasm; throw it to span the void.',
  lockpick_vault:
    'An iron-bound vault waits in silence. A steady hand and a pick will coax its tumblers.',
  bomb_rubble:
    'Cracked boulders rest beside volatile kegs. Strike the kegs to shatter the stone.',
  powder_keg_chain:
    'Three powder kegs line the chamber. Strike one to ignite the chain.',
};

function drawPixels(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  palette: Record<string, string>,
): void {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function registerPixelTex(
  scene: Phaser.Scene,
  key: string,
  rows: string[],
  palette: Record<string, string>,
): void {
  if (scene.textures.exists(key)) return;
  const h = rows.length;
  const w = rows[0]?.length ?? 16;
  const canvasTex = scene.textures.createCanvas(key, w, h);
  if (!canvasTex) return;
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, w, h);
  drawPixels(ctx, rows, palette);
  canvasTex.refresh();
}

/**
 * Generates and caches crisp 16x16 Zelda-style pixel-art textures for dungeon puzzles
 * so no colored vector circles or floating instruction labels are needed.
 */
export function ensureDungeonPuzzleTextures(scene: Phaser.Scene): void {
  // 1. Sunken square stone socket (for push blocks)
  registerPixelTex(
    scene,
    'puzzle_socket',
    [
      '................',
      '.bbbbbbbbbbbbbb.',
      '.bddddddddddddl.',
      '.bdssssssssssdl.',
      '.bds........sdl.',
      '.bds..gggg..sdl.',
      '.bds.g....g.sdl.',
      '.bds.g.gg.g.sdl.',
      '.bds.g.gg.g.sdl.',
      '.bds.g....g.sdl.',
      '.bds..gggg..sdl.',
      '.bds........sdl.',
      '.bdssssssssssdl.',
      '.blllllllllllll.',
      '.bbbbbbbbbbbbbb.',
      '................',
    ],
    {
      b: '#18141c',
      d: '#2c2633',
      s: '#1f1b24',
      l: '#4f4659',
      g: '#8f7848',
    },
  );

  // 2. Carved stone push block (ornate beveled monolith)
  registerPixelTex(
    scene,
    'puzzle_block',
    [
      '................',
      '.oooooooooooooo.',
      '.ohhhhhhhhhhhho.',
      '.ohmmmmmmmmmmso.',
      '.ohmddddddddmso.',
      '.ohmdhhhhhhdmso.',
      '.ohmdhmmmmhdmso.',
      '.ohmdhmggmhdmso.',
      '.ohmdhmggmhdmso.',
      '.ohmdhmmmmhdmso.',
      '.ohmdssssssdmso.',
      '.ohmddddddddmso.',
      '.ohssssssssssso.',
      '.osssssssssssso.',
      '.oooooooooooooo.',
      '................',
    ],
    {
      o: '#16141d',
      h: '#8b8ca3',
      m: '#62647a',
      s: '#434559',
      d: '#2c2e3d',
      g: '#b8a97a',
    },
  );

  // 3. Raised stone pressure plate (unpressed)
  registerPixelTex(
    scene,
    'puzzle_plate_up',
    [
      '................',
      '................',
      '..oooooooooooo..',
      '..ohhhhhhhhhho..',
      '..ohmmmmmmmmso..',
      '..ohmddddddmso..',
      '..ohmdggggdmso..',
      '..ohmdgmmgdmso..',
      '..ohmdgmmgdmso..',
      '..ohmdggggdmso..',
      '..ohmddddddmso..',
      '..ohssssssssso..',
      '..osssssssssso..',
      '..oooooooooooo..',
      '...dddddddddd...',
      '................',
    ],
    {
      o: '#18141c',
      h: '#9a9080',
      m: '#6e6659',
      s: '#4a443b',
      d: '#292420',
      g: '#8c764c',
    },
  );

  // 4. Depressed stone pressure plate (activated)
  registerPixelTex(
    scene,
    'puzzle_plate_down',
    [
      '................',
      '................',
      '................',
      '..oooooooooooo..',
      '..oddddddddddo..',
      '..odmmmmmmmmmo..',
      '..odmggggggmmo..',
      '..odmgllllgmmo..',
      '..odmgllllgmmo..',
      '..odmggggggmmo..',
      '..odmmmmmmmmmo..',
      '..odssssssssso..',
      '..oooooooooooo..',
      '................',
      '................',
      '................',
    ],
    {
      o: '#18141c',
      d: '#2c2721',
      m: '#524b42',
      s: '#3b3630',
      g: '#d4a94c',
      l: '#ffe48a',
    },
  );

  // 5. Corner reset lever (off)
  registerPixelTex(
    scene,
    'puzzle_lever_off',
    [
      '................',
      '....rr..........',
      '...rrrr.........',
      '....rr..........',
      '.....ss.........',
      '......ss........',
      '.......ss.......',
      '.......ss.......',
      '....oooooooo....',
      '...ohhhhhhhho...',
      '...ohmmmmmmso...',
      '...ohmmmmmmso...',
      '...osssssssso...',
      '...oooooooooo...',
      '....dddddddd....',
      '................',
    ],
    {
      o: '#18141c',
      h: '#8b8378',
      m: '#5e584f',
      s: '#3d3933',
      d: '#141016',
      r: '#c95b4a',
    },
  );

  // 6. Ancient Stone Riddle Tablet
  registerPixelTex(
    scene,
    'puzzle_tablet',
    [
      '................',
      '....oooooooo....',
      '...ohhhhhhhho...',
      '..ohmmmmmmmmso..',
      '..ohmdggggdmso..',
      '..ohmmmmmmmmso..',
      '..ohmddggddmso..',
      '..ohmmmmmmmmso..',
      '..ohmdggggdmso..',
      '..ohmmmmmmmmso..',
      '..ohmddddddmso..',
      '..ohssssssssso..',
      '..osssssssssso..',
      '.oooooooooooooo.',
      '.osssssssssssso.',
      '..dddddddddddd..',
    ],
    {
      o: '#16131a',
      h: '#9d988c',
      m: '#6e6a61',
      s: '#47443e',
      d: '#2b2824',
      g: '#b5aa8e',
    },
  );

  // 7. Iron seal cage overlay for sealed treasure chests
  registerPixelTex(
    scene,
    'puzzle_seal_cage',
    [
      'oooooooooooooooo',
      'ohhhhhhhhhhhhhho',
      'oo..oo....oo..oo',
      'oo..oo....oo..oo',
      'oo..oo....oo..oo',
      'oo..oo....oo..oo',
      'oooooooooooooooo',
      'ohhhhhggggghhhho',
      'oo..oogllgoo..oo',
      'oo..oo.gg.oo..oo',
      'oo..oo....oo..oo',
      'oo..oo....oo..oo',
      'oo..oo....oo..oo',
      'oooooooooooooooo',
      'osssssssssssssso',
      '................',
    ],
    {
      o: '#141219',
      h: '#6c6f82',
      s: '#383a47',
      g: '#b89444',
      l: '#ffe48a',
    },
  );

  // 8. Wooden archery bullseye target
  registerPixelTex(
    scene,
    'puzzle_target',
    [
      '................',
      '.....oooooo.....',
      '...oorrrrrroo...',
      '..orrwwwwwwrro..',
      '..orwwrrrrwwro..',
      '.orwwrwwwwrwwro.',
      '.orwrwyyyywrwro.',
      '.orwrwyyyywrwro.',
      '.orwwrwwwwrwwro.',
      '..orwwrrrrwwro..',
      '..orrwwwwwwrro..',
      '...oorrrrrroo...',
      '.....oo..oo.....',
      '....obb..bbo....',
      '...obbo..obbo...',
      '................',
    ],
    {
      o: '#1b120e',
      r: '#c93b3b',
      w: '#f2eadc',
      y: '#f2c94c',
      b: '#6e472b',
    },
  );
}
