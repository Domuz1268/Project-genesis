import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELL_PARTS,
  CRAFTING_RECIPES,
  ORGANISM_DEFINITIONS,
  TREE_NODE_H,
  TREE_NODE_W,
  aggregateBiomeTelemetry,
  applyCellPartSelection,
  buildEvolutionTreeGraph,
  canAffordRecipe,
  canEvolveInto,
  classifyBiome,
  computeDynamicPopulationCapacities,
  computeEffectiveStats,
  computeMatingCallReadiness,
  deductRecipeCost,
  evaluateEvolutionEligibility,
  resolveActiveDiet,
  resolveLineageInheritanceOnDeath,
  stepSurvivalVitals,
} from './biology';
import { computeCameraSteerVector, computeIslandCompass, normalizeAngleDiff } from './steering';
import { CONTINENT_ANCHORS, groundHeightAt } from './terrainMath';
import type { InventoryCounts, SurvivalVitals } from './types';

test('cell editor parts modify organism stats, propulsion, diet, and preserve plant pacifism', () => {
  const base = computeEffectiveStats('microbe_prokaryote', [], []);
  const modified = computeEffectiveStats('microbe_prokaryote', [], [
    'mouth_mandible',
    'flagellum_twin',
    'eye_compound',
    'spike_lateral',
    'org_mitochondria',
  ]);

  assert.equal(modified.activeDiet, 'carnivore');
  assert.ok(modified.baseSpeed > base.baseSpeed, 'Twin flagella boosts swimming speed');
  assert.ok(modified.attackDamage > base.attackDamage, 'Predator mandibles increase bite power');
  assert.ok(modified.armorReduction >= 0.14, 'Lateral spikes grant armor');
  assert.ok(modified.maxEnergy > base.maxEnergy, 'Mitochondria increase max ATP');
  assert.ok(modified.visionRangeBonus > 0.2, 'Compound eyes expand focus range');

  // Slot replacement keeps anatomical category limits clean
  let parts = applyCellPartSelection([], 'mouth_filter');
  parts = applyCellPartSelection(parts, 'mouth_mandible');
  assert.deepEqual(parts, ['mouth_mandible']);
  assert.equal(resolveActiveDiet('chemosynthetic', parts), 'carnivore');

  // Plant lineage never gains attack power even with mandibles or spikes
  const plantStats = computeEffectiveStats('plant_algae', ['predatory_mandibles'], ['mouth_mandible', 'spike_anterior']);
  assert.equal(plantStats.attackDamage, 0, 'Plant lineage cannot attack in any stage');
  assert.equal(ORGANISM_DEFINITIONS.plant_microbe.canAttack, false);
  assert.equal(ORGANISM_DEFINITIONS.plant_angiosperm.canAttack, false);
});

test('multi-factor biological eligibility requires DNA plus growth, feeding, and cell parts', () => {
  const pop = computeDynamicPopulationCapacities(30, {});

  // Having only DNA without biomass, nutrients eaten, or cell parts is NOT enough
  const dnaOnly = evaluateEvolutionEligibility({
    currentForm: 'microbe_prokaryote',
    targetForm: 'microbe_specialized',
    dna: 40,
    biomass: 8,
    feeding: { mineralsAbsorbed: 0, plantCellsEaten: 0, meatChunksEaten: 0, dnaOrbsCollected: 0 },
    cellParts: [],
    population: pop,
  });
  assert.equal(dnaOnly.ok, false);
  assert.ok(dnaOnly.checks.some((c) => c.id === 'biomass' && !c.met));
  assert.ok(dnaOnly.checks.some((c) => c.id === 'parts' && !c.met));

  // Meeting all milestones passes eligibility cleanly
  const ready = evaluateEvolutionEligibility({
    currentForm: 'microbe_prokaryote',
    targetForm: 'microbe_specialized',
    dna: 22,
    biomass: 22,
    feeding: { mineralsAbsorbed: 2, plantCellsEaten: 2, meatChunksEaten: 0, dnaOrbsCollected: 1 },
    cellParts: ['mouth_filter'],
    population: pop,
  });
  assert.equal(ready.ok, true);
  assert.equal(ready.readinessPct, 100);

  // Starting prokaryote must start smaller than a mineral (scale < 0.6)
  assert.ok(ORGANISM_DEFINITIONS.microbe_prokaryote.baseStats.scale <= 0.52);
  assert.equal(computeMatingCallReadiness(12, [], 1), true);
  assert.equal(computeMatingCallReadiness(4, [], 1), false);
});

