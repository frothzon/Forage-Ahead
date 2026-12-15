import Phaser from 'phaser';
import { isLand, type TerrainType } from './AutoTiler';
import type { WindState } from './weatherRules';

const TILE_PX = 16;
const CHUNK_TILES = 6;
const CHUNK_PX = CHUNK_TILES * TILE_PX;
const PAD_PX = 12; // Margin around each chunk so shoreline glow/waves never clip at chunk borders
const TEX_PX = CHUNK_PX + PAD_PX * 2;
const MAX_DIST = 11;
const ATLAS_COLS = 16;
const ATLAS_SLOTS_PER_PAGE = ATLAS_COLS * ATLAS_COLS; // 256 chunks per 1920x1920 atlas (<= 2048 mobile safe)
const ATLAS_PX = ATLAS_COLS * TEX_PX;

interface ShoreChunk {
  cx: number;
  cy: number;
  baseX: number;
  baseY: number;
  shallowImg: Phaser.GameObjects.Image;
  innerFoamImg: Phaser.GameObjects.Image;
  outerFoamImg: Phaser.GameObjects.Image;
  glintImg: Phaser.GameObjects.Image;
  phase: number;
  lastGlintTint: number;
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
  private readonly atlasKeys: string[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  public rebuild(
    terrainGrid: TerrainType[][],
    terrainLayer: Phaser.Tilemaps.TilemapLayer,
    worldTiles: number,
  ): void {
    this.clear();

    // Find which 6x6 chunks contain both land and at least one water tile in their padded footprint
    const chunkCoords = new Map<string, { cx: number; cy: number; biome: TerrainType }>();
    for (let ty = 0; ty < worldTiles; ty++) {
      const row = terrainGrid[ty];
      for (let tx = 0; tx < worldTiles; tx++) {
        const b = row[tx];
        if (!isLand(b)) continue;
        const cx = Math.floor(tx / CHUNK_TILES);
        const cy = Math.floor(ty / CHUNK_TILES);
        const key = `${cx},${cy}`;
        if (chunkCoords.has(key)) continue;

        // Skip interior land-only chunks whose [-1..CHUNK_TILES] padded footprint has no water
        let touchesWater = false;
        const x0 = cx * CHUNK_TILES - 1;
        const y0 = cy * CHUNK_TILES - 1;
        for (let py = y0; py <= y0 + CHUNK_TILES + 1 && !touchesWater; py++) {
          if (py < 0 || py >= worldTiles) {
            touchesWater = true;
            break;
          }
          const pRow = terrainGrid[py];
          for (let px = x0; px <= x0 + CHUNK_TILES + 1; px++) {
            if (px < 0 || px >= worldTiles || !isLand(pRow[px])) {
              touchesWater = true;
              break;
            }
          }
        }
        if (touchesWater) {
          chunkCoords.set(key, { cx, cy, biome: b });
        }
      }
    }

    if (chunkCoords.size === 0) return;

    const landMask = new Uint8Array(TEX_PX * TEX_PX);
    const distField = new Uint8Array(TEX_PX * TEX_PX);
    const bfsQueue = new Int32Array(TEX_PX * TEX_PX);

    // Scratch ImageData buffers reused across all coastal chunks (zero per-chunk allocation)
    const scratchCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const scratchCtx = scratchCanvas ? scratchCanvas.getContext('2d') : null;
    if (!scratchCtx) return;
    const sImgData = scratchCtx.createImageData(TEX_PX, TEX_PX);
    const iImgData = scratchCtx.createImageData(TEX_PX, TEX_PX);
    const oImgData = scratchCtx.createImageData(TEX_PX, TEX_PX);
    const gImgData = scratchCtx.createImageData(TEX_PX, TEX_PX);
    const sData = sImgData.data;
    const iData = iImgData.data;
    const oData = oImgData.data;
    const gData = gImgData.data;

    interface AtlasPage {
      shallowKey: string;
      innerFoamKey: string;
      outerFoamKey: string;
      glintKey: string;
      shallowTex: Phaser.Textures.CanvasTexture;
      innerTex: Phaser.Textures.CanvasTexture;
      outerTex: Phaser.Textures.CanvasTexture;
      glintTex: Phaser.Textures.CanvasTexture;
      sCtx: CanvasRenderingContext2D;
      iCtx: CanvasRenderingContext2D;
      oCtx: CanvasRenderingContext2D;
      gCtx: CanvasRenderingContext2D;
    }
    const pages: AtlasPage[] = [];
    const getOrCreatePage = (pageIdx: number): AtlasPage | null => {
      if (pages[pageIdx]) return pages[pageIdx];
      const shallowKey = `_shore_atlas_sh_${pageIdx}`;
      const innerFoamKey = `_shore_atlas_fi_${pageIdx}`;
      const outerFoamKey = `_shore_atlas_fo_${pageIdx}`;
      const glintKey = `_shore_atlas_gl_${pageIdx}`;
      if (this.scene.textures.exists(shallowKey)) this.scene.textures.remove(shallowKey);
      if (this.scene.textures.exists(innerFoamKey)) this.scene.textures.remove(innerFoamKey);
      if (this.scene.textures.exists(outerFoamKey)) this.scene.textures.remove(outerFoamKey);
      if (this.scene.textures.exists(glintKey)) this.scene.textures.remove(glintKey);
      const shallowTex = this.scene.textures.createCanvas(shallowKey, ATLAS_PX, ATLAS_PX);
      const innerTex = this.scene.textures.createCanvas(innerFoamKey, ATLAS_PX, ATLAS_PX);
      const outerTex = this.scene.textures.createCanvas(outerFoamKey, ATLAS_PX, ATLAS_PX);
      const glintTex = this.scene.textures.createCanvas(glintKey, ATLAS_PX, ATLAS_PX);
      if (!shallowTex || !innerTex || !outerTex || !glintTex) return null;
      this.atlasKeys.push(shallowKey, innerFoamKey, outerFoamKey, glintKey);
      const page: AtlasPage = {
        shallowKey,
        innerFoamKey,
        outerFoamKey,
        glintKey,
        shallowTex,
        innerTex,
        outerTex,
        glintTex,
        sCtx: shallowTex.getContext(),
        iCtx: innerTex.getContext(),
        oCtx: outerTex.getContext(),
        gCtx: glintTex.getContext(),
      };
      pages[pageIdx] = page;
      return page;
    };

    let slotCounter = 0;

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

      // 3. Bake contour-hugging layers into scratch buffers, then pack into shared atlas pages
      const { shallowRgb, foamRgb } = shallowColorForBiome(biome);
      sData.fill(0);
      iData.fill(0);
      oData.fill(0);
      gData.fill(0);

      let hasShore = false;
      for (let y = 0; y < TEX_PX; y++) {
        const rowOff = y * TEX_PX;
        for (let x = 0; x < TEX_PX; x++) {
          const idx = rowOff + x;
          const d = distField[idx];
          if (d === 0 || d > MAX_DIST) continue;
          hasShore = true;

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

          // Specular light-reflection glints along the 2..6px wave slope
          if (d >= 2 && d <= 6) {
            const sparkle = Math.sin(x * 0.73 + y * 0.41) * Math.cos(x * 0.37 - y * 0.89);
            if (sparkle > 0.72) {
              const a = Math.round(((sparkle - 0.72) / 0.28) * 215);
              gData[p4] = 255;
              gData[p4 + 1] = 252;
              gData[p4 + 2] = 235;
              gData[p4 + 3] = a;
            }
          }
        }
      }

      if (!hasShore) continue;

      const pageIdx = Math.floor(slotCounter / ATLAS_SLOTS_PER_PAGE);
      const localSlot = slotCounter % ATLAS_SLOTS_PER_PAGE;
      slotCounter++;
      const page = getOrCreatePage(pageIdx);
      if (!page) continue;

      const col = localSlot % ATLAS_COLS;
      const row = Math.floor(localSlot / ATLAS_COLS);
      const ox = col * TEX_PX;
      const oy = row * TEX_PX;
      const frameName = `f_${cx}_${cy}`;

      page.sCtx.putImageData(sImgData, ox, oy);
      page.iCtx.putImageData(iImgData, ox, oy);
      page.oCtx.putImageData(oImgData, ox, oy);
      page.gCtx.putImageData(gImgData, ox, oy);

      page.shallowTex.add(frameName, 0, ox, oy, TEX_PX, TEX_PX);
      page.innerTex.add(frameName, 0, ox, oy, TEX_PX, TEX_PX);
      page.outerTex.add(frameName, 0, ox, oy, TEX_PX, TEX_PX);
      page.glintTex.add(frameName, 0, ox, oy, TEX_PX, TEX_PX);

      const worldX = cx * CHUNK_PX - PAD_PX;
      const worldY = cy * CHUNK_PX - PAD_PX;

      const shallowImg = this.scene.add.image(worldX, worldY, page.shallowKey, frameName).setOrigin(0, 0).setDepth(0.62);
      const outerFoamImg = this.scene.add.image(worldX, worldY, page.outerFoamKey, frameName).setOrigin(0, 0).setDepth(0.84);
      const innerFoamImg = this.scene.add.image(worldX, worldY, page.innerFoamKey, frameName).setOrigin(0, 0).setDepth(0.88);
      const glintImg = this.scene.add
        .image(worldX, worldY, page.glintKey, frameName)
        .setOrigin(0, 0)
        .setDepth(0.89)
        .setBlendMode(Phaser.BlendModes.ADD);

      this.chunks.push({
        cx,
        cy,
        baseX: worldX,
        baseY: worldY,
        shallowImg,
        innerFoamImg,
        outerFoamImg,
        glintImg,
        // World-position phase offset so surf precesses smoothly across each island edge
        phase: (worldX * 0.011 + worldY * 0.0085),
        lastGlintTint: 0xffffff,
      });
    }

    // Upload each atlas page to WebGL once
    for (const page of pages) {
      page.shallowTex.refresh();
      page.innerTex.refresh();
      page.outerTex.refresh();
      page.glintTex.refresh();
    }
  }

