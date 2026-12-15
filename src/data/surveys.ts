import type { BiomeKind } from './islands';
import type { NodeKind } from '../world/ResourceNode';

export const SURVEY_REGIONS: Record<BiomeKind, { name: string; specimens: NodeKind[] }> = {
  grass: { name: 'Meadow flora and stone', specimens: ['tree', 'berry_bush', 'iron_vein'] },
  autumn: { name: 'Amber deposits', specimens: ['rock', 'iron_vein', 'gold_vein'] },
  graveyard: { name: 'Buried remains', specimens: ['dig_spot', 'coal_vein', 'iron_vein'] },
  winter: { name: 'Glacial minerals', specimens: ['rock', 'gold_vein', 'crystal_vein'] },
  infernal: { name: 'Volcanic seams', specimens: ['coal_vein', 'gold_vein', 'obsidian_vein'] },
};

export const SPECIMEN_NAME: Partial<Record<NodeKind, string>> = {
  tree: 'Timber', berry_bush: 'Wild berries', iron_vein: 'Iron vein', rock: 'Stone',
  gold_vein: 'Gold vein', dig_spot: 'Buried cache', coal_vein: 'Coal seam',
  crystal_vein: 'Frost crystal', obsidian_vein: 'Obsidian vein',
};

export const surveyKey = (biome: BiomeKind, kind: NodeKind): string => biome + '/' + kind;

export function readSurvey(raw: unknown): Set<string> {
  const valid = new Set(Object.entries(SURVEY_REGIONS).flatMap(([biome, region]) =>
    region.specimens.map((kind) => surveyKey(biome as BiomeKind, kind))));
  return new Set(Array.isArray(raw) ? raw.filter((v) => valid.has(v)) : []);
}
