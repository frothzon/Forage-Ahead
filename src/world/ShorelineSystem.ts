import Phaser from 'phaser';
import { isLand, type TerrainType } from './AutoTiler';
import type { WindState } from './weatherRules';

const TILE_PX = 16;
const CHUNK_TILES = 28;

type ShoreDir = 'n' | 's' | 'e' | 'w';

interface FoamEdge {
  spr: Phaser.GameObjects.Image;
  baseX: number;
  baseY: number;
  pushX: number;
  pushY: number;
  phase: number;
  tint: number;
}

interface ShallowChunk {
  texKey: string;
  tex: Phaser.Textures.CanvasTexture;
  img: Phaser.GameObjects.Image;
  cx: number;
  cy: number;
}

const FOAM_TEX_KEYS: Record<ShoreDir, string> = {
  n: '_shore_foam_n',
  s: '_shore_foam_s',
  e: '_shore_foam_e',
  w: '_shore_foam_w',
};

function ensureShoreFoamTextures(scene: Phaser.Scene): void {
  // Base horizontal foam crest (for 'n' = land is NORTH of this water tile, foam hugs top edge y=0..6)
  const buildFoamCanvas = (dir: ShoreDir): void => {
    const key = FOAM_TEX_KEYS[dir];
    if (scene.textures.exists(key)) return;
    const c = scene.textures.createCanvas(key, TILE_PX, TILE_PX);
    if (!c) return;
    const ctx = c.getContext();
    ctx.clearRect(0, 0, TILE_PX, TILE_PX);

    ctx.save();
    if (dir === 's') {
      ctx.translate(0, TILE_PX);
      ctx.scale(1, -1);
    } else if (dir === 'w') {
      ctx.translate(0, TILE_PX);
      ctx.rotate(-Math.PI / 2);
    } else if (dir === 'e') {
      ctx.translate(TILE_PX, 0);
      ctx.rotate(Math.PI / 2);
    }

    // Soft pale-turquoise wash band behind the foam crest
    const wash = ctx.createLinearGradient(0, 0, 0, 9);
    wash.addColorStop(0, 'rgba(215, 252, 255, 0.55)');
    wash.addColorStop(0.55, 'rgba(130, 234, 245, 0.28)');
    wash.addColorStop(1, 'rgba(130, 234, 245, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, TILE_PX, 9);

    // Crisp pixel-art scalloped foam crest along the shoreline edge
    const crestCols = [2, 2, 3, 3, 2, 2, 1, 2, 3, 3, 2, 2, 2, 3, 2, 1];
    ctx.fillStyle = 'rgba(244, 253, 255, 0.92)';
    for (let x = 0; x < TILE_PX; x++) {
      const y = crestCols[x];
      ctx.fillRect(x, y, 1, 1);
      if (x % 3 !== 0) {
        ctx.fillStyle = 'rgba(210, 246, 255, 0.65)';
        ctx.fillRect(x, y + 1, 1, 1);
        ctx.fillStyle = 'rgba(244, 253, 255, 0.92)';
      }
    }

    // Secondary trailing lacy seafoam specks
    ctx.fillStyle = 'rgba(232, 250, 255, 0.55)';
    ctx.fillRect(2, 5, 2, 1);
    ctx.fillRect(7, 6, 3, 1);
    ctx.fillRect(12, 5, 2, 1);
    ctx.fillRect(5, 8, 1, 1);
    ctx.fillRect(11, 7, 1, 1);

    ctx.restore();
    c.refresh();
  };

  buildFoamCanvas('n');
  buildFoamCanvas('s');
  buildFoamCanvas('e');
  buildFoamCanvas('w');
}

function shallowColorForBiome(biome: TerrainType): { rgb: string; foamTint: number } {
  switch (biome) {
    case 'winter':
      return { rgb: '150, 232, 248', foamTint: 0xe6fbff };
    case 'graveyard':
      return { rgb: '88, 178, 184', foamTint: 0xc2ebe8 };
    case 'infernal':
      return { rgb: '218, 118, 72', foamTint: 0xffd2b3 };
    case 'autumn':
      return { rgb: '96, 214, 214', foamTint: 0xf4fcff };
    default:
      return { rgb: '74, 214, 226', foamTint: 0xffffff };
  }
}

/**
 * Renders shallow-water coastal shelves (baked into chunked CanvasTextures) and
 * animated, camera-culled lapping shoreline wave crests & seafoam around every island beach.
 */
export class ShorelineSystem {
  private readonly scene: Phaser.Scene;
  private readonly shallowChunks = new Map<string, ShallowChunk>();
  private readonly foamEdges: FoamEdge[] = [];
  private readonly foamEdgeKeys = new Set<string>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    ensureShoreFoamTextures(scene);
  }

  /**
   * Rebuilds shallow-water shelves and animated foam edges for the given tile region.
   * Call after initial world build and whenever a new island is unlocked.
   */
  public rebuild(terrainGrid: TerrainType[][], worldTiles: number): void {
    this.clear();

    const dirtyChunks = new Set<ShallowChunk>();
    const getOrCreateChunk = (cx: number, cy: number): ShallowChunk | null => {
      const key = `${cx},${cy}`;
      let chunk = this.shallowChunks.get(key);
      if (!chunk) {
        const chunkPx = CHUNK_TILES * TILE_PX;
        const texKey = `_shore_shallow_${cx}_${cy}`;
        if (this.scene.textures.exists(texKey)) this.scene.textures.remove(texKey);
        const tex = this.scene.textures.createCanvas(texKey, chunkPx, chunkPx);
        if (!tex) return null;
        const img = this.scene.add
          .image(cx * chunkPx, cy * chunkPx, texKey)
          .setOrigin(0, 0)
          .setDepth(0.62);
        chunk = { texKey, tex, img, cx, cy };
        this.shallowChunks.set(key, chunk);
      }
      return chunk;
    };

    for (let ty = 0; ty < worldTiles; ty++) {
      const row = terrainGrid[ty];
      for (let tx = 0; tx < worldTiles; tx++) {
        if (row[tx] !== 'water') continue;

        const nBiome = ty > 0 ? terrainGrid[ty - 1][tx] : 'water';
        const sBiome = ty + 1 < worldTiles ? terrainGrid[ty + 1][tx] : 'water';
        const wBiome = tx > 0 ? row[tx - 1] : 'water';
        const eBiome = tx + 1 < worldTiles ? row[tx + 1] : 'water';

        const nLand = isLand(nBiome);
        const sLand = isLand(sBiome);
        const wLand = isLand(wBiome);
        const eLand = isLand(eBiome);

        // Also check diagonals for smooth rounded shallow-water corners
        let diagBiome: TerrainType = 'water';
        if (!nLand && !sLand && !wLand && !eLand) {
          const nw = ty > 0 && tx > 0 ? terrainGrid[ty - 1][tx - 1] : 'water';
          const ne = ty > 0 && tx + 1 < worldTiles ? terrainGrid[ty - 1][tx + 1] : 'water';
          const sw = ty + 1 < worldTiles && tx > 0 ? terrainGrid[ty + 1][tx - 1] : 'water';
          const se = ty + 1 < worldTiles && tx + 1 < worldTiles ? terrainGrid[ty + 1][tx + 1] : 'water';
          if (isLand(nw)) diagBiome = nw;
          else if (isLand(ne)) diagBiome = ne;
          else if (isLand(sw)) diagBiome = sw;
          else if (isLand(se)) diagBiome = se;
          if (diagBiome === 'water') continue;
        }

        const primaryBiome: TerrainType = nLand
          ? nBiome
          : sLand
            ? sBiome
            : wLand
              ? wBiome
              : eLand
                ? eBiome
                : diagBiome;
        const { rgb, foamTint } = shallowColorForBiome(primaryBiome);

        // 1. Paint soft shallow-water turquoise glow into chunk CanvasTexture
        const cx = Math.floor(tx / CHUNK_TILES);
        const cy = Math.floor(ty / CHUNK_TILES);
        const chunk = getOrCreateChunk(cx, cy);
        if (chunk) {
          const ctx = chunk.tex.getContext();
          const lx = (tx - cx * CHUNK_TILES) * TILE_PX + 8;
          const ly = (ty - cy * CHUNK_TILES) * TILE_PX + 8;
          const isCardinal = nLand || sLand || wLand || eLand;
          const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, isCardinal ? 14 : 11);
          grad.addColorStop(0, `rgba(${rgb}, ${isCardinal ? 0.36 : 0.22})`);
          grad.addColorStop(0.65, `rgba(${rgb}, ${isCardinal ? 0.16 : 0.08})`);
          grad.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(lx - 14, ly - 14, 28, 28);
          dirtyChunks.add(chunk);
        }

        // 2. Place animated lapping seafoam crests along each cardinal land edge
        const baseX = tx * TILE_PX + 8;
        const baseY = ty * TILE_PX + 8;
        const phase = tx * 0.55 + ty * 0.42;

        const addEdge = (dir: ShoreDir, pushX: number, pushY: number): void => {
          const edgeKey = `${tx},${ty},${dir}`;
          if (this.foamEdgeKeys.has(edgeKey)) return;
          this.foamEdgeKeys.add(edgeKey);
          const spr = this.scene.add
            .image(baseX, baseY, FOAM_TEX_KEYS[dir])
            .setTint(foamTint)
            .setDepth(0.82)
            .setAlpha(0.5);
          this.foamEdges.push({ spr, baseX, baseY, pushX, pushY, phase, tint: foamTint });
        };

        if (nLand) addEdge('n', 0, -1);
        if (sLand) addEdge('s', 0, 1);
        if (wLand) addEdge('w', -1, 0);
        if (eLand) addEdge('e', 1, 0);
      }
    }

    for (const chunk of dirtyChunks) {
      chunk.tex.refresh();
    }
  }

  public update(wind: WindState, nightFactor: number): void {
    const camView = this.scene.cameras?.main?.worldView;
    if (!camView) return;

    const tSec = this.scene.time.now * 0.001;
    const waveSpeed = 1.85 + Math.min(1.4, wind.strength * 0.45);
    const nightDim = 1 - Math.max(0, Math.min(1, nightFactor)) * 0.42;

    // Camera-cull shallow-water chunk images
    const chunkPx = CHUNK_TILES * TILE_PX;
    for (const chunk of this.shallowChunks.values()) {
      const x0 = chunk.cx * chunkPx;
      const y0 = chunk.cy * chunkPx;
      const vis =
        x0 + chunkPx >= camView.x - 32 &&
        x0 <= camView.right + 32 &&
        y0 + chunkPx >= camView.y - 32 &&
        y0 <= camView.bottom + 32;
      if (chunk.img.visible !== vis) chunk.img.setVisible(vis);
      if (vis) chunk.img.setAlpha(nightDim);
    }

    // Animate only on-screen shoreline foam crests
    const minX = camView.x - 24;
    const maxX = camView.right + 24;
    const minY = camView.y - 24;
    const maxY = camView.bottom + 24;

    for (let i = 0; i < this.foamEdges.length; i++) {
      const f = this.foamEdges[i];
      const vis = f.baseX >= minX && f.baseX <= maxX && f.baseY >= minY && f.baseY <= maxY;
      if (f.spr.visible !== vis) f.spr.setVisible(vis);
      if (!vis) continue;

      // Smooth asymmetrical surf cycle: swells in toward beach, peaks in white foam, gently recedes
      const raw = Math.sin(tSec * waveSpeed + f.phase);
      const swell = (raw + 1) * 0.5; // 0..1
      const washOffset = (swell - 0.35) * 3.2; // -1.1px .. +2.1px toward beach
      f.spr.x = f.baseX + f.pushX * washOffset;
      f.spr.y = f.baseY + f.pushY * washOffset;
      f.spr.setAlpha((0.24 + swell * 0.62) * nightDim);
    }
  }

  public clear(): void {
    for (const chunk of this.shallowChunks.values()) {
      chunk.img.destroy();
      if (this.scene.textures.exists(chunk.texKey)) {
        this.scene.textures.remove(chunk.texKey);
      }
    }
    this.shallowChunks.clear();
    for (const f of this.foamEdges) {
      if (f.spr.active) f.spr.destroy();
    }
    this.foamEdges.length = 0;
    this.foamEdgeKeys.clear();
  }

  public destroy(): void {
    this.clear();
  }
}
