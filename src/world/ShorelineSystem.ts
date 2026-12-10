import Phaser from 'phaser';
import { isLand, type TerrainType } from './AutoTiler';
import type { WindState } from './weatherRules';

const TILE_PX = 16;
const CHUNK_TILES = 28;
const CHUNK_PX = CHUNK_TILES * TILE_PX;
const PAD_PX = 12; // Margin around each chunk so shoreline glow/waves never clip at chunk borders
const TEX_PX = CHUNK_PX + PAD_PX * 2;
const MAX_DIST = 11;

interface ShoreChunk {
  cx: number;
  cy: number;
  shallowKey: string;
  innerFoamKey: string;
  outerFoamKey: string;
  shallowImg: Phaser.GameObjects.Image;
  innerFoamImg: Phaser.GameObjects.Image;
  outerFoamImg: Phaser.GameObjects.Image;
  phase: number;
}

function shallowColorForBiome(biome: TerrainType): {
  shallowRgb: [number, number, number];
  foamRgb: [number, number, number];
} {
  switch (biome) {
    case 'winter':
      return { shallowRgb: [150, 232, 248], foamRgb: [232, 251, 255] };
    case 'graveyard':
      return { shallowRgb: [88, 178, 184], foamRgb: [194, 235, 232] };
    case 'infernal':
      return { shallowRgb: [218, 118, 72], foamRgb: [255, 210, 179] };
    case 'autumn':
      return { shallowRgb: [96, 214, 214], foamRgb: [244, 252, 255] };
    default:
      return { shallowRgb: [74, 214, 226], foamRgb: [245, 253, 255] };
  }
}

/**
 * Extracts and caches a 16x16 alpha mask (1 = opaque land pixel, 0 = transparent)
 * for any tile GID in a Phaser TilemapLayer by reading the actual tileset image pixels.
 */
class TilesetAlphaCache {
  private readonly masks = new Map<number, Uint8Array>();
  private readonly scratchCanvas: HTMLCanvasElement | null;
  private readonly scratchCtx: CanvasRenderingContext2D | null;

  constructor() {
    if (typeof document !== 'undefined') {
      this.scratchCanvas = document.createElement('canvas');
      this.scratchCanvas.width = TILE_PX;
      this.scratchCanvas.height = TILE_PX;
      this.scratchCtx = this.scratchCanvas.getContext('2d', { willReadFrequently: true });
    } else {
      this.scratchCanvas = null;
      this.scratchCtx = null;
    }
  }

  public getMask(tile: Phaser.Tilemaps.Tile): Uint8Array | null {
    const gid = tile.index;
    const cached = this.masks.get(gid);
    if (cached) return cached;
    if (!this.scratchCtx) return null;

    const ts = tile.tileset;
    if (!ts || !ts.image) return null;
    const srcImg = ts.image.getSourceImage() as CanvasImageSource | null;
    if (!srcImg) return null;

    const localIdx = gid - ts.firstgid;
    if (localIdx < 0) return null;
    const cols = Math.max(1, ts.columns);
    const col = localIdx % cols;
    const row = Math.floor(localIdx / cols);
    const sx = ts.tileMargin + col * (ts.tileWidth + ts.tileSpacing);
    const sy = ts.tileMargin + row * (ts.tileHeight + ts.tileSpacing);

    this.scratchCtx.clearRect(0, 0, TILE_PX, TILE_PX);
    try {
      this.scratchCtx.drawImage(srcImg, sx, sy, TILE_PX, TILE_PX, 0, 0, TILE_PX, TILE_PX);
      const data = this.scratchCtx.getImageData(0, 0, TILE_PX, TILE_PX).data;
      const mask = new Uint8Array(TILE_PX * TILE_PX);
      for (let i = 0; i < TILE_PX * TILE_PX; i++) {
        mask[i] = data[i * 4 + 3] > 28 ? 1 : 0;
      }
      this.masks.set(gid, mask);
      return mask;
    } catch {
      return null;
    }
  }
}

