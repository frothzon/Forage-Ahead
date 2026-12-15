import { RECIPES, type CraftingStation, type RecipeDef } from './recipes';

export type BuildSubCategory = 'essentials' | 'farming' | 'homestead' | 'advanced';
export type HandSubCategory = 'gear' | 'seeds';

export interface CraftOnboardingContext {
  level: number;
  storyChapter: number;
  placedTypes: ReadonlySet<string>;
  nearbyStations: ReadonlySet<CraftingStation>;
  inventory: Record<string, number>;
  ownedIslandsCount: number;
  hasCraftedArmor: boolean;
  hasSkill: (skillId: string) => boolean;
  unlockedBlueprints: ReadonlySet<string>;
}

export interface CraftRecommendation {
  recipeId: string;
  station: CraftingStation;
  buildCategory?: BuildSubCategory;
  title: string;
  reason: string;
}

export const RECIPE_UNLOCK_LEVELS: Record<string, number> = {
  // Level 1 (Starter)
  craft_armor_leather: 1,
  craft_hoe: 1,
  craft_salvage_hammer: 1,
  build_crop_berries: 1,
  build_crop_carrot: 1,
  build_bridge: 1,
  build_furnace: 1,
  smelt_coal: 1,
  smelt_iron: 1,

  // Level 2
  craft_watering_can: 2,
  build_crop_wheat: 2,
  build_crop_radish: 2,
  build_bonfire: 2,
  cook_fish: 2,
  cook_meat: 2,
  build_chest: 2,

  // Level 3
  build_crop_sunflower: 3,
  build_crop_corn: 3,
  build_crop_cucumber: 3,
  build_anvil: 3,
  craft_bow: 3,
  build_road_stone: 3,
  build_fence: 3,
  build_fence_gate: 3,

  // Level 4
  build_crop_sweet_carrot: 4,
  build_crop_tomato: 4,
  upgrade_pick_2: 4,
  upgrade_sword_2: 4,
  craft_armor_iron: 4,
  build_water_well: 4,

  // Level 5
  build_crop_cabbage: 5,
  build_crop_beet: 5,
  build_alchemy_lab: 5,
  craft_potion_red: 5,
  craft_potion_blue: 5,
  craft_bomb: 5,
  craft_ring_copper: 5,
  build_fish_trap: 5,

  // Level 6
  build_crop_eggplant: 6,
  build_crop_cauliflower: 6,
  build_house_floor: 6,
  build_house_wall: 6,
  build_house_door: 6,
  build_furniture_bed: 6,
  build_furniture_table: 6,
  build_furniture_lamp: 6,
  build_furniture_rug: 6,
  build_nest: 6,

  // Level 7
  build_crop_pumpkin: 7,
  build_crop_blue_tulip: 7,
  smelt_gold: 7,
  upgrade_pick_3: 7,
  upgrade_sword_3: 7,
  craft_trinket_swift: 7,
  craft_charm_miner: 7,
  cook_omelet: 7,
  cook_pumpkin_soup: 7,

  // Level 8
  build_crop_pink_rose: 8,
  craft_bomb_fire: 8,
  craft_trinket_regen: 8,
  craft_gadget_blink: 8,
  cook_veggie_medley: 8,
  build_mining_rod: 8,

  // Level 10
  build_crop_starfruit: 10,
  cook_starfruit_tart: 10,
  craft_elixir_egg: 10,
  build_lighthouse: 10,

  // Level 12
  build_frost_kiln: 12,
  craft_bomb_frost: 12,
  craft_armor_frost: 12,
  upgrade_pick_4: 12,
  craft_gadget_ward: 12,
  craft_gadget_nova: 12,

  // Level 15
  build_infernal_forge: 15,
  craft_armor_obsidian: 15,
  craft_amulet_dragon: 15,
  upgrade_sword_4: 15,
  craft_trinket_crit: 15,

  // Level 18
  build_void_altar: 18,
  craft_bomb_void: 18,
  craft_sword_astral: 18,
  craft_pickaxe_celestial: 18,
  craft_sword_wyrmheart: 18,
  craft_armor_voidwalker: 18,
  craft_trinket_chrono: 18,
  craft_trinket_abyssal: 18,
  craft_gadget_meteor: 18,
};

