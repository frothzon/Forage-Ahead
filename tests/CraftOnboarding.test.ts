import { describe, expect, it } from 'vitest';
import { GameState } from '../src/core/GameState';
import { RECIPES } from '../src/data/recipes';
import {
  getBuildSubCategory,
  getHandSubCategory,
  getRecipeUnlockLevel,
  getRecipesUnlockedAtLevel,
  getRecommendedCraftStep,
  getVisibleCraftingStations,
  isAdvancedBuildTabVisible,
  isBuildRecipeRevealed,
  isHandRecipeRevealed,
  type CraftOnboardingContext,
} from '../src/data/craftOnboarding';

function makeContext(overrides: Partial<CraftOnboardingContext> = {}): CraftOnboardingContext {
  return {
    level: 1,
    storyChapter: 1,
    placedTypes: new Set<string>(),
    nearbyStations: new Set(),
    inventory: {},
    ownedIslandsCount: 1,
    hasCraftedArmor: false,
    hasSkill: () => false,
    unlockedBlueprints: new Set<string>(),
    ...overrides,
  };
}

describe('craftOnboarding', () => {
  it('walks through the unlocked early-game onboarding milestones sequentially and clears once complete', () => {
    expect(getRecommendedCraftStep(makeContext())?.recipeId).toBe('craft_armor_leather');

    expect(
      getRecommendedCraftStep(makeContext({ hasCraftedArmor: true }))?.recipeId,
    ).toBe('build_furnace');

    expect(
      getRecommendedCraftStep(
        makeContext({ hasCraftedArmor: true, placedTypes: new Set(['furnace']) }),
      )?.recipeId,
    ).toBe('build_bridge');

    // At Lv.1, Anvil (Lv.3) and Chest (Lv.2) are not unlocked yet so no premature recommendation is shown
    expect(
      getRecommendedCraftStep(
        makeContext({
          level: 1,
          hasCraftedArmor: true,
          placedTypes: new Set(['furnace', 'bridge']),
        }),
      ),
    ).toBeNull();

    // At Lv.3, Anvil is recommended next, then Chest, then null once complete
    expect(
      getRecommendedCraftStep(
        makeContext({
          level: 3,
          hasCraftedArmor: true,
          placedTypes: new Set(['furnace', 'bridge']),
        }),
      )?.recipeId,
    ).toBe('build_anvil');

    expect(
      getRecommendedCraftStep(
        makeContext({
          level: 3,
          hasCraftedArmor: true,
          placedTypes: new Set(['furnace', 'bridge', 'anvil']),
        }),
      )?.recipeId,
    ).toBe('build_chest');

    expect(
      getRecommendedCraftStep(
        makeContext({
          level: 3,
          hasCraftedArmor: true,
          placedTypes: new Set(['furnace', 'bridge', 'anvil', 'chest']),
        }),
      ),
    ).toBeNull();
  });

  it('hides unplaced workshop and late-game stations on Day 1 and reveals them progressively', () => {
    expect(getVisibleCraftingStations(makeContext(), false)).toEqual(['build', 'hand']);

    expect(
      getVisibleCraftingStations(makeContext({ placedTypes: new Set(['furnace', 'anvil']) }), false),
    ).toEqual(['build', 'hand', 'furnace', 'anvil']);

    expect(
      getVisibleCraftingStations(makeContext({ level: 12, storyChapter: 3 }), false),
    ).toEqual(['build', 'hand', 'frost_kiln']);

    expect(
      getVisibleCraftingStations(makeContext({ level: 15, inventory: { obsidian: 1 } }), false),
    ).toEqual(['build', 'hand', 'infernal_forge']);

    expect(getVisibleCraftingStations(makeContext(), true)).toHaveLength(9);
  });

  it('categorizes build recipes and gates recipes by level until unlocked', () => {
    const furnace = RECIPES.find((r) => r.id === 'build_furnace')!;
    const chest = RECIPES.find((r) => r.id === 'build_chest')!;
    const nest = RECIPES.find((r) => r.id === 'build_nest')!;
    const bed = RECIPES.find((r) => r.id === 'build_furniture_bed')!;
    const frostKiln = RECIPES.find((r) => r.id === 'build_frost_kiln')!;
    const voidAltar = RECIPES.find((r) => r.id === 'build_void_altar')!;
    const leatherVest = RECIPES.find((r) => r.id === 'craft_armor_leather')!;
    const wateringCan = RECIPES.find((r) => r.id === 'craft_watering_can')!;
    const cornSeeds = RECIPES.find((r) => r.id === 'build_crop_corn')!;
    const starfruitSeeds = RECIPES.find((r) => r.id === 'build_crop_starfruit')!;

    expect(getBuildSubCategory(furnace)).toBe('essentials');
    expect(getBuildSubCategory(nest)).toBe('farming');
    expect(getBuildSubCategory(bed)).toBe('homestead');
    expect(getBuildSubCategory(frostKiln)).toBe('advanced');
    expect(getHandSubCategory(leatherVest)).toBe('gear');
    expect(getHandSubCategory(wateringCan)).toBe('gear');
    expect(getHandSubCategory(cornSeeds)).toBe('seeds');

    expect(getRecipeUnlockLevel(furnace)).toBe(1);
    expect(getRecipeUnlockLevel(chest)).toBe(2);
    expect(getRecipeUnlockLevel(wateringCan)).toBe(2);
    expect(getRecipeUnlockLevel(cornSeeds)).toBe(3);
    expect(getRecipeUnlockLevel(starfruitSeeds)).toBe(10);
    expect(getRecipeUnlockLevel(frostKiln)).toBe(12);
    expect(getRecipeUnlockLevel(voidAltar)).toBe(18);

    const lv1 = makeContext({ level: 1 });
    expect(isBuildRecipeRevealed(furnace, lv1, false)).toBe(true);
    expect(isBuildRecipeRevealed(chest, lv1, false)).toBe(false);
    expect(isBuildRecipeRevealed(frostKiln, lv1, false)).toBe(false);
    expect(isBuildRecipeRevealed(voidAltar, lv1, false)).toBe(false);
    expect(isAdvancedBuildTabVisible(lv1, false)).toBe(false);
    expect(isHandRecipeRevealed(leatherVest, lv1, false)).toBe(true);
    expect(isHandRecipeRevealed(wateringCan, lv1, false)).toBe(false);
    expect(isHandRecipeRevealed(cornSeeds, lv1, false)).toBe(false);
    expect(isHandRecipeRevealed(starfruitSeeds, lv1, false)).toBe(false);

    const lv2 = makeContext({ level: 2 });
    expect(isBuildRecipeRevealed(chest, lv2, false)).toBe(true);
    expect(isHandRecipeRevealed(wateringCan, lv2, false)).toBe(true);
    expect(isHandRecipeRevealed(cornSeeds, lv2, false)).toBe(false);

    const lv3 = makeContext({ level: 3 });
    expect(isHandRecipeRevealed(cornSeeds, lv3, false)).toBe(true);

    const lv12Ch3 = makeContext({ level: 12, storyChapter: 3 });
    expect(isBuildRecipeRevealed(frostKiln, lv12Ch3, false)).toBe(true);
    expect(isAdvancedBuildTabVisible(lv12Ch3, false)).toBe(true);
  });

  it('tracks newly unlocked recipes on level-up, persists them across saves, and clears them when clicked', () => {
    const g = new GameState();
    g.reset('Beastmaster');
    expect(g.level).toBe(1);
    expect(g.hasNewRecipes()).toBe(false);

    const chest = RECIPES.find((r) => r.id === 'build_chest')!;
    for (const ing of chest.ingredients) {
      g.addItem(ing.itemId, g.getStructureCostCount(ing.itemId, ing.count, true));
    }
    if (chest.coinCost) g.coins += chest.coinCost;
    expect(g.canCraft(chest)).toBe(false);

    const leveled = g.addXp(g.getXpForNextLevel());
    expect(leveled).toBe(true);
    expect(g.level).toBe(2);
    expect(g.hasNewRecipes()).toBe(true);
    expect(g.canCraft(chest)).toBe(true);

    const lv2Ids = getRecipesUnlockedAtLevel(2).map((r) => r.id);
    expect(lv2Ids).toContain('build_chest');
    expect(lv2Ids).toContain('build_bonfire');
    expect(lv2Ids).toContain('craft_watering_can');
    expect(lv2Ids).toContain('build_crop_wheat');
    expect(lv2Ids).toContain('build_crop_radish');
    for (const id of lv2Ids) {
      expect(g.isRecipeNew(id)).toBe(true);
    }

    // Persists across save/load
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      get length() { return store.size; },
      clear() { store.clear(); },
      getItem(k: string) { return store.has(k) ? store.get(k)! : null; },
      key(i: number) { return [...store.keys()][i] ?? null; },
      removeItem(k: string) { store.delete(k); },
      setItem(k: string, v: string) { store.set(k, String(v)); },
    };
    g.save();
    const g2 = new GameState();
    expect(g2.load()).toBe(true);
    expect(g2.isRecipeNew('build_chest')).toBe(true);
    expect(g2.hasNewRecipes()).toBe(true);

    // Clearing one recipe leaves others intact until clicked
    expect(g2.markRecipeSeen('build_chest')).toBe(true);
    expect(g2.isRecipeNew('build_chest')).toBe(false);
    expect(g2.isRecipeNew('build_bonfire')).toBe(true);
    expect(g2.markRecipeSeen('build_chest')).toBe(false);
  });
});
