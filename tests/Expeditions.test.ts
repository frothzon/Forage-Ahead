import { describe, expect, it, vi } from 'vitest';
import { CURIOS } from '../src/data/curios';
import { GameState } from '../src/core/GameState';
import { readExpeditionLog } from '../src/data/expeditions';
import { generateIslandMask } from '../src/world/IslandGenerator';

describe('expedition progression', () => {
  it('counts new work, preserves an unfinished commission overnight and pays only once', () => {
    const g = new GameState();
    g.recordStat('resourcesGathered', 30);
    const order = g.getFieldOrders()[0];
    expect(g.acceptCommission(order.id)).toBe(true);
    expect(g.getCommissionProgress()?.count).toBe(0);
    expect(g.acceptCommission(order.id)).toBe(false);
    expect(g.collectCommission()).toBe(false);
    g.worldClock.dayNumber++;
    g.recordStat('resourcesGathered', order.goal);
    const before = g.coins;
    expect(g.collectCommission()).toBe(true);
    expect(g.coins).toBe(before + order.coins);
    expect(g.expedition.seals).toBe(1);
    expect(g.collectCommission()).toBe(false);
    expect(g.acceptCommission(g.getFieldOrders()[0].id)).toBe(false);
    g.worldClock.dayNumber++;
    expect(g.acceptCommission(g.getFieldOrders()[0].id)).toBe(true);
    g.releaseCommission();
    expect(g.getCommissionProgress()).toBeNull();
  });
  it('retains a followed clue across saves and awards each keepsake once', () => {
    for (const c of CURIOS) {
      const g = new GameState();
      g.tutorialCompleted = false;
      expect(g.searchCurios(c.biome, c.steps[0])).toEqual([]);
      g.tutorialCompleted = true;
      g.followCurio(c.id);
      g.searchCurios(c.biome, c.steps[1]);
      expect(g.expedition.curios[c.id]).toBeUndefined();
      g.searchCurios(c.biome, c.steps[0]);
      g.expedition = readExpeditionLog(JSON.parse(JSON.stringify(g.expedition)));
      expect(g.expedition.curios[c.id]).toBe(1);
      expect(g.expedition.followedCurio).toBe(c.id);
      const seals = g.expedition.seals;
      g.searchCurios(c.biome, c.steps[1]);
      expect(g.expedition.curios[c.id]).toBe(2);
      expect(g.expedition.followedCurio).toBeNull();
      expect(g.expedition.seals).toBe(seals + 1);
      g.followCurio(c.id);
      expect(g.expedition.followedCurio).toBeNull();
      expect(g.searchCurios(c.biome, c.steps[1])).toEqual([]);
    }
    expect(readExpeditionLog({followedCurio:'foo', curios:{fake:2}}).curios).toEqual({});
  });
  it('keeps recovered treasure through a full bag, stacks supplies and pays gear only once', () => {
    for (const c of CURIOS) {
      const g = new GameState();
      const [item, count] = c.reward;
      expect(g.claimCurioItem(c.id)).toBe(false);
      g.expedition.curios[c.id] = 2;
      g.bagSlots.fill({itemId:'stone', count:1});
      expect(g.claimCurioItem(c.id)).toBe(false);
      g.expedition = readExpeditionLog(JSON.parse(JSON.stringify(g.expedition)));
      g.bagSlots[0] = c.id === 'picnic' ? {itemId:item, count:1} : null;
      const before = g.getItemCount(item);
      expect(g.claimCurioItem(c.id)).toBe(true);
      expect(g.getItemCount(item)).toBe(before + count);
      g.expedition = readExpeditionLog(JSON.parse(JSON.stringify(g.expedition)));
      expect(g.claimCurioItem(c.id)).toBe(false);
    }
  });
  it('awards one seal per biome and charges increasingly expensive kit ranks', () => {
    const g = new GameState();
    expect(g.surveyResource('grass', 'tree')).toBe('sample');
    expect(g.surveyResource('grass', 'obsidian_vein')).toBeNull();
    expect(g.surveyResource('grass', 'berry_bush')).toBe('sample');
    expect(g.surveyResource('grass', 'iron_vein')).toBe('complete');
    expect(g.surveyResource('grass', 'iron_vein')).toBeNull();
    const before = g.getGatherDamage();
    expect(g.upgradeFieldKit('bracers')).toBe(true);
    expect(g.getGatherDamage()).toBe(before + 2);
    expect(g.upgradeFieldKit('bracers')).toBe(false);
    g.expedition.seals = 6;
    expect(g.upgradeFieldKit('bracers')).toBe(true);
    expect(g.upgradeFieldKit('bracers')).toBe(true);
    expect(g.upgradeFieldKit('bracers')).toBe(false);
    expect(g.expedition.seals).toBe(1);
  });
  it('protects ingredients and contract counts when a hand craft cannot fit', () => {
    const game = new GameState();
    game.bagSlots.fill({itemId:'stone', count:1});
    game.bagSlots[0] = {itemId:'berries', count:15};
    expect(game.craftRecipe('build_crop_berries')).toBe(false);
    expect(game.inventory.berries).toBe(15);
    expect(game.stats.itemsCrafted).toBe(0);
    game.bagSlots[0].count = 6;
    expect(game.craftRecipe('build_crop_berries')).toBe(true);
    expect(game.stats.itemsCrafted).toBe(1);
  });
  it('holds a dungeon reward for a full bag and permits one claim after making space', () => {
    const g = new GameState();
    g.clearedDungeons.add('skull_crypt');
    g.bagSlots.fill({itemId: 'stone', count: 1});
    expect(g.claimDungeonRelic('fire_rod')).toBe(false);
    expect(g.claimDungeonRelic('necro_rod')).toBe(false);
    expect(g.getUnclaimedRelics()).toEqual(['necro_rod']);
    g.bagSlots[0] = null;
    expect(g.claimDungeonRelic('necro_rod')).toBe(true);
    expect(g.claimDungeonRelic('necro_rod')).toBe(false);
    expect(g.getUnclaimedRelics()).toEqual([]);
  });
  it('recovers from partial or invalid expedition saves', () => {
    expect(readExpeditionLog({ seals: -4, completed: NaN }).seals).toBe(0);
    expect(readExpeditionLog({ active: { orderId:'missing', day:1, tier:1, startingCount:0 } }).active).toBeNull();
  });
  it('uses skill critical damage and resolves companion critical hits exactly once', () => {
    const g = new GameState();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      expect(g.getHeroHit(100, 1, false, false)).toEqual({ crit:false, damage:100 });
      expect(g.getHeroHit(100, 1, false, true)).toEqual({ crit:true, damage:165 });
      g.unlockedSkills.add('fam_sw_t7');
      expect(g.getHeroHit(100, 1, false, true).damage).toBe(185);
      expect(g.getHeroHit(100, 1, true, false, false).damage).toBe(100);
    } finally { vi.restoreAllMocks(); }
  });
  it('applies Godslayer only to bosses and eligible Spire enemies after purchase', () => {
    const g = new GameState();
    expect(g.getGodslayerMultiplier(true, 60)).toBe(1);
    g.unlockedSkills.add('magic_godslayer');
    expect(g.getGodslayerMultiplier(true)).toBe(1.35);
    expect(g.getGodslayerMultiplier(false, 29)).toBe(1);
    expect(g.getGodslayerMultiplier(false, 30)).toBe(1.35);
    expect(g.getGodslayerMultiplier(true, 60)).toBe(1.35);
  });
  it('generates different repeatable coastlines for new worlds', () => {
    expect(generateIslandMask(2,2,12)).toEqual(generateIslandMask(2,2,12));
    expect(generateIslandMask(2,2,12).land).not.toEqual(generateIslandMask(2,2,13).land);
  });
});
