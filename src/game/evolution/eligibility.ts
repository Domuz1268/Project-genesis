import type {
  CellPartId,
  EligibilityCheckItem,
  EvolutionEligibilityResult,
  FeedingProgress,
  LineageId,
  OrganismFormId,
  PopulationSlotState,
} from '../types';
import { CELL_PARTS, resolveActiveDiet } from './cellParts';
import { GENETIC_TRAITS, ORGANISM_DEFINITIONS } from './definitions';

export function computeEffectiveStats(
  formId: OrganismFormId,
  traitIds: string[],
  cellParts: CellPartId[] = []
) {
  const def = ORGANISM_DEFINITIONS[formId];
  let maxHealth = def.baseStats.maxHealth;
  let maxEnergy = def.baseStats.maxEnergy;
  let speedMult = 1.0;
  let turnRateBonus = 0;
  let swimEfficiencyMult = 1.0;
  let hungerRateMult = 1.0;
  let attackDamage = def.baseStats.attackDamage;
  let photosynthesisRate = def.lineage === 'plant' || def.diet === 'photosynthetic' ? 2.4 : 0;
  let gatherYieldBonus = 0;
  let coldVulnerability = 0;
  let glideLift = 1.0;
  let armorReduction = def.armorReduction;
  let herbivoreYieldMult = 1.0;
  let carnivoreYieldMult = 1.0;
  let chemoYieldMult = 1.0;
  let visionRangeBonus = 0;

  for (const tid of traitIds) {
    const trait = GENETIC_TRAITS.find((t) => t.id === tid);
    if (!trait) continue;
    if (trait.modifiers.maxHealthDelta) maxHealth += trait.modifiers.maxHealthDelta;
    if (trait.modifiers.maxEnergyDelta) maxEnergy += trait.modifiers.maxEnergyDelta;
    if (trait.modifiers.speedMult) speedMult += trait.modifiers.speedMult;
    if (trait.modifiers.swimEfficiency) swimEfficiencyMult += trait.modifiers.swimEfficiency;
    if (trait.modifiers.hungerRateMult) hungerRateMult += trait.modifiers.hungerRateMult;
    if (trait.modifiers.attackDamageDelta) attackDamage += trait.modifiers.attackDamageDelta;
    if (trait.modifiers.photosynthesisRate) photosynthesisRate += trait.modifiers.photosynthesisRate;
    if (trait.modifiers.gatherYieldBonus) gatherYieldBonus += trait.modifiers.gatherYieldBonus;
    if (trait.modifiers.coldVulnerability) coldVulnerability += trait.modifiers.coldVulnerability;
    if (trait.modifiers.glideLift) glideLift += trait.modifiers.glideLift;
    if (trait.modifiers.armorBonus) armorReduction += trait.modifiers.armorBonus;
  }

  for (const pid of cellParts) {
    const part = CELL_PARTS[pid];
    if (!part) continue;
    if (part.modifiers.maxHealthDelta) maxHealth += part.modifiers.maxHealthDelta;
    if (part.modifiers.maxEnergyDelta) maxEnergy += part.modifiers.maxEnergyDelta;
    if (part.modifiers.speedMult) speedMult += part.modifiers.speedMult;
    if (part.modifiers.turnRateBonus) turnRateBonus += part.modifiers.turnRateBonus;
    if (part.modifiers.swimEfficiency) swimEfficiencyMult += part.modifiers.swimEfficiency;
    if (part.modifiers.attackDamageDelta) attackDamage += part.modifiers.attackDamageDelta;
    if (part.modifiers.armorBonus) armorReduction += part.modifiers.armorBonus;
    if (part.modifiers.herbivoreYieldMult) herbivoreYieldMult += part.modifiers.herbivoreYieldMult;
    if (part.modifiers.carnivoreYieldMult) carnivoreYieldMult += part.modifiers.carnivoreYieldMult;
    if (part.modifiers.chemoYieldMult) chemoYieldMult += part.modifiers.chemoYieldMult;
    if (part.modifiers.photosynthesisRate) photosynthesisRate += part.modifiers.photosynthesisRate;
    if (part.modifiers.visionRangeBonus) visionRangeBonus += part.modifiers.visionRangeBonus;
  }

  const activeDiet = resolveActiveDiet(def.diet, cellParts);

  return {
    maxHealth: Math.max(25, Math.round(maxHealth)),
    maxEnergy: Math.max(40, Math.round(maxEnergy)),
    maxHunger: def.baseStats.maxHunger,
    baseSpeed: Math.max(4, def.baseStats.baseSpeed * Math.max(0.55, speedMult)),
    turnRateMult: Math.max(0.65, 1 + turnRateBonus),
    dashCost: Math.max(5, Math.round(def.baseStats.dashCost * Math.max(0.45, swimEfficiencyMult))),
    swimEnergyMult: Math.max(0.45, swimEfficiencyMult),
    hungerDrainPerSec: Math.max(0.2, def.baseStats.hungerDrainPerSec * Math.max(0.5, hungerRateMult)),
    energyDrainPerSec: def.baseStats.energyDrainPerSec,
    attackDamage: def.canAttack ? Math.max(4, Math.round(attackDamage)) : 0,
    photosynthesisRate,
    gatherYieldBonus,
    coldVulnerability,
    glideLift,
    armorReduction: Math.min(0.75, Math.max(0, armorReduction)),
    maxFlightHeight: def.maxFlightHeight,
    herbivoreYieldMult: Math.max(0.4, herbivoreYieldMult),
    carnivoreYieldMult: Math.max(0.4, carnivoreYieldMult),
    chemoYieldMult: Math.max(0.4, chemoYieldMult),
    visionRangeBonus: Math.max(0, visionRangeBonus),
    activeDiet,
  };
}

