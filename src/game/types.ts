export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type ModalPanel = 'none' | 'pause' | 'evolution' | 'cell_editor' | 'crafting' | 'society';

export type LineageId = 'undecided' | 'human' | 'animal' | 'plant';

export type DietType =
  | 'chemosynthetic'
  | 'photosynthetic'
  | 'herbivore'
  | 'carnivore'
  | 'omnivore';

export type OrganismFormId =
  // === ERA 1: EARLY MICROBES (2D PRIMORDIAL MICROCOSM) ===
  | 'microbe_prokaryote'
  | 'microbe_specialized'
  | 'microbe_photo'
  | 'microbe_chemo'
  // === ERA 2: PLANKTONIC LIFE ===
  | 'plankton_micro'
  | 'plankton_colonial'
  | 'plankton_sensory'
  // === ERA 3: EUKARYOTIC LIFE ===
  | 'eukaryote_photo'
  | 'eukaryote_predator'
  | 'eukaryote_colonial'
  // === ERA 4: MULTICELLULAR & EARLY SOFT-BODIED ===
  | 'multi_simple'
  | 'multi_softbody'
  // === ERA 5: EARLY ANIMAL DIVERSIFICATION ===
  | 'animal_worm'
  | 'animal_arthropod'
  | 'animal_mollusc'
  | 'animal_chordate'
  // === ERA 6: EARLY VERTEBRATES & FISH ===
  | 'fish_jawless'
  | 'fish_jawed'
  | 'fish_pelagic'
  // === ERA 7: LOBE-FINNED & TRANSITIONAL AMPHIBIANS ===
  | 'trans_lobe_fish'
  | 'trans_tiktaalik'
  | 'trans_amphibian'
  // === ERA 8: TERRESTRIAL DIVERSIFICATION ===
  | 'land_amniote'
  // === ERA 9–10: ANIMAL BRANCHES (REPTILES/DINOSAURS, BIRDS, DIRE BEASTS) ===
  | 'beast_reptile'
  | 'beast_dinosaur'
  | 'beast_bird'
  | 'beast_raptor'
  | 'beast_bear'
  // === ERA 8–10: HUMAN LINEAGE (MAMMAL -> PRIMATE -> HOMINID -> MODERN HUMAN) ===
  | 'human_mammal'
  | 'human_primate'
  | 'human_hominid'
  | 'human_sapiens'
  // === PARALLEL PLANT EVOLUTION TREE (P1–P8, ZERO ATTACK, CLONING & SEEDING) ===
  | 'plant_microbe'
  | 'plant_colonial'
  | 'plant_algae'
  | 'plant_kelp'
  | 'plant_moss'
  | 'plant_fern'
  | 'plant_gymnosperm'
  | 'plant_angiosperm';

export type CellPartCategory = 'mouth' | 'eye' | 'flagellum' | 'spike' | 'organelle';

export type CellPartId =
  | 'mouth_filter'
  | 'mouth_proboscis'
  | 'mouth_mandible'
  | 'mouth_chemo'
  | 'eye_ocellus'
  | 'eye_compound'
  | 'flagellum_single'
  | 'flagellum_twin'
  | 'cilia_fringe'
  | 'spike_anterior'
  | 'spike_lateral'
  | 'org_chloroplast'
  | 'org_mitochondria'
  | 'org_nucleus';

export interface CellPartDefinition {
  id: CellPartId;
  name: string;
  category: CellPartCategory;
  dnaCost: number;
  minEra: number;
  description: string;
  tradeoffText: string;
  dietGrant?: DietType;
  modifiers: {
    speedMult?: number;
    turnRateBonus?: number;
    swimEfficiency?: number;
    maxHealthDelta?: number;
    maxEnergyDelta?: number;
    attackDamageDelta?: number;
    armorBonus?: number;
    herbivoreYieldMult?: number;
    carnivoreYieldMult?: number;
    chemoYieldMult?: number;
    photosynthesisRate?: number;
    visionRangeBonus?: number;
  };
}

export type BiomeId =
  | 'petri_dish'
  | 'abyssal_trench'
  | 'coral_reef'
  | 'coastal_shallows'
  | 'tropical_beach'
  | 'dense_jungle'
  | 'volcanic_peak';

export type PlantSeedKind = 'sea_moss' | 'kelp_stalk' | 'island_flora';

export interface PlantCloneSummary {
  id: number;
  formId: OrganismFormId;
  biomeLabel: string;
  hp: number;
  maxHp: number;
  isActive: boolean;
}

export interface GeneticTrait {
  id: string;
  name: string;
  category: 'locomotion' | 'metabolism' | 'morphology' | 'cognition';
  dnaCost: number;
  benefitText: string;
  tradeoffText: string;
  bioExplanation: string;
  modifiers: {
    swimEfficiency?: number;
    speedMult?: number;
    maxHealthDelta?: number;
    maxEnergyDelta?: number;
    hungerRateMult?: number;
    attackDamageDelta?: number;
    photosynthesisRate?: number;
    gatherYieldBonus?: number;
    coldVulnerability?: number;
    glideLift?: number;
    armorBonus?: number;
  };
}