test('10-era evolution tree enforces realistic progression through microbes, plankton, eukaryotes, fish, tiktaalik, and terminal crowns', () => {
  const pop = computeDynamicPopulationCapacities(30, {});

  // Era 1 -> Era 2 -> Era 3 -> Era 4 -> Era 5 -> Era 6 -> Era 7 -> Era 8 -> Era 9 -> Era 10
  assert.equal(canEvolveInto({ currentForm: 'microbe_prokaryote', targetForm: 'microbe_specialized', dna: 20, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'microbe_prokaryote', targetForm: 'fish_jawed', dna: 999, population: pop }).ok, false);
  assert.equal(canEvolveInto({ currentForm: 'microbe_specialized', targetForm: 'microbe_photo', dna: 35, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'microbe_photo', targetForm: 'plankton_micro', dna: 50, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plankton_micro', targetForm: 'plankton_colonial', dna: 65, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plankton_colonial', targetForm: 'plankton_sensory', dna: 85, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plankton_sensory', targetForm: 'eukaryote_colonial', dna: 105, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'eukaryote_colonial', targetForm: 'multi_simple', dna: 130, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'multi_simple', targetForm: 'multi_softbody', dna: 160, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'multi_softbody', targetForm: 'animal_chordate', dna: 190, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'animal_chordate', targetForm: 'fish_jawless', dna: 225, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'fish_jawless', targetForm: 'fish_jawed', dna: 260, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'fish_jawed', targetForm: 'trans_lobe_fish', dna: 295, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'trans_lobe_fish', targetForm: 'trans_tiktaalik', dna: 335, population: pop }).ok, true);
  assert.equal(ORGANISM_DEFINITIONS.trans_tiktaalik.maxDepthMeters, 7.5);
  assert.equal(canEvolveInto({ currentForm: 'trans_tiktaalik', targetForm: 'trans_amphibian', dna: 380, playerY: -2, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'trans_amphibian', targetForm: 'land_amniote', dna: 430, population: pop }).ok, true);

  // Land Amniote branches to Reptile/Dinosaur/Bear, Feathered Bird/Raptor, OR Human Mammal->Primate->Hominid->Sapiens
  assert.equal(canEvolveInto({ currentForm: 'land_amniote', targetForm: 'beast_reptile', dna: 490, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'land_amniote', targetForm: 'beast_bird', dna: 490, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'beast_reptile', targetForm: 'beast_dinosaur', dna: 570, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'beast_reptile', targetForm: 'beast_bear', dna: 570, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'beast_bird', targetForm: 'beast_raptor', dna: 570, population: pop }).ok, true);

  assert.equal(canEvolveInto({ currentForm: 'land_amniote', targetForm: 'human_mammal', dna: 480, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'human_mammal', targetForm: 'human_primate', dna: 550, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'human_primate', targetForm: 'human_hominid', dna: 630, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'human_hominid', targetForm: 'human_sapiens', dna: 720, population: pop }).ok, true);

  // Plant chain P1 -> P8 and strict lineage isolation
  assert.equal(canEvolveInto({ currentForm: 'microbe_photo', targetForm: 'plant_microbe', dna: 30, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_microbe', targetForm: 'plant_colonial', dna: 60, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_colonial', targetForm: 'plant_algae', dna: 95, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_algae', targetForm: 'plant_kelp', dna: 140, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_kelp', targetForm: 'plant_moss', dna: 195, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_moss', targetForm: 'plant_fern', dna: 260, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_fern', targetForm: 'plant_gymnosperm', dna: 335, population: pop }).ok, true);
  assert.equal(canEvolveInto({ currentForm: 'plant_gymnosperm', targetForm: 'plant_angiosperm', dna: 425, population: pop }).ok, true);

  const crossLock = canEvolveInto({
    currentForm: 'plant_algae',
    targetForm: 'fish_jawed',
    dna: 500,
    population: pop,
  });
  assert.equal(crossLock.ok, false);
  assert.match(crossLock.reason ?? '', /Locked to plant lineage/i);
});

test('dynamic population capacities and death inheritance preserve genome, cell parts, and slots', () => {
  const pop = computeDynamicPopulationCapacities(24, { human_sapiens: 4, beast_dinosaur: 3 });
  assert.ok(pop.microbe_prokaryote.capacity > pop.human_sapiens.capacity);

  const blocked = canEvolveInto({
    currentForm: 'human_hominid',
    targetForm: 'human_sapiens',
    dna: 800,
    population: pop,
  });
  assert.equal(blocked.ok, false);
  assert.match(blocked.reason ?? '', /capacity/i);

  const inherited = resolveLineageInheritanceOnDeath({
    formId: 'beast_dinosaur',
    lineage: 'animal',
    generation: 1,
    traits: ['predatory_mandibles'],
    cellParts: ['mouth_mandible', 'eye_compound'],
    population: pop,
  });
  assert.equal(inherited.respawnFormId, 'beast_dinosaur');
  assert.equal(inherited.nextGeneration, 2);
  assert.deepEqual(inherited.inheritedTraits, ['predatory_mandibles']);
  assert.deepEqual(inherited.inheritedCellParts, ['mouth_mandible', 'eye_compound']);
  assert.equal(inherited.populationAfterDeath.beast_dinosaur.occupied, 3);
});

test('crafting checks and deducts extended inventory costs cleanly', () => {
  const axe = CRAFTING_RECIPES.find((r) => r.id === 'basalt_axe')!;
  const poorInv: InventoryCounts = {
    driftwood: 1,
    flint: 1,
    kelpFiber: 0,
    tropicalFruit: 0,
    basaltStone: 1,
    amberResin: 0,
  };
  assert.equal(canAffordRecipe(poorInv, axe), false);

  const richInv: InventoryCounts = {
    driftwood: 3,
    flint: 2,
    kelpFiber: 2,
    tropicalFruit: 1,
    basaltStone: 3,
    amberResin: 2,
  };
  assert.equal(canAffordRecipe(richInv, axe), true);
  const after = deductRecipeCost(richInv, axe);
  assert.equal(after.driftwood, 1);
  assert.equal(after.basaltStone, 1);
  assert.equal(after.amberResin, 1);
});

test('survival vitals enforce deep-sea restriction for tiktaalik and desiccation for fish above water', () => {
  const vitals: SurvivalVitals = {
    health: 60,
    maxHealth: 315,
    energy: 80,
    maxEnergy: 215,
    hunger: 90,
    maxHunger: 165,
    oxygen: 100,
    temperature: 22,
    dna: 10,
    biomass: 25,
  };

  const deepRes = stepSurvivalVitals(vitals, {
    dt: 2.0,
    formId: 'trans_tiktaalik',
    traits: [],
    isMoving: true,
    isSprintingOrDashing: false,
    isUnderWater: true,
    isRooted: false,
    y: -14,
    nearCampfire: false,
  });
  assert.ok(deepRes.vitals.health < 60, 'Deep sea pressure damages tiktaalik below maxDepthMeters');

  const dryRes = stepSurvivalVitals({ ...vitals, oxygen: 10 }, {
    dt: 2.0,
    formId: 'fish_jawed',
    traits: [],
    isMoving: true,
    isSprintingOrDashing: false,
    isUnderWater: false,
    isRooted: false,
    y: 2,
    nearCampfire: false,
  });
  assert.equal(dryRes.vitals.oxygen, 0);
  assert.ok(dryRes.vitals.health < 60);
});

test('multi-continent terrain heights, biome classification, and telemetry aggregation work accurately', () => {
  assert.ok(groundHeightAt(CONTINENT_ANCHORS.centralVolcanic.x, CONTINENT_ANCHORS.centralVolcanic.z) > 25);
  assert.ok(groundHeightAt(CONTINENT_ANCHORS.westernJungle.x, CONTINENT_ANCHORS.westernJungle.z) > 18);
  assert.ok(groundHeightAt(CONTINENT_ANCHORS.easternBasalt.x, CONTINENT_ANCHORS.easternBasalt.z) > 18);
  assert.ok(groundHeightAt(CONTINENT_ANCHORS.coralEmergence.x, CONTINENT_ANCHORS.coralEmergence.z) < -2.2);
  assert.ok(groundHeightAt(CONTINENT_ANCHORS.abyssalTrench.x, CONTINENT_ANCHORS.abyssalTrench.z) < -18);

  assert.equal(classifyBiome(210, 4).id, 'petri_dish');
  assert.equal(classifyBiome(-20, 195).id, 'abyssal_trench');
  assert.equal(classifyBiome(-8, 155).id, 'coral_reef');
  assert.equal(classifyBiome(1.8, 120).id, 'tropical_beach');
  assert.equal(classifyBiome(35, 18).id, 'volcanic_peak');

  const rows = aggregateBiomeTelemetry({
    player: { y: 210, radialDistance: 2 },
    actors: [
      { y: 210.5, radialDistance: 5, active: true },
      { y: 210.5, radialDistance: 7, active: false },
      { y: -8, radialDistance: 155, active: true },
    ],
    nutrients: [
      { y: 210.5, radialDistance: 4, active: true, isResource: false },
      { y: 210.5, radialDistance: 6, active: false, isResource: false },
      { y: 2.1, radialDistance: 108, active: true, isResource: true },
    ],
    onlyActiveBiomes: true,
  });

  const petri = rows.find((r) => r.biome === 'petri_dish');
  assert.ok(petri);
  assert.equal(petri.populationCount, 2);
  assert.equal(petri.koCount, 1);
  assert.equal(petri.microNutrients, 1);
  assert.equal(rows.find((r) => r.biome === 'volcanic_peak'), undefined);
  assert.ok(CELL_PARTS.mouth_mandible.dnaCost > 0);
});

test('camera-relative underwater steering aligns forward movement with camera pitch without yaw drift', () => {
  const dive = computeCameraSteerVector({
    cameraYaw: 0,
    cameraPitch: 0.5,
    moveForward: 1,
    moveRight: 0,
    moveUp: 0,
    isUnderWater: true,
  });
  assert.ok(dive.z < 0);
  assert.ok(dive.y < 0);

  const strafeRight = computeCameraSteerVector({
    cameraYaw: 0,
    cameraPitch: 0.4,
    moveForward: 0,
    moveRight: 1,
    moveUp: 0,
    isUnderWater: true,
  });
  assert.ok(strafeRight.x > 0.99);
  assert.equal(strafeRight.y, 0);

  const diff = normalizeAngleDiff(-Math.PI + 0.1, Math.PI - 0.1);
  assert.ok(Math.abs(diff - 0.2) < 1e-6);

  const northFromSouth = computeIslandCompass(0, 175);
  assert.equal(northFromSouth.label, 'N');
  assert.ok(northFromSouth.distanceMeters > 40);
});

test('evolutionary tree graph places all 40 organisms cleanly without overlap and marks unlocked vs locked paths', () => {
  const pop = computeDynamicPopulationCapacities(30, {});
  const graph = buildEvolutionTreeGraph({
    currentForm: 'trans_tiktaalik',
    dna: 400,
    biomass: 450,
    feeding: { plantCellsEaten: 30, meatChunksEaten: 30, mineralsAbsorbed: 10, dnaOrbsCollected: 5 },
    creaturesDefeated: 4,
    cellParts: ['mouth_mandible', 'eye_compound', 'flagellum_twin', 'org_nucleus'],
    playerY: -2,
    population: pop,
  });

  assert.equal(graph.nodes.length, 40);
  // Check zero rectangle overlaps
  for (let i = 0; i < graph.nodes.length; i++) {
    for (let j = i + 1; j < graph.nodes.length; j++) {
      const a = graph.nodes[i];
      const b = graph.nodes[j];
      const overlapX = a.x < b.x + TREE_NODE_W && a.x + TREE_NODE_W > b.x;
      const overlapY = a.y < b.y + TREE_NODE_H && a.y + TREE_NODE_H > b.y;
      assert.equal(overlapX && overlapY, false, `Overlap between ${a.formId} and ${b.formId}`);
    }
  }

  // Every edge goes left-to-right forward
  for (const edge of graph.edges) {
    assert.ok(edge.x1 < edge.x2, `Edge ${edge.id} must flow forward left-to-right`);
  }

  assert.equal(graph.nodeMap.trans_tiktaalik.status, 'current');
  assert.equal(graph.nodeMap.trans_amphibian.status, 'ready');
  assert.equal(graph.nodeMap.trans_lobe_fish.status, 'unlocked');
  assert.equal(graph.nodeMap.plant_algae.status, 'lineage_locked');
  assert.equal(graph.nodeMap.human_sapiens.status, 'locked');

  const edgeReady = graph.edges.find((e) => e.id === 'trans_tiktaalik->trans_amphibian');
  assert.equal(edgeReady?.status, 'ready');
  const edgeTraversed = graph.edges.find((e) => e.id === 'trans_lobe_fish->trans_tiktaalik');
  assert.equal(edgeTraversed?.status, 'traversed');
  const edgePlantLock = graph.edges.find((e) => e.id === 'plant_colonial->plant_algae');
  assert.equal(edgePlantLock?.status, 'lineage_locked');
});

