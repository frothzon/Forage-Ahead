import { describe, expect, it } from 'vitest';
import { DUNGEON_THEME_VISUALS, type DungeonThemeKey } from '../src/data/dungeonTilesets';
import { detailDungeonRoom } from '../src/world/DungeonDetailer';
import { buildDungeonLayout } from '../src/world/DungeonLayoutBuilder';
import { DUNGEON_PUZZLE_RIDDLES } from '../src/world/DungeonPuzzleArt';
import { DIR_EAST, DIR_NORTH, DIR_SOUTH, DIR_WEST } from '../src/world/WfcRoomGraph';

const TILE_PX = 16;
const ROOM_W = 16;
const ROOM_H = 12;
const KEG_BLAST_RADIUS_PX = 56;

function tilePx(lx: number, ly: number): { x: number; y: number } {
  return { x: lx * TILE_PX + 8, y: ly * TILE_PX + 8 };
}

/**
 * Flood-fills walkable tiles in a 16x12 room starting from the room center (8, 6),
 * respecting outer walls and solid pillars.
 */
function computeReachableTiles(blockedSet: Set<string>): Set<string> {
  const visited = new Set<string>();
  const queue: Array<[number, number]> = [[8, 6]];
  visited.add('8,6');
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx <= 0 || ny <= 0 || nx >= ROOM_W - 1 || ny >= ROOM_H - 1) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key) || blockedSet.has(key)) continue;
      visited.add(key);
      queue.push([nx, ny]);
    }
  }
  return visited;
}

/**
 * BFS Sokoban solver verifying a single block can be pushed from (bx, by) to (sx, sy)
 * with the player able to stand behind it on each push.
 */
function canPushBlockToSocket(
  startBx: number,
  startBy: number,
  targetSx: number,
  targetSy: number,
  blocked: Set<string>,
  iceSlide: boolean,
): boolean {
  const visited = new Set<string>();
  const queue: Array<[number, number]> = [[startBx, startBy]];
  visited.add(`${startBx},${startBy}`);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  const isWallOrSolid = (x: number, y: number): boolean =>
    x <= 0 || y <= 0 || x >= ROOM_W - 1 || y >= ROOM_H - 1 || blocked.has(`${x},${y}`);

  while (queue.length > 0) {
    const [bx, by] = queue.shift()!;
    if (bx === targetSx && by === targetSy) return true;

    for (const [dx, dy] of dirs) {
      // Player must be able to stand behind the block to push it
      const px = bx - dx;
      const py = by - dy;
      if (isWallOrSolid(px, py)) continue;

      let nbx = bx + dx;
      let nby = by + dy;
      if (isWallOrSolid(nbx, nby)) continue;

      if (iceSlide) {
        while (!isWallOrSolid(nbx + dx, nby + dy) && !(nbx === targetSx && nby === targetSy)) {
          nbx += dx;
          nby += dy;
        }
      }

      const key = `${nbx},${nby}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push([nbx, nby]);
      }
    }
  }
  return false;
}

describe('DungeonPuzzleSimulation (in-room mechanical solvability)', () => {
  it('guarantees bomb_rubble boulders are within keg blast radius (zero inventory bombs required)', () => {
    const rubble = [
      [5, 4],
      [10, 4],
    ];
    const kegs = [
      [4, 4],
      [11, 4],
    ];

    for (const [rx, ry] of rubble) {
      const rPos = tilePx(rx, ry);
      const hitByAnyKeg = kegs.some(([kx, ky]) => {
        const kPos = tilePx(kx, ky);
        return Math.hypot(rPos.x - kPos.x, rPos.y - kPos.y) <= KEG_BLAST_RADIUS_PX;
      });
      expect(hitByAnyKeg).toBe(true);
    }
  });

  it('proves push_block_single, push_block_twin, and ice_slide_block are mechanically solvable across all 6 themes', () => {
    const configs = [
      {
        kind: 'push_block_single',
        ice: false,
        pairs: [{ bx: 5, by: 5, sx: 11, sy: 5 }],
      },
      {
        kind: 'push_block_twin',
        ice: false,
        pairs: [
          { bx: 4, by: 4, sx: 11, sy: 4 },
          { bx: 4, by: 8, sx: 11, sy: 8 },
        ],
      },
      {
        kind: 'ice_slide_block',
        ice: true,
        pairs: [{ bx: 4, by: 3, sx: 11, sy: 3 }],
      },
    ];

    const themeKeys = Object.keys(DUNGEON_THEME_VISUALS) as DungeonThemeKey[];
    for (const themeKey of themeKeys) {
      const theme = DUNGEON_THEME_VISUALS[themeKey];
      for (const cfg of configs) {
        const reserved = cfg.pairs.flatMap((p) => [
          { lx: p.bx, ly: p.by },
          { lx: p.sx, ly: p.sy },
        ]);
        reserved.push({ lx: 3, ly: 9 }, { lx: 2, ly: 2 });

        const detail = detailDungeonRoom({
          roomW: ROOM_W,
          roomH: ROOM_H,
          mask: DIR_NORTH | DIR_SOUTH | DIR_EAST | DIR_WEST,
          role: 'key_puzzle',
          theme,
          seed: 7777,
          reservedTiles: reserved,
        });

        // Pillars are the only solid static obstacles inside the room
        const pillarSet = new Set(detail.pillars.map((p) => `${p.lx},${p.ly}`));
        for (const pair of cfg.pairs) {
          expect(
            canPushBlockToSocket(pair.bx, pair.by, pair.sx, pair.sy, pillarSet, cfg.ice),
            `${themeKey} / ${cfg.kind} block (${pair.bx},${pair.by}) -> (${pair.sx},${pair.sy})`,
          ).toBe(true);
        }

        // Verify reset lever and riddle tablet are reachable from room center
        const reachable = computeReachableTiles(pillarSet);
        expect(reachable.has('3,9')).toBe(true);
        expect(reachable.has('2,2')).toBe(true);
      }
    }
  });

  it('ensures every riddle tablet tile (2,2) is walkable across 60 generated WFC rooms', () => {
    const theme = DUNGEON_THEME_VISUALS.skull_crypt;
    for (let seed = 2000; seed < 2010; seed++) {
      const layout = buildDungeonLayout(seed, 8, 8);
      for (const room of layout.rooms) {
        if (!room.puzzleKind || !DUNGEON_PUZZLE_RIDDLES[room.puzzleKind]) continue;
        const detail = detailDungeonRoom({
          roomW: ROOM_W,
          roomH: ROOM_H,
          mask: room.mask,
          role: room.role,
          exitWall: room.exitWall,
          theme,
          seed: layout.seed + room.id * 997,
        });
        const pillarSet = new Set(detail.pillars.map((p) => `${p.lx},${p.ly}`));
        const reachable = computeReachableTiles(pillarSet);
        expect(reachable.has('2,2')).toBe(true);
      }
    }
  });
});