export function computeDynamicPopulationCapacities(
  serverPlayerCount: number,
  currentOccupied: Partial<Record<OrganismFormId, number>> = {}
): Record<OrganismFormId, PopulationSlotState> {
  const effectivePop = Math.max(12, serverPlayerCount);
  const result = {} as Record<OrganismFormId, PopulationSlotState>;

  for (const formId of Object.keys(ORGANISM_DEFINITIONS) as OrganismFormId[]) {
    const def = ORGANISM_DEFINITIONS[formId];
    const capacity = Math.max(2, Math.round(effectivePop * def.ecologicalWeight));
    const occupied = Math.min(capacity, Math.max(0, currentOccupied[formId] ?? 0));
    result[formId] = { formId, occupied, capacity };
  }

  return result;
}

export function evaluateEvolutionEligibility(params: {
  currentForm: OrganismFormId;
  targetForm: OrganismFormId;
  dna: number;
  biomass: number;
  feeding?: Partial<FeedingProgress>;
  creaturesDefeated?: number;
  cellParts?: CellPartId[];
  playerY?: number;
  population: Record<OrganismFormId, PopulationSlotState>;
}): EvolutionEligibilityResult {
  const {
    currentForm,
    targetForm,
    dna,
    biomass,
    feeding = {},
    creaturesDefeated = 0,
    cellParts = [],
    playerY,
    population,
  } = params;

  const currentDef = ORGANISM_DEFINITIONS[currentForm];
  const targetDef = ORGANISM_DEFINITIONS[targetForm];
  const checks: EligibilityCheckItem[] = [];

  if (currentForm === targetForm) {
    return { ok: false, reason: 'Already in this evolutionary form.', readinessPct: 100, checks: [] };
  }

  const lineageCompatible =
    currentDef.lineage === 'undecided' ||
    targetDef.lineage === 'undecided' ||
    currentDef.lineage === targetDef.lineage ||
    (currentForm === 'land_amniote' && targetDef.lineage === 'human');

  if (!lineageCompatible) {
    return {
      ok: false,
      reason: `Locked to ${currentDef.lineage} lineage.`,
      readinessPct: 0,
      checks: [
        {
          id: 'lineage',
          label: `Compatible ${currentDef.lineage} lineage`,
          met: false,
          current: 0,
          required: 1,
        },
      ],
    };
  }

  const hasPrereqForm = targetDef.prerequisiteForms.includes(currentForm);
  checks.push({
    id: 'prereq',
    label:
      targetDef.prerequisiteForms.length > 0
        ? `Evolve from ${targetDef.prerequisiteForms.map((f) => ORGANISM_DEFINITIONS[f].stageCode).join(' or ')}`
        : 'Starting Form',
    met: hasPrereqForm,
    current: hasPrereqForm ? 1 : 0,
    required: 1,
  });

  const req = targetDef.requirements;
  checks.push({
    id: 'dna',
    label: 'DNA Points',
    met: dna >= req.dna,
    current: Math.floor(dna),
    required: req.dna,
    unit: 'DNA',
  });

  if (req.minBiomass > 0) {
    checks.push({
      id: 'biomass',
      label: 'Body Growth (Eat Food)',
      met: biomass >= req.minBiomass,
      current: Math.floor(biomass),
      required: req.minBiomass,
      unit: 'Size',
    });
  }

  const totalFood =
    (feeding.plantCellsEaten ?? 0) +
    (feeding.meatChunksEaten ?? 0) +
    (feeding.mineralsAbsorbed ?? 0) +
    (feeding.dnaOrbsCollected ?? 0);

  if (req.minTotalFood && req.minTotalFood > 0) {
    checks.push({
      id: 'food',
      label: 'Any Food Eaten',
      met: totalFood >= req.minTotalFood,
      current: totalFood,
      required: req.minTotalFood,
    });
  }

  if (req.minPlantCells && req.minPlantCells > 0) {
    const eaten = feeding.plantCellsEaten ?? 0;
    checks.push({
      id: 'plant_cells',
      label: 'Green Plant Cells Eaten',
      met: eaten >= req.minPlantCells,
      current: eaten,
      required: req.minPlantCells,
    });
  }

  if (req.minMeatChunks && req.minMeatChunks > 0) {
    const meat = feeding.meatChunksEaten ?? 0;
    checks.push({
      id: 'meat_chunks',
      label: 'Red Meat Chunks Eaten',
      met: meat >= req.minMeatChunks,
      current: meat,
      required: req.minMeatChunks,
    });
  }

  if (req.minDefeats && req.minDefeats > 0) {
    checks.push({
      id: 'defeats',
      label: 'Creatures Defeated',
      met: creaturesDefeated >= req.minDefeats,
      current: creaturesDefeated,
      required: req.minDefeats,
    });
  }

  if (req.minCellParts && req.minCellParts > 0) {
    checks.push({
      id: 'parts',
      label: 'Cell Parts Added [K]',
      met: cellParts.length >= req.minCellParts,
      current: cellParts.length,
      required: req.minCellParts,
    });
  }

  if (req.requiredPartCategories && req.requiredPartCategories.length > 0) {
    for (const cat of req.requiredPartCategories) {
      const hasCat = cellParts.some((pid) => CELL_PARTS[pid]?.category === cat);
      checks.push({
        id: `part_${cat}`,
        label: `Add an ${cat.toUpperCase()} part in [K]`,
        met: hasCat,
        current: hasCat ? 1 : 0,
        required: 1,
      });
    }
  }

  if (req.requireShallowOrLand && playerY !== undefined) {
    const shallowOk = playerY <= 160 && playerY >= -7.5;
    checks.push({
      id: 'habitat',
      label: 'Swim to Shallow Coast or Beach',
      met: shallowOk,
      current: shallowOk ? 1 : 0,
      required: 1,
    });
  }

  const slot = population[targetForm];
  const hasSlot = !slot || slot.occupied < slot.capacity;
  checks.push({
    id: 'population',
    label: 'Open Species Slot',
    met: hasSlot,
    current: slot ? Math.max(0, slot.capacity - slot.occupied) : 1,
    required: 1,
  });

  const ratios = checks.map((c) => Math.min(1, c.current / Math.max(1, c.required)));
  const readinessPct = Math.round((ratios.reduce((a, b) => a + b, 0) / Math.max(1, ratios.length)) * 100);

  const firstUnmet = checks.find((c) => !c.met);
  if (firstUnmet) {
    let reason: string;
    if (firstUnmet.id === 'prereq') {
      reason = `Unlock ${targetDef.prerequisiteForms.map((f) => ORGANISM_DEFINITIONS[f].stageCode).join(' or ')} first`;
    } else if (firstUnmet.id === 'population') reason = 'Ecological population capacity reached.';
    else if (firstUnmet.id === 'dna') reason = `Need ${req.dna} DNA (${Math.floor(dna)}/${req.dna}).`;
    else reason = `Need ${firstUnmet.label} (${firstUnmet.current}/${firstUnmet.required}).`;
    return { ok: false, reason, readinessPct, checks };
  }

  return { ok: true, readinessPct: 100, checks };
}

