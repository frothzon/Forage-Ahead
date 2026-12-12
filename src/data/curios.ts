import type { BiomeKind } from './islands';
import type { NodeKind } from '../world/ResourceNode';

export interface Curio {
  id: string;
  biome: BiomeKind;
  name: string;
  icon: string;
  reward: [itemId: string, count: number];
  steps: [NodeKind, NodeKind];
  clues: [string, string];
  story: string;
}

export const CURIO_BIOMES: Record<BiomeKind, string> = {
  grass: 'Meadow', autumn: 'Autumn', graveyard: 'Graveyard', winter: 'Winter', infernal: 'Infernal',
};

export const CURIOS: Curio[] = [
  { id: 'picnic', reward: ['berries', 5], biome: 'grass', name: 'The fox’s picnic', icon: 'berries', steps: ['berry_bush', 'tree'],
    clues: ['Pick something sweet enough to stain a paw.', 'Check the timber where the fox hid its lunch.'],
    story: 'Inside a hollow branch sits a thimble full of jam. The lid has four little claw marks.' },
  { id: 'compass', reward: ['ring_copper', 1], biome: 'grass', name: 'A compass for worms', icon: 'ring_copper', steps: ['rock', 'iron_vein'],
    clues: ['Turn over a meadow stone.', 'Find iron for the tiny needle underneath.'],
    story: 'The needle always points down. For a worm this is an excellent compass.' },
  { id: 'ticket', reward: ['amber', 2], biome: 'autumn', name: 'The last ferry ticket', icon: 'amber', steps: ['tree', 'gold_vein'],
    clues: ['Find a message in the autumn timber.', 'Look for the ferryman’s gold punch mark.'],
    story: 'Pressed into amber, the ticket promises passage for one passenger and one exceptionally small goat.' },
  { id: 'bell', reward: ['iron_ingot', 3], biome: 'autumn', name: 'A bell without a tower', icon: 'iron_ingot', steps: ['iron_vein', 'rock'],
    clues: ['Listen for a hollow note in the iron.', 'Strike an autumn stone to hear its answer.'],
    story: 'Two halves of a handbell fit together. From the empty dock comes a single answering chime.' },
  { id: 'candle', reward: ['potion_red', 2], biome: 'graveyard', name: 'The night porter', icon: 'lighthouse', steps: ['dig_spot', 'coal_vein'],
    clues: ['Unearth a parcel in the graveyard.', 'Find coal for the lamp inside.'],
    story: 'The lamp lights a queue of moths. Each carries a grain of pollen as its fare.' },
  { id: 'key', reward: ['charm_miner', 1], biome: 'graveyard', name: 'The spare key', icon: 'shovel', steps: ['iron_vein', 'dig_spot'],
    clues: ['An iron seam holds a crooked tooth.', 'Dig for the lock it once belonged to.'],
    story: 'The key opens a box full of spare keys. Someone here liked to be prepared.' },
  { id: 'postcard', reward: ['frost_salmon', 2], biome: 'winter', name: 'Postmarked tomorrow', icon: 'frost_salmon', steps: ['crystal_vein', 'rock'],
    clues: ['Find a letter frozen in crystal.', 'Look beneath a winter stone for the stamp.'],
    story: 'The postcard shows this island in summer. The handwriting is yours.' },
  { id: 'aurora', reward: ['potion_blue', 3], biome: 'winter', name: 'Pocket aurora', icon: 'potion_blue', steps: ['gold_vein', 'crystal_vein'],
    clues: ['Gather a glint of winter gold.', 'Catch its reflection in a frost crystal.'],
    story: 'Shake the little bottle and green ribbons cross a sky the size of your thumb.' },
  { id: 'recipe', reward: ['ember_koi', 2], biome: 'infernal', name: 'The dragon’s recipe', icon: 'ember_koi', steps: ['coal_vein', 'obsidian_vein'],
    clues: ['Rake the old cookfire for coal.', 'Read the recipe etched in black volcanic glass.'],
    story: 'The first instruction says to preheat the mountain. The second says to warn the neighbors.' },
  { id: 'sun', reward: ['sunflower', 3], biome: 'infernal', name: 'Spare sunrise', icon: 'sunflower', steps: ['obsidian_vein', 'gold_vein'],
    clues: ['Find a dark mirror in an obsidian vein.', 'Hold it up to a seam of infernal gold.'],
    story: 'A second sun winks in the glass. Its label reads “For use on particularly gloomy mornings.”' },
];

