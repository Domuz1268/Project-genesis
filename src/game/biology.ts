export * from './evolution/cellParts';
export * from './evolution/definitions';
export * from './evolution/eligibility';
export * from './evolution/treeLayout';

import { ORGANISM_DEFINITIONS } from './evolution/definitions';
import { computeEffectiveStats } from './evolution/eligibility';
import type {
  BiomeId,
  BiomeTelemetryRow,
  CellPartId,
  CraftingRecipe,
  InventoryCounts,
  OrganismFormId,
  SurvivalVitals,
} from './types';

export function canAffordRecipe(inventory: InventoryCounts, recipe: CraftingRecipe): boolean {
  for (const [k, amount] of Object.entries(recipe.costs)) {
    const key = k as keyof InventoryCounts;
    if ((inventory[key] ?? 0) < (amount ?? 0)) {
      return false;
    }
  }
  return true;
}

export function deductRecipeCost(inventory: InventoryCounts, recipe: CraftingRecipe): InventoryCounts {
  const next = { ...inventory };
  for (const [k, amount] of Object.entries(recipe.costs)) {
    const key = k as keyof InventoryCounts;
    next[key] = Math.max(0, (next[key] ?? 0) - (amount ?? 0));
  }
  return next;
}

export function classifyBiome(y: number, radialDistance: number): { id: BiomeId; label: string } {
  if (y > 160) return { id: 'petri_dish', label: 'Primordial Soup Microcosm' };
  if (y < -15) return { id: 'abyssal_trench', label: 'Abyssal Trench' };
  if (y < -2.2) return { id: 'coral_reef', label: 'Sunlit Coral Reef' };
  if (y < 0.25) return { id: 'coastal_shallows', label: 'Continental Shallows' };
  if (y < 4.8 || (radialDistance > 142 && y < 7.4)) return { id: 'tropical_beach', label: 'Coastal Shore & Wetlands' };
  if (y < 24) return { id: 'dense_jungle', label: 'Continental Jungle' };
  return { id: 'volcanic_peak', label: 'Volcanic Caldera' };
}

const BIOME_ORDER: Array<{ id: BiomeId; label: string; shortLabel: string }> = [
  { id: 'petri_dish', label: 'Primordial Soup Microcosm', shortLabel: 'Soup' },
  { id: 'abyssal_trench', label: 'Abyssal Trench', shortLabel: 'Trench' },
  { id: 'coral_reef', label: 'Sunlit Coral Reef', shortLabel: 'Reef' },
  { id: 'coastal_shallows', label: 'Continental Shallows', shortLabel: 'Shallows' },
  { id: 'tropical_beach', label: 'Coastal Shore & Wetlands', shortLabel: 'Shore' },
  { id: 'dense_jungle', label: 'Continental Jungle', shortLabel: 'Jungle' },
  { id: 'volcanic_peak', label: 'Volcanic Caldera', shortLabel: 'Caldera' },
];

export function aggregateBiomeTelemetry(params: {
  actors: Array<{ y: number; radialDistance: number; active: boolean }>;
  nutrients: Array<{ y: number; radialDistance: number; active: boolean; isResource: boolean }>;
  player?: { y: number; radialDistance: number };
  onlyActiveBiomes?: boolean;
}): BiomeTelemetryRow[] {
  const map = new Map<BiomeId, BiomeTelemetryRow>();
  for (const b of BIOME_ORDER) {
    map.set(b.id, {
      biome: b.id,
      label: b.label,
      shortLabel: b.shortLabel,
      populationCount: 0,
      koCount: 0,
      microNutrients: 0,
      landResources: 0,
      totalNutrients: 0,
    });
  }

  let playerBiome: BiomeId | null = null;
  if (params.player) {
    playerBiome = classifyBiome(params.player.y, params.player.radialDistance).id;
    const row = map.get(playerBiome);
    if (row) row.populationCount += 1;
  }

  for (const actor of params.actors) {
    const b = classifyBiome(actor.y, actor.radialDistance).id;
    const row = map.get(b);
    if (!row) continue;
    if (actor.active) {
      row.populationCount += 1;
    } else {
      row.koCount += 1;
    }
  }

  for (const node of params.nutrients) {
    if (!node.active) continue;
    const b = classifyBiome(node.y, node.radialDistance).id;
    const row = map.get(b);
    if (!row) continue;
    if (node.isResource) {
      row.landResources += 1;
    } else {
      row.microNutrients += 1;
    }
    row.totalNutrients = row.microNutrients + row.landResources;
  }

  const rows = BIOME_ORDER.map((b) => map.get(b.id)!);
  if (params.onlyActiveBiomes) {
    return rows.filter(
      (r) => r.populationCount > 0 || r.koCount > 0 || r.totalNutrients > 0 || r.biome === playerBiome
    );
  }
  return rows;
}