export function getRecipeUnlockLevel(recipe: RecipeDef): number {
  return RECIPE_UNLOCK_LEVELS[recipe.id] ?? 1;
}

export function isRecipeUnlockedByLevel(recipe: RecipeDef, level: number): boolean {
  return level >= getRecipeUnlockLevel(recipe);
}

export function getRecipesUnlockedAtLevel(level: number): RecipeDef[] {
  return RECIPES.filter((r) => getRecipeUnlockLevel(r) === level);
}

const ALL_STATIONS: CraftingStation[] = [
  'build',
  'hand',
  'furnace',
  'anvil',
  'bonfire',
  'alchemy_lab',
  'frost_kiln',
  'infernal_forge',
  'void_altar',
];

const ESSENTIALS_BUILD_IDS = new Set([
  'build_bridge',
  'build_furnace',
  'build_anvil',
  'build_bonfire',
  'build_chest',
  'build_alchemy_lab',
]);

const FARMING_BUILD_IDS = new Set([
  'build_fish_trap',
  'build_water_well',
  'build_nest',
  'build_fence',
  'build_fence_gate',
  'build_road_stone',
]);

const HOMESTEAD_BUILD_IDS = new Set([
  'build_house_floor',
  'build_house_wall',
  'build_house_door',
  'build_furniture_bed',
  'build_furniture_lamp',
  'build_furniture_table',
  'build_furniture_rug',
]);

const ADVANCED_BUILD_IDS = new Set([
  'build_mining_rod',
  'build_lighthouse',
  'build_frost_kiln',
  'build_infernal_forge',
  'build_void_altar',
]);

export const BUILD_SUBCATEGORY_LABELS: Record<BuildSubCategory, string> = {
  essentials: 'Essentials',
  farming: 'Farming & Ranch',
  homestead: 'Homestead',
  advanced: 'Advanced',
};

export const HAND_SUBCATEGORY_LABELS: Record<HandSubCategory, string> = {
  gear: 'Tools & Gear',
  seeds: 'Crops & Seeds',
};

export function getHandSubCategory(recipe: RecipeDef): HandSubCategory {
  return recipe.id.startsWith('build_crop_') ? 'seeds' : 'gear';
}

/**
 * Returns the next sequential early-game crafting milestone that is unlocked at the player's level,
 * or null once all unlocked milestones are complete.
 */
export function getRecommendedCraftStep(ctx: CraftOnboardingContext): CraftRecommendation | null {
  const candidates: Array<{ done: boolean; rec: CraftRecommendation }> = [
    {
      done: ctx.hasCraftedArmor,
      rec: {
        recipeId: 'craft_armor_leather',
        station: 'hand',
        title: 'Craft Forager Leather Vest',
        reason: 'Boosts HP, armor, and energy for early foraging and fights.',
      },
    },
    {
      done: ctx.placedTypes.has('furnace'),
      rec: {
        recipeId: 'build_furnace',
        station: 'build',
        buildCategory: 'essentials',
        title: 'Build a Furnace',
        reason: 'Smelt Coal and Iron Ingots to unlock stronger tools and gear.',
      },
    },
    {
      done: ctx.placedTypes.has('bridge') || ctx.ownedIslandsCount > 1,
      rec: {
        recipeId: 'build_bridge',
        station: 'build',
        buildCategory: 'essentials',
        title: 'Build Wooden Bridges',
        reason: 'Connect claimed islands across open water to expand your world.',
      },
    },
    {
      done: ctx.placedTypes.has('anvil') || ctx.placedTypes.has('bonfire'),
      rec: {
        recipeId: 'build_anvil',
        station: 'build',
        buildCategory: 'essentials',
        title: 'Build an Anvil',
        reason: 'Upgrade your Pickaxe, Sword, and Bow using Iron Ingots.',
      },
    },
    {
      done: ctx.placedTypes.has('chest') || ctx.placedTypes.has('alchemy_lab'),
      rec: {
        recipeId: 'build_chest',
        station: 'build',
        buildCategory: 'essentials',
        title: 'Build a Storage Chest',
        reason: 'Keep spare materials safe when your bag fills up.',
      },
    },
  ];

  for (const item of candidates) {
    if (item.done) continue;
    const reqLv = RECIPE_UNLOCK_LEVELS[item.rec.recipeId] ?? 1;
    if (ctx.level >= reqLv) return item.rec;
  }
  return null;
}