export interface OrganismRequirements {
  dna: number;
  minBiomass: number;
  minPlantCells?: number;
  minMeatChunks?: number;
  minTotalFood?: number;
  minDefeats?: number;
  minCellParts?: number;
  requiredPartCategories?: CellPartCategory[];
  minSurvivalSec?: number;
  requireShallowOrLand?: boolean;
}

export interface OrganismDefinition {
  id: OrganismFormId;
  name: string;
  scientificName: string;
  lineage: LineageId;
  era: number;
  eraLabel: string;
  stageCode: string;
  stage: number;
  diet: DietType;
  isMicrocosm: boolean;
  hasNucleus: boolean;
  dnaRequirement: number;
  requirements: OrganismRequirements;
  prerequisiteForms: OrganismFormId[];
  description: string;
  anatomyNotes: string;
  strengths: string[];
  weaknesses: string[];
  canLeaveWater: boolean;
  canGlide: boolean;
  canRoot: boolean;
  canCraftAndBuild: boolean;
  canAttack: boolean;
  maxDepthMeters: number | null;
  armorReduction: number;
  maxFlightHeight: number;
  attackStyle: 'bite' | 'swoop_talon' | 'maul' | 'spear' | 'none';
  baseStats: {
    maxHealth: number;
    maxEnergy: number;
    maxHunger: number;
    maxStamina: number;
    baseSpeed: number;
    dashCost: number;
    attackDamage: number;
    scale: number;
    hungerDrainPerSec: number;
    energyDrainPerSec: number;
  };
  ecologicalWeight: number;
}

export interface EligibilityCheckItem {
  id: string;
  label: string;
  met: boolean;
  current: number;
  required: number;
  unit?: string;
}

export interface EvolutionEligibilityResult {
  ok: boolean;
  reason?: string;
  readinessPct: number;
  checks: EligibilityCheckItem[];
}

export interface FeedingProgress {
  plantCellsEaten: number;
  meatChunksEaten: number;
  mineralsAbsorbed: number;
  dnaOrbsCollected: number;
  stageSurvivalSec: number;
}

export interface PopulationSlotState {
  formId: OrganismFormId;
  occupied: number;
  capacity: number;
}

export interface SurvivalVitals {
  health: number;
  maxHealth: number;
  energy: number;
  maxEnergy: number;
  hunger: number;
  maxHunger: number;
  oxygen: number;
  temperature: number;
  dna: number;
  biomass: number;
}

export interface InventoryCounts {
  driftwood: number;
  flint: number;
  kelpFiber: number;
  tropicalFruit: number;
  basaltStone: number;
  amberResin: number;
}

export type StructureKind =
  | 'foundation'
  | 'wall'
  | 'thatch_roof'
  | 'watchtower'
  | 'storage_crate'
  | 'stone_hearth'
  | 'campfire'
  | 'brazier'
  | 'spore_node'
  | 'bloom_spire'
  | 'territory_marker';

export interface CraftingRecipe {
  id: string;
  name: string;
  roleClue: string;
  requiredLineage: LineageId | 'any';
  costs: Partial<InventoryCounts>;
  resultType: 'tool_spear' | 'tool_axe' | 'consumable_ration' | 'consumable_salve' | StructureKind;
}

export interface SocietyState {
  id: string;
  name: string;
  kind: 'Clan' | 'Pack' | 'Colony';
  leaderName: string;
  memberCount: number;
  territoryMarkers: number;
  allianceName: string | null;
}

export interface DevSettings {
  fly: boolean;
  noClip: boolean;
  godMode: boolean;
  superSpeed: boolean;
}

export type TeleportSpot =
  | 'petri_dish'
  | 'coral_canyon'
  | 'main_beach'
  | 'jungle_plateau'
  | 'volcanic_spire'
  | 'western_jungle'
  | 'eastern_basalt'
  | 'abyssal_trench';

export interface BiomeTelemetryRow {
  biome: BiomeId;
  label: string;
  shortLabel: string;
  populationCount: number;
  koCount: number;
  microNutrients: number;
  landResources: number;
  totalNutrients: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  activeModal: ModalPanel;
  formId: OrganismFormId;
  lineage: LineageId;
  generation: number;
  biome: BiomeId;
  biomeLabel: string;
  depthMeters: number;
  islandCompass: string;
  islandDistanceMeters: number;
  inPetriDish: boolean;
  vitals: SurvivalVitals;
  traits: string[];
  cellParts: CellPartId[];
  feeding: FeedingProgress;
  growthFactor: number;
  matingCallReady: boolean;
  nextEvolutionReady: boolean;
  inventory: InventoryCounts;
  hasSpear: boolean;
  hasAxe: boolean;
  selectedBuild: StructureKind | null;
  isRooted: boolean;
  isGliding: boolean;
  plantClones: PlantCloneSummary[];
  activeCloneId: number | null;
  selectedPlantSeed: PlantSeedKind;
  plantedFloraCount: number;
  population: Record<OrganismFormId, PopulationSlotState>;
  society: SocietyState | null;
  alertText: string | null;
  muted: boolean;
  survivalSeconds: number;
  bestBiomass: number;
  nutrientsEaten: number;
  creaturesDefeated: number;
  structuresBuilt: number;
  deathReason: string | null;
  dev: DevSettings;
  devOpen: boolean;
  biomeTelemetry: BiomeTelemetryRow[];
}