export function stepSurvivalVitals(
  vitals: SurvivalVitals,
  params: {
    dt: number;
    formId: OrganismFormId;
    traits: string[];
    cellParts?: CellPartId[];
    isMoving: boolean;
    isSprintingOrDashing: boolean;
    isUnderWater: boolean;
    isRooted: boolean;
    y: number;
    nearCampfire: boolean;
  }
): { vitals: SurvivalVitals; deathReason: string | null } {
  const { dt, formId, traits, cellParts = [], isMoving, isSprintingOrDashing, isUnderWater, isRooted, y, nearCampfire } = params;
  const def = ORGANISM_DEFINITIONS[formId];
  const stats = computeEffectiveStats(formId, traits, cellParts);
  const next: SurvivalVitals = { ...vitals, maxHealth: stats.maxHealth, maxEnergy: stats.maxEnergy, maxHunger: stats.maxHunger };

  const targetTemp =
    y > 160
      ? 26
      : isUnderWater
        ? Math.max(11, 24 + y * 0.45)
        : Math.max(18, 28 - y * 0.25 + (nearCampfire ? 6 : 0));
  next.temperature = next.temperature + (targetTemp - next.temperature) * Math.min(1, dt * 0.6);

  const activityHunger = isSprintingOrDashing ? 1.5 : isMoving ? 1.12 : 1.0;
  const rootHungerMult = isRooted ? 0.35 : 1.0;
  next.hunger = Math.max(0, next.hunger - stats.hungerDrainPerSec * activityHunger * rootHungerMult * dt);

  let energyDelta = -stats.energyDrainPerSec * (isMoving ? 1.05 : 0.35) * stats.swimEnergyMult;
  if (y > 160 || !isUnderWater || y > -10) {
    energyDelta += stats.photosynthesisRate * (isRooted ? 1.85 : 0.85);
  }
  if (isRooted) {
    energyDelta += 3.5;
  } else if (!isSprintingOrDashing && next.hunger > 22) {
    energyDelta += 4.4;
  }
  next.energy = Math.min(next.maxEnergy, Math.max(0, next.energy + energyDelta * dt));

  // Plant lineage passive solar DNA accumulation in sunlit water, microcosm, or land
  if (def.lineage === 'plant' && (y > 160 || y > -12)) {
    next.dna += (isRooted ? 1.25 : 0.68) * dt;
    next.hunger = Math.min(next.maxHunger, next.hunger + 1.45 * dt);
  }

  if (y > 160) {
    next.oxygen = Math.min(100, next.oxygen + 25 * dt);
  } else if (isUnderWater) {
    if (
      def.canLeaveWater &&
      formId !== 'trans_tiktaalik' &&
      formId !== 'trans_amphibian' &&
      def.lineage !== 'plant'
    ) {
      const drain = formId === 'land_amniote' || formId === 'human_mammal' ? 2.8 : 3.8;
      next.oxygen = Math.max(0, next.oxygen - drain * dt);
    } else {
      next.oxygen = Math.min(100, next.oxygen + 18 * dt);
    }
  } else {
    if (!def.canLeaveWater) {
      next.oxygen = Math.max(0, next.oxygen - 22 * dt);
    } else {
      next.oxygen = Math.min(100, next.oxygen + 24 * dt);
    }
  }

  let deathReason: string | null = null;
  if (y < 160 && def.maxDepthMeters != null && -y > def.maxDepthMeters + 1.5) {
    next.health -= 8.5 * dt;
    if (next.health <= 0) deathReason = 'Deep-sea pressure — shallow/land lineage cannot return to the abyss';
  } else if (next.hunger <= 0) {
    next.health -= 4.5 * dt;
    if (next.health <= 0) deathReason = 'Starvation — depleted metabolic reserves';
  } else if (next.oxygen <= 0) {
    next.health -= 9.0 * dt;
    if (next.health <= 0) deathReason = def.canLeaveWater ? 'Hypoxia — prolonged submersion' : 'Desiccation — stranded above water';
  } else if (next.temperature < 14 && stats.coldVulnerability > 0) {
    next.health -= 3.2 * (1 + stats.coldVulnerability) * dt;
    if (next.health <= 0) deathReason = 'Abyssal hypothermia';
  } else if (next.hunger > 55 && next.energy > 30) {
    const healRate = (isRooted ? 3.5 : 0.95) + (nearCampfire ? 3.2 : 0);
    next.health = Math.min(next.maxHealth, next.health + healRate * dt);
  }

  next.health = Math.max(0, Math.min(next.maxHealth, next.health));
  return { vitals: next, deathReason };
}