/**
 * Returns the ordered station tabs visible for the player's current progression.
 */
export function getVisibleCraftingStations(
  ctx: CraftOnboardingContext,
  showAll: boolean,
): CraftingStation[] {
  if (showAll) return [...ALL_STATIONS];

  const visible: CraftingStation[] = ['build', 'hand'];
  const earlyStations: CraftingStation[] = ['furnace', 'anvil', 'bonfire', 'alchemy_lab'];
  for (const st of earlyStations) {
    if (ctx.placedTypes.has(st) || ctx.nearbyStations.has(st)) {
      visible.push(st);
    }
  }

  if (
    ctx.placedTypes.has('frost_kiln') ||
    ctx.nearbyStations.has('frost_kiln') ||
    (ctx.level >= 12 && (ctx.storyChapter >= 3 || (ctx.inventory.crystal ?? 0) > 0))
  ) {
    visible.push('frost_kiln');
  }
  if (
    ctx.placedTypes.has('infernal_forge') ||
    ctx.nearbyStations.has('infernal_forge') ||
    (ctx.level >= 15 && (ctx.storyChapter >= 4 || (ctx.inventory.obsidian ?? 0) > 0))
  ) {
    visible.push('infernal_forge');
  }
  if (
    ctx.placedTypes.has('void_altar') ||
    ctx.nearbyStations.has('void_altar') ||
    (ctx.level >= 18 && (ctx.storyChapter >= 4 || (ctx.inventory.void_shard ?? 0) > 0))
  ) {
    visible.push('void_altar');
  }

  return visible;
}

export function getBuildSubCategory(recipe: RecipeDef): BuildSubCategory {
  if (ESSENTIALS_BUILD_IDS.has(recipe.id)) return 'essentials';
  if (FARMING_BUILD_IDS.has(recipe.id)) return 'farming';
  if (HOMESTEAD_BUILD_IDS.has(recipe.id)) return 'homestead';
  if (ADVANCED_BUILD_IDS.has(recipe.id)) return 'advanced';
  return 'advanced';
}

export function isBuildRecipeRevealed(
  recipe: RecipeDef,
  ctx: CraftOnboardingContext,
  showAll: boolean,
): boolean {
  if (showAll) return true;
  if (!isRecipeUnlockedByLevel(recipe, ctx.level)) return false;
  if (recipe.id === 'build_frost_kiln') {
    return ctx.storyChapter >= 3 || (ctx.inventory.crystal ?? 0) > 0 || ctx.placedTypes.has('frost_kiln');
  }
  if (recipe.id === 'build_infernal_forge') {
    return ctx.storyChapter >= 4 || (ctx.inventory.obsidian ?? 0) > 0 || ctx.placedTypes.has('infernal_forge');
  }
  if (recipe.id === 'build_void_altar') {
    return ctx.storyChapter >= 4 || (ctx.inventory.void_shard ?? 0) > 0 || ctx.placedTypes.has('void_altar');
  }
  return true;
}

export function isHandRecipeRevealed(
  recipe: RecipeDef,
  ctx: CraftOnboardingContext,
  showAll: boolean,
): boolean {
  if (showAll) return true;
  return isRecipeUnlockedByLevel(recipe, ctx.level);
}

export function isAdvancedBuildTabVisible(ctx: CraftOnboardingContext, showAll: boolean): boolean {
  if (showAll) return true;
  if (ctx.level >= 8 || ctx.storyChapter >= 3) return true;
  if (ctx.hasSkill('industry_automation') || ctx.hasSkill('economy_optics')) return true;
  return (
    ctx.placedTypes.has('mining_rod') ||
    ctx.placedTypes.has('lighthouse') ||
    ctx.placedTypes.has('frost_kiln') ||
    ctx.placedTypes.has('infernal_forge') ||
    ctx.placedTypes.has('void_altar') ||
    (ctx.inventory.crystal ?? 0) > 0 ||
    (ctx.inventory.obsidian ?? 0) > 0 ||
    (ctx.inventory.void_shard ?? 0) > 0
  );
}