  public update(wind: WindState, nightFactor: number): void {
    const camView = this.scene.cameras?.main?.worldView;
    if (!camView) return;

    const tSec = this.scene.time.now * 0.001;
    // Low-frequency surf cadence so waves visibly wax and wane gently
    const waveSpeed = 0.85 + Math.min(0.65, wind.strength * 0.25);
    const nightClamped = Math.max(0, Math.min(1, nightFactor));
    const nightDim = 1 - nightClamped * 0.42;
    const glintTint = nightClamped > 0.45 ? 0x9ed8ff : 0xfff6d6;
    const camLeft = camView.x - 32;
    const camRight = camView.right + 32;
    const camTop = camView.y - 32;
    const camBottom = camView.bottom + 32;

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      const vis =
        ch.baseX + TEX_PX >= camLeft &&
        ch.baseX <= camRight &&
        ch.baseY + TEX_PX >= camTop &&
        ch.baseY <= camBottom;

      if (ch.shallowImg.visible !== vis) {
        ch.shallowImg.setVisible(vis);
        ch.innerFoamImg.setVisible(vis);
        ch.outerFoamImg.setVisible(vis);
        ch.glintImg.setVisible(vis);
      }
      if (!vis) continue;

      // Low-frequency waxing/waning wave phases
      const slowA = Math.sin(tSec * waveSpeed + ch.phase);
      const slowB = Math.sin(tSec * waveSpeed * 0.63 + ch.phase * 1.7 + 1.2);
      const outerPhase = Math.sin(tSec * waveSpeed + ch.phase + 1.65);

      const innerWave = (slowA + 1) * 0.5; // 0..1
      const outerWave = (outerPhase + 1) * 0.5; // 0..1

      // Gentle low-frequency wavy jiggle (sub-pixel to ~1.5px organic drift)
      const jiggleX = slowA * 0.9 + slowB * 0.5;
      const jiggleY = slowB * 0.9 - slowA * 0.45;

      ch.shallowImg
        .setPosition(ch.baseX + jiggleX * 0.45, ch.baseY + jiggleY * 0.45)
        .setAlpha((0.88 + innerWave * 0.12) * nightDim);

      ch.innerFoamImg
        .setPosition(ch.baseX + jiggleX * 0.85, ch.baseY + jiggleY * 0.85)
        .setAlpha((0.30 + innerWave * 0.64) * nightDim);

      ch.outerFoamImg
        .setPosition(ch.baseX - jiggleX * 1.15, ch.baseY - jiggleY * 1.15)
        .setAlpha((0.12 + outerWave * 0.56) * nightDim);

      // Specular light reflection peaks sharply as the wave shape swells and catches light
      const reflectCrest = Math.pow((Math.sin(tSec * waveSpeed * 1.35 + ch.phase + 0.6) + 1) * 0.5, 2.6);
      ch.glintImg
        .setPosition(ch.baseX + jiggleX * 1.05, ch.baseY + jiggleY * 1.05)
        .setAlpha(reflectCrest * (nightClamped > 0.45 ? 0.42 : 0.68));
      if (ch.lastGlintTint !== glintTint) {
        ch.lastGlintTint = glintTint;
        ch.glintImg.setTint(glintTint);
      }
    }
  }

  public clear(): void {
    for (const ch of this.chunks) {
      ch.shallowImg.destroy();
      ch.innerFoamImg.destroy();
      ch.outerFoamImg.destroy();
      ch.glintImg.destroy();
    }
    this.chunks.length = 0;
    for (const key of this.atlasKeys) {
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    }
    this.atlasKeys.length = 0;
  }

  public destroy(): void {
    this.clear();
  }
}
