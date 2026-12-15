import { CURIOS } from './curios';

/** Field commissions use lifetime counters so only work done after acceptance counts. */
export type FieldMetric = 'resourcesGathered' | 'fishCaught' | 'itemsCrafted' | 'totalKills' | 'structuresBuilt';
export type KitId = 'satchel' | 'canteen' | 'bracers';

export interface FieldOrder {
  id: string;
  title: string;
  patron: string;
  icon: string;
  metric: FieldMetric;
  action: string;
  goal: number;
  coins: number;
  xp: number;
}

const orders = [
  { id: 'timber', title: 'Supplies for the jetty', patron: 'Dock crew', icon: 'wood', metric: 'resourcesGathered', action: 'Harvest resource nodes', goal: 5 },
  { id: 'samples', title: "Surveyor's samples", patron: 'Cartographers', icon: 'stone', metric: 'resourcesGathered', action: 'Harvest resource nodes', goal: 7 },
  { id: 'provisions', title: 'The smokehouse order', patron: 'Harbor kitchen', icon: 'compass', metric: 'fishCaught', action: 'Catch fish', goal: 2 },
  { id: 'workshop', title: 'Workshop requisition', patron: "Artisans' guild", icon: 'craft', metric: 'itemsCrafted', action: 'Finish crafts', goal: 2 },
  { id: 'outpost', title: 'Outpost foundations', patron: 'Island settlers', icon: 'map', metric: 'structuresBuilt', action: 'Place structures', goal: 1 },
  { id: 'patrol', title: 'Trail patrol', patron: 'Island wardens', icon: 'sword', metric: 'totalKills', action: 'Defeat monsters', goal: 2 },
  { id: 'escort', title: 'Clear the trade route', patron: 'Merchant fleet', icon: 'sword', metric: 'totalKills', action: 'Defeat monsters', goal: 3 },
] as const;

export interface Commission {
  orderId: string;
  day: number;
  tier: number;
  startingCount: number;
}

export interface ExpeditionLog {
  curios: Partial<Record<string, 1 | 2>>;
  followedCurio: string | null;
  claimedCurioItems: string[];
  active: Commission | null;
  lastPaidDay: number;
  completed: number;
  seals: number;
  kit: Record<KitId, number>;
}

export const FIELD_KIT = [
  { id: 'satchel', name: "Collector's clasp", icon: 'gem', effect: '+8 pickup radius per rank' },
  { id: 'canteen', name: 'Trail canteen', icon: 'energy', effect: '+8 maximum energy per rank' },
  { id: 'bracers', name: 'Work gloves', icon: 'wood', effect: '+2 gathering power per rank' },
] as const;
export const MAX_KIT_RANK = 3;
export const kitPrice = (rank: number): number => rank + 1;

export function newExpeditionLog(): ExpeditionLog {
  return { curios: {}, followedCurio: null, claimedCurioItems: [], active: null, lastPaidDay: 0, completed: 0, seals: 0, kit: { satchel: 0, canteen: 0, bracers: 0 } };
}

export function fieldOrder(id: string, tier: number): FieldOrder | undefined {
  const base = orders.find((o) => o.id === id);
  if (!base) return undefined;
  const goal = Math.ceil(base.goal * (1 + (tier - 1) * 0.32));
  return { ...base, goal, coins: 20 + tier * 12, xp: 30 + tier * 22 };
}

export function dailyOrders(seed: number, day: number, tier: number): FieldOrder[] {
  // A seeded offset per world, then a daily rotation within each trade.
  const pools = [['timber', 'samples'], ['workshop', 'provisions', 'outpost'], ['patrol', 'escort']];
  return pools.map((pool, i) => {
    const offset = (seed >>> (i * 6)) + day - 1;
    return fieldOrder(pool[offset % pool.length], tier)!;
  });
}

function natural(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

export function readExpeditionLog(raw?: Partial<ExpeditionLog> | null): ExpeditionLog {
  const log = newExpeditionLog();
  if (!raw) return log;
  log.completed = natural(raw.completed);
  log.lastPaidDay = natural(raw.lastPaidDay);
  log.seals = natural(raw.seals);
  for (const { id } of FIELD_KIT) log.kit[id] = Math.min(MAX_KIT_RANK, natural(raw.kit?.[id]));
  for (const { id } of CURIOS) {
    const stage = raw.curios?.[id];
    if (stage === 1 || stage === 2) log.curios[id] = stage;
    if (stage === 2 && Array.isArray(raw.claimedCurioItems) && raw.claimedCurioItems.includes(id)) log.claimedCurioItems.push(id);
    if (raw.followedCurio === id && stage !== 2) log.followedCurio = id;
  }
  const a = raw.active;
  if (a && natural(a.day) > log.lastPaidDay && natural(a.tier) >= 1 && a.tier <= 8 && fieldOrder(a.orderId, a.tier)) {
    log.active = { orderId: a.orderId, day: a.day, tier: a.tier, startingCount: natural(a.startingCount) };
  }
  return log;
}
