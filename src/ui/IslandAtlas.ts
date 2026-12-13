import { gameState } from '../core/GameState';
import { getIslandRecommendedLevel, type IslandSpec } from '../data/islands';
import { CURIOS } from '../data/curios';
import { SPECIMEN_NAME, SURVEY_REGIONS, surveyKey } from '../data/surveys';
import { generateIslandMask, INNER_ISLAND_SIZE } from '../world/IslandGenerator';

const palettes = {
  grass: ['#7ab25f', '#bada75'], autumn: ['#cd9458', '#f6be72'], winter: ['#8dbcd0', '#d8eddf'],
  graveyard: ['#847794', '#b5a5ba'], infernal: ['#af6252', '#f39765'],
};
const charts = new Map<string, string>();
let chartSeed: number | undefined;

/** Draw the same land mask used for traversal, including inland lakes and the beach. */
export function chartIsland(spec: IslandSpec): string {
  if (chartSeed !== gameState.terrainSeed) {
    charts.clear();
    chartSeed = gameState.terrainSeed;
  }
  const key = `${spec.gx},${spec.gy}`;
  if (charts.has(key)) return charts.get(key)!;
  const tile = document.createElement('canvas');
  tile.width = tile.height = INNER_ISLAND_SIZE + 4;
  const ctx = tile.getContext?.('2d');
  if (!ctx) return '';
  const { land } = generateIslandMask(spec.gx, spec.gy, chartSeed);
  const [body, coast] = palettes[spec.biome];
  for (let y = land.length - 1; y >= 0; y--) {
    for (let x = 0; x < land[y].length; x++) {
      if (!land[y][x]) continue;
      if (!land[y + 1]?.[x]) {
        ctx.fillStyle = '#598083';
        ctx.fillRect(x + 2, y + 3, 1, 1);
      }
      ctx.fillStyle = !land[y - 1]?.[x] || !land[y][x - 1] ? coast : body;
      ctx.fillRect(x + 2, y + 2, 1, 1);
    }
  }
  const url = tile.toDataURL();
  charts.set(key, url);
  return url;
}

export function renderIslandDetail(spec: IslandSpec, current: string): string {
  const key = `${spec.gx},${spec.gy}`;
  const owned = gameState.ownedIslands.has(key);
  const adjacent = gameState.isIslandAdjacentToOwned(spec.gx, spec.gy);
  const reason = gameState.getIslandStoryLockReason(spec.gx, spec.gy);
  const cost = gameState.getIslandCost(spec.gx, spec.gy);
  const pin = gameState.mapPin === key;
  const survey = SURVEY_REGIONS[spec.biome];
  return `<aside class="hud-dock-light atlas-detail sl-scroll"><small>Island ${String.fromCharCode(65 + spec.gx)}${spec.gy + 1} - Power ${getIslandRecommendedLevel(spec)}</small>
    <h3>${spec.name}</h3><p>${key === current ? 'Current island' : owned ? 'Claimed territory' : 'Unclaimed territory'} - ${spec.biome}</p>
    <button class="hud-btn ${pin ? 'tan' : 'primary'} field-cta" data-pin-island="${key}">${pin ? 'Remove map pin' : 'Pin on minimap'}</button>
    ${owned ? '' : `<button class="hud-btn gold field-cta" data-buy-island="${key}" ${reason || !adjacent || gameState.coins < cost ? 'disabled' : ''}>Claim - ${cost} gold</button>
    <p>${reason ?? (!adjacent ? 'Claim a neighboring island first.' : gameState.coins < cost ? `Earn ${cost - gameState.coins} more gold.` : 'Claim the island, then build wooden bridges across open water.')}</p>`}
    <h4>Field survey</h4><strong>${survey.name}</strong>
    <ul>${survey.specimens.map((kind) => {
      const found = gameState.survey.has(surveyKey(spec.biome, kind));
      return `<li class="${found ? 'found' : ''}">${found ? '<img src="assets/sprout_ui/marks/check_sm_dark_normal.png" class="px-icon" style="width:11px;height:11px;vertical-align:-1px;margin-right:3px;" alt="" />' : '- '}${SPECIMEN_NAME[kind]}</li>`;
    }).join('')}</ul><p>Harvest all three specimens in this biome to earn a guild seal.</p>
    <h4>Island curios</h4><p>${CURIOS.filter((c) => c.biome === spec.biome && gameState.expedition.curios[c.id] === 2).length} of 2 recovered in this biome. Find the clues in your expedition journal.</p>
    <h4>Wildlife</h4><p>${spec.monsterPool.join(' - ')}</p>
    ${spec.npc ? `<h4>Resident</h4><p>${spec.npc.name}</p>` : ''}
    ${spec.dungeonId ? `<h4>Dungeon</h4><p>${spec.dungeonId.replaceAll('_', ' ')} - ${gameState.clearedDungeons.has(spec.dungeonId) ? 'Cleared' : 'Uncleared'}</p>` : ''}
    </aside>`;
}