/**
 * Renders pixel-accurate contour-following shallow-water shelves and animated lapping
 * seafoam waves that hug the exact non-transparent pixel edge of every coastline tile
 * (zero square tile-boundary seams).
 */
export class ShorelineSystem {
  private readonly scene: Phaser.Scene;
  private readonly alphaCache = new TilesetAlphaCache();
  private readonly chunks: ShoreChunk[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  public rebuild(
    terrainGrid: TerrainType[][],
    terrainLayer: Phaser.Tilemaps.TilemapLayer,
    worldTiles: number,
  ): void {
    this.clear();

    // Find which 28x28 chunks contain any land tiles
    const chunkCoords = new Map<string, { cx: number; cy: number; biome: TerrainType }>();
    for (let ty = 0; ty < worldTiles; ty++) {
      const row = terrainGrid[ty];
      for (let tx = 0; tx < worldTiles; tx++) {
        const b = row[tx];
        if (!isLand(b)) continue;
        const cx = Math.floor(tx / CHUNK_TILES);
        const cy = Math.floor(ty / CHUNK_TILES);
        const key = `${cx},${cy}`;
        if (!chunkCoords.has(key)) {
          chunkCoords.set(key, { cx, cy, biome: b });
        }
      }
    }

    const landMask = new Uint8Array(TEX_PX * TEX_PX);
    const distField = new Uint8Array(TEX_PX * TEX_PX);
    const bfsQueue = new Int32Array(TEX_PX * TEX_PX);

    for (const { cx, cy, biome } of chunkCoords.values()) {
      landMask.fill(0);
      distField.fill(255);

      const tileX0 = cx * CHUNK_TILES;
      const tileY0 = cy * CHUNK_TILES;

      // 1. Rasterize exact non-transparent land pixels from terrainLayer into landMask (with 1-tile padding)
      let hasAnyLand = false;
      for (let ly = -1; ly <= CHUNK_TILES; ly++) {
        const ty = tileY0 + ly;
        if (ty < 0 || ty >= worldTiles) continue;
        for (let lx = -1; lx <= CHUNK_TILES; lx++) {
          const tx = tileX0 + lx;
          if (tx < 0 || tx >= worldTiles) continue;
          if (!isLand(terrainGrid[ty][tx])) continue;

          const tile = terrainLayer.getTileAt(tx, ty);
          const tileMask = tile ? this.alphaCache.getMask(tile) : null;
          const basePxX = lx * TILE_PX + PAD_PX;
          const basePxY = ly * TILE_PX + PAD_PX;

          for (let py = 0; py < TILE_PX; py++) {
            const dy = basePxY + py;
            if (dy < 0 || dy >= TEX_PX) continue;
            const rowOff = dy * TEX_PX;
            for (let px = 0; px < TILE_PX; px++) {
              const dx = basePxX + px;
              if (dx < 0 || dx >= TEX_PX) continue;
              const opaque = tileMask ? tileMask[py * TILE_PX + px] === 1 : true;
              if (opaque) {
                landMask[rowOff + dx] = 1;
                hasAnyLand = true;
              }
            }
          }
        }
      }

      if (!hasAnyLand) continue;

      // 2. Multi-source BFS from every land pixel outward up to MAX_DIST pixels (exact pixel contour!)
      let qHead = 0;
      let qTail = 0;
      for (let i = 0; i < TEX_PX * TEX_PX; i++) {
        if (landMask[i] === 1) {
          distField[i] = 0;
          bfsQueue[qTail++] = i;
        }
      }

      while (qHead < qTail) {
        const idx = bfsQueue[qHead++];
        const d = distField[idx];
        if (d >= MAX_DIST) continue;
        const x = idx % TEX_PX;
        const y = (idx - x) / TEX_PX;
        const nd = d + 1;

        if (x > 0 && distField[idx - 1] > nd) {
          distField[idx - 1] = nd;
          bfsQueue[qTail++] = idx - 1;
        }
        if (x + 1 < TEX_PX && distField[idx + 1] > nd) {
          distField[idx + 1] = nd;
          bfsQueue[qTail++] = idx + 1;
        }
        if (y > 0 && distField[idx - TEX_PX] > nd) {
          distField[idx - TEX_PX] = nd;
          bfsQueue[qTail++] = idx - TEX_PX;
        }
        if (y + 1 < TEX_PX && distField[idx + TEX_PX] > nd) {
          distField[idx + TEX_PX] = nd;
          bfsQueue[qTail++] = idx + TEX_PX;
        }
      }

      // 3. Bake 3 contour-hugging CanvasTextures for this chunk:
      //    - shallow: soft turquoise glow radiating 1..10px from exact land pixels
      //    - innerFoam: crisp white lapping seafoam hugging 1..3px right up to the non-transparent beach pixels
      //    - outerFoam: secondary lacy surf crest at 4..7px from the beach
      const { shallowRgb, foamRgb } = shallowColorForBiome(biome);
      const shallowKey = `_shore_sh_${cx}_${cy}`;
      const innerFoamKey = `_shore_fi_${cx}_${cy}`;
      const outerFoamKey = `_shore_fo_${cx}_${cy}`;

      if (this.scene.textures.exists(shallowKey)) this.scene.textures.remove(shallowKey);
      if (this.scene.textures.exists(innerFoamKey)) this.scene.textures.remove(innerFoamKey);
      if (this.scene.textures.exists(outerFoamKey)) this.scene.textures.remove(outerFoamKey);

      const shallowTex = this.scene.textures.createCanvas(shallowKey, TEX_PX, TEX_PX);
      const innerTex = this.scene.textures.createCanvas(innerFoamKey, TEX_PX, TEX_PX);
      const outerTex = this.scene.textures.createCanvas(outerFoamKey, TEX_PX, TEX_PX);
      if (!shallowTex || !innerTex || !outerTex) continue;

      const sCtx = shallowTex.getContext();
      const iCtx = innerTex.getContext();
      const oCtx = outerTex.getContext();
      const sImgData = sCtx.createImageData(TEX_PX, TEX_PX);
      const iImgData = iCtx.createImageData(TEX_PX, TEX_PX);
      const oImgData = oCtx.createImageData(TEX_PX, TEX_PX);
      const sData = sImgData.data;
      const iData = iImgData.data;
      const oData = oImgData.data;

      for (let y = 0; y < TEX_PX; y++) {
        const rowOff = y * TEX_PX;
        for (let x = 0; x < TEX_PX; x++) {
          const idx = rowOff + x;
          const d = distField[idx];
          if (d === 0 || d > MAX_DIST) continue;

          const p4 = idx * 4;

          // Subtle organic scallop variation along the contour so waves feel natural
          const waveRipple = Math.sin(x * 0.28 + y * 0.22) * 0.5 + Math.cos(x * 0.17 - y * 0.31) * 0.5;

          // Shallow turquoise shelf (1..10px)
          if (d <= 10) {
            const t = 1 - (d - 1) / 10;
            const alpha = Math.round(t * t * 112);
            sData[p4] = shallowRgb[0];
            sData[p4 + 1] = shallowRgb[1];
            sData[p4 + 2] = shallowRgb[2];
            sData[p4 + 3] = alpha;
          }

          // Inner beach wash foam (1..3px right up against non-transparent land pixels!)
          if (d <= 3) {
            const a = d === 1 ? 235 : d === 2 ? (waveRipple > -0.35 ? 195 : 120) : waveRipple > 0.15 ? 115 : 0;
            if (a > 0) {
              iData[p4] = foamRgb[0];
              iData[p4 + 1] = foamRgb[1];
              iData[p4 + 2] = foamRgb[2];
              iData[p4 + 3] = a;
            }
          }

          // Outer surf crest (4..7px, lacy broken seafoam ring)
          if (d >= 4 && d <= 7) {
            const band = d === 5 ? 1.0 : d === 4 || d === 6 ? 0.65 : 0.35;
            const lacy = waveRipple > -0.15 ? 1 : 0;
            const a = Math.round(band * lacy * 175);
            if (a > 0) {
              oData[p4] = foamRgb[0];
              oData[p4 + 1] = foamRgb[1];
              oData[p4 + 2] = foamRgb[2];
              oData[p4 + 3] = a;
            }
          }
        }
      }

      sCtx.putImageData(sImgData, 0, 0);
      iCtx.putImageData(iImgData, 0, 0);
      oCtx.putImageData(oImgData, 0, 0);
      shallowTex.refresh();
      innerTex.refresh();
      outerTex.refresh();

      const worldX = cx * CHUNK_PX - PAD_PX;
      const worldY = cy * CHUNK_PX - PAD_PX;

      const shallowImg = this.scene.add.image(worldX, worldY, shallowKey).setOrigin(0, 0).setDepth(0.62);
      const outerFoamImg = this.scene.add.image(worldX, worldY, outerFoamKey).setOrigin(0, 0).setDepth(0.84);
      const innerFoamImg = this.scene.add.image(worldX, worldY, innerFoamKey).setOrigin(0, 0).setDepth(0.88);

      this.chunks.push({
        cx,
        cy,
        shallowKey,
        innerFoamKey,
        outerFoamKey,
        shallowImg,
        innerFoamImg,
        outerFoamImg,
        phase: cx * 1.1 + cy * 0.7,
      });
    }
  }

  public update(wind: WindState, nightFactor: number): void {
    const camView = this.scene.cameras?.main?.worldView;
    if (!camView) return;

    const tSec = this.scene.time.now * 0.001;
    const waveSpeed = 1.75 + Math.min(1.2, wind.strength * 0.4);
    const nightDim = 1 - Math.max(0, Math.min(1, nightFactor)) * 0.42;

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      const x0 = ch.cx * CHUNK_PX - PAD_PX;
      const y0 = ch.cy * CHUNK_PX - PAD_PX;
      const vis =
        x0 + TEX_PX >= camView.x - 32 &&
        x0 <= camView.right + 32 &&
        y0 + TEX_PX >= camView.y - 32 &&
        y0 <= camView.bottom + 32;

      if (ch.shallowImg.visible !== vis) {
        ch.shallowImg.setVisible(vis);
        ch.innerFoamImg.setVisible(vis);
        ch.outerFoamImg.setVisible(vis);
      }
      if (!vis) continue;

      ch.shallowImg.setAlpha(nightDim);

      // Overlapping two-stage surf cycle: outer wave swells in, then inner beach foam crests
      const innerWave = (Math.sin(tSec * waveSpeed + ch.phase) + 1) * 0.5;
      const outerWave = (Math.sin(tSec * waveSpeed + ch.phase + 1.8) + 1) * 0.5;

      ch.innerFoamImg.setAlpha((0.32 + innerWave * 0.62) * nightDim);
      ch.outerFoamImg.setAlpha((0.14 + outerWave * 0.56) * nightDim);
    }
  }

  public clear(): void {
    for (const ch of this.chunks) {
      ch.shallowImg.destroy();
      ch.innerFoamImg.destroy();
      ch.outerFoamImg.destroy();
      if (this.scene.textures.exists(ch.shallowKey)) this.scene.textures.remove(ch.shallowKey);
      if (this.scene.textures.exists(ch.innerFoamKey)) this.scene.textures.remove(ch.innerFoamKey);
      if (this.scene.textures.exists(ch.outerFoamKey)) this.scene.textures.remove(ch.outerFoamKey);
    }
    this.chunks.length = 0;
  }

  public destroy(): void {
    this.clear();
  }
}