export function canEvolveInto(params: {
  currentForm: OrganismFormId;
  targetForm: OrganismFormId;
  dna: number;
  biomass?: number;
  feeding?: Partial<FeedingProgress>;
  creaturesDefeated?: number;
  cellParts?: CellPartId[];
  playerY?: number;
  population: Record<OrganismFormId, PopulationSlotState>;
}): { ok: boolean; reason?: string } {
  const targetDef = ORGANISM_DEFINITIONS[params.targetForm];
  const res = evaluateEvolutionEligibility({
    ...params,
    biomass: params.biomass ?? targetDef.requirements.minBiomass,
    feeding:
      params.feeding ?? {
        plantCellsEaten: targetDef.requirements.minPlantCells ?? 99,
        meatChunksEaten: targetDef.requirements.minMeatChunks ?? 99,
        mineralsAbsorbed: targetDef.requirements.minTotalFood ?? 99,
        dnaOrbsCollected: 0,
      },
    creaturesDefeated: params.creaturesDefeated ?? targetDef.requirements.minDefeats ?? 99,
    cellParts:
      params.cellParts ??
      ['mouth_filter', 'eye_ocellus', 'flagellum_single', 'org_nucleus'],
  });
  return { ok: res.ok, reason: res.reason };
}

export function resolveLineageInheritanceOnDeath(params: {
  formId: OrganismFormId;
  lineage: LineageId;
  generation: number;
  traits: string[];
  cellParts?: CellPartId[];
  population: Record<OrganismFormId, PopulationSlotState>;
}): {
  respawnFormId: OrganismFormId;
  nextGeneration: number;
  inheritedTraits: string[];
  inheritedCellParts: CellPartId[];
  populationAfterDeath: Record<OrganismFormId, PopulationSlotState>;
} {
  const { formId, generation, traits, cellParts = [], population } = params;
  const populationAfterDeath = {} as Record<OrganismFormId, PopulationSlotState>;
  for (const key of Object.keys(population) as OrganismFormId[]) {
    populationAfterDeath[key] = { ...population[key] };
  }
  return {
    respawnFormId: formId,
    nextGeneration: generation + 1,
    inheritedTraits: [...traits],
    inheritedCellParts: [...cellParts],
    populationAfterDeath,
  };
}

export function computeMatingCallReadiness(dna: number, cellParts: CellPartId[], era: number): boolean {
  if (era <= 4) {
    // Ready once player can afford at least one unowned part for their era
    const minUnownedCost = Object.values(CELL_PARTS)
      .filter((p) => p.minEra <= era && !cellParts.includes(p.id))
      .reduce((min, p) => Math.min(min, p.dnaCost), Infinity);
    return dna >= Math.min(12, minUnownedCost);
  }
  return dna >= 16;
}
