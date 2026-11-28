import { ORGANISM_DEFINITIONS } from './definitions';
import { evaluateEvolutionEligibility } from './eligibility';
import type {
  CellPartId,
  EvolutionEligibilityResult,
  FeedingProgress,
  OrganismFormId,
  PopulationSlotState,
} from '../types';

export type TreeLaneId = 'plant' | 'microcosm' | 'animal' | 'human';

export type TreeNodeStatus =
  | 'current'
  | 'ready'
  | 'next_locked'
  | 'unlocked'
  | 'locked'
  | 'lineage_locked';

export type TreeEdgeStatus = 'traversed' | 'ready' | 'open' | 'locked' | 'lineage_locked';

export interface TreeNodeLayout {
  formId: OrganismFormId;
  col: number;
  row: number;
  x: number;
  y: number;
  lane: TreeLaneId;
}

export interface TreeNodeState extends TreeNodeLayout {
  status: TreeNodeStatus;
  eligibility: EvolutionEligibilityResult;
}

export interface TreeEdgeState {
  id: string;
  from: OrganismFormId;
  to: OrganismFormId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  status: TreeEdgeStatus;
}

export interface TreeBand {
  id: TreeLaneId;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const TREE_NODE_W = 166;
export const TREE_NODE_H = 66;
export const TREE_COL_STEP = 198;
export const TREE_ROW_STEP = 92;
export const TREE_LEFT_PAD = 28;
export const TREE_TOP_PAD = 36;

interface RawPlacement {
  col: number;
  row: number;
  lane: TreeLaneId;
}

const TREE_PLACEMENTS: Record<OrganismFormId, RawPlacement> = {
  // Microcosm Origin (Eras 1–3)
  microbe_prokaryote: { col: 0, row: 2.25, lane: 'microcosm' },
  microbe_specialized: { col: 1, row: 2.25, lane: 'microcosm' },
  microbe_photo: { col: 2, row: 1.35, lane: 'microcosm' },
  microbe_chemo: { col: 2, row: 3.1, lane: 'microcosm' },
  plankton_micro: { col: 3, row: 2.25, lane: 'microcosm' },
  plankton_colonial: { col: 4, row: 2.25, lane: 'microcosm' },
  plankton_sensory: { col: 5, row: 2.25, lane: 'microcosm' },
  eukaryote_photo: { col: 6, row: 1.3, lane: 'microcosm' },
  eukaryote_colonial: { col: 6, row: 2.25, lane: 'microcosm' },
  eukaryote_predator: { col: 6, row: 3.2, lane: 'microcosm' },

  // Plant Kingdom (Stages P1–P8, peaceful cloning & seeding)
  plant_microbe: { col: 3, row: 0, lane: 'plant' },
  plant_colonial: { col: 7, row: 0, lane: 'plant' },
  plant_algae: { col: 8, row: 0, lane: 'plant' },
  plant_kelp: { col: 9, row: 0, lane: 'plant' },
  plant_moss: { col: 10, row: 0, lane: 'plant' },
  plant_fern: { col: 11, row: 0, lane: 'plant' },
  plant_gymnosperm: { col: 12, row: 0, lane: 'plant' },
  plant_angiosperm: { col: 13, row: 0, lane: 'plant' },

  // Ocean, Shore & Beast/Bird Animal Lineages (Eras 4–10)
  multi_simple: { col: 7, row: 2.25, lane: 'animal' },
  multi_softbody: { col: 8, row: 2.25, lane: 'animal' },
  animal_mollusc: { col: 9, row: 1.3, lane: 'animal' },
  animal_worm: { col: 9, row: 2.75, lane: 'animal' },
  animal_arthropod: { col: 10, row: 1.95, lane: 'animal' },
  animal_chordate: { col: 10, row: 3.15, lane: 'animal' },
  fish_jawless: { col: 11, row: 2.25, lane: 'animal' },
  fish_jawed: { col: 12, row: 2.25, lane: 'animal' },
  fish_pelagic: { col: 13, row: 1.35, lane: 'animal' },
  trans_lobe_fish: { col: 14, row: 2.25, lane: 'animal' },
  trans_tiktaalik: { col: 15, row: 2.25, lane: 'animal' },
  trans_amphibian: { col: 16, row: 2.25, lane: 'animal' },
  land_amniote: { col: 17, row: 2.45, lane: 'animal' },
  beast_reptile: { col: 18, row: 1.5, lane: 'animal' },
  beast_dinosaur: { col: 19, row: 1.1, lane: 'animal' },
  beast_bear: { col: 19, row: 2.05, lane: 'animal' },
  beast_bird: { col: 19, row: 3.05, lane: 'animal' },
  beast_raptor: { col: 20, row: 3.05, lane: 'animal' },

  // Human Spine & Intelligence Lineage (Eras 8M–10S)
  human_mammal: { col: 18, row: 4.35, lane: 'human' },
  human_primate: { col: 19, row: 4.35, lane: 'human' },
  human_hominid: { col: 20, row: 4.35, lane: 'human' },
  human_sapiens: { col: 21, row: 4.35, lane: 'human' },
};

export const TREE_CANVAS_WIDTH = TREE_LEFT_PAD + 21 * TREE_COL_STEP + TREE_NODE_W + 44;
export const TREE_CANVAS_HEIGHT = 532;

export const TREE_BANDS: TreeBand[] = [
  {
    id: 'plant',
    title: 'Plant Kingdom (P1–P8)',
    subtitle: 'Peaceful · Wind Clones & World Flora',
    x: TREE_LEFT_PAD + 2.85 * TREE_COL_STEP,
    y: 12,
    width: 11.45 * TREE_COL_STEP,
    height: 106,
  },
  {
    id: 'microcosm',
    title: 'Primordial Microcosm (Eras 1–3)',
    subtitle: 'Tiny Cells · Plankton · Complex Cells',
    x: 12,
    y: 128,
    width: TREE_LEFT_PAD + 6.95 * TREE_COL_STEP - 12,
    height: 276,
  },
  {
    id: 'animal',
    title: 'Ocean & Animal Lineages (Eras 4–10)',
    subtitle: 'Reef Animals · Fish · Shore Walkers · Dinosaurs, Bears & Birds',
    x: TREE_LEFT_PAD + 6.98 * TREE_COL_STEP,
    y: 128,
    width: 14.35 * TREE_COL_STEP,
    height: 276,
  },
  {
    id: 'human',
    title: 'Human Spine & Intelligence (Eras 8M–10S)',
    subtitle: 'Mammal → Primate → Upright Hominid → Homo Sapiens',
    x: TREE_LEFT_PAD + 17.85 * TREE_COL_STEP,
    y: 414,
    width: 4.35 * TREE_COL_STEP,
    height: 106,
  },
];

export const TREE_NODE_LAYOUTS: Record<OrganismFormId, TreeNodeLayout> = (
  Object.keys(TREE_PLACEMENTS) as OrganismFormId[]
).reduce(
  (acc, formId) => {
    const p = TREE_PLACEMENTS[formId];
    acc[formId] = {
      formId,
      col: p.col,
      row: p.row,
      x: TREE_LEFT_PAD + p.col * TREE_COL_STEP,
      y: TREE_TOP_PAD + p.row * TREE_ROW_STEP,
      lane: p.lane,
    };
    return acc;
  },
  {} as Record<OrganismFormId, TreeNodeLayout>
);

export function collectAncestorForms(currentForm: OrganismFormId): Set<OrganismFormId> {
  const visited = new Set<OrganismFormId>();
  const queue: OrganismFormId[] = [...(ORGANISM_DEFINITIONS[currentForm]?.prerequisiteForms ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id) || id === currentForm) continue;
    visited.add(id);
    const prereqs = ORGANISM_DEFINITIONS[id]?.prerequisiteForms ?? [];
    for (const p of prereqs) {
      if (!visited.has(p)) queue.push(p);
    }
  }
  return visited;
}

export function collectForwardReachableForms(currentForm: OrganismFormId): Set<OrganismFormId> {
  const childrenMap = new Map<OrganismFormId, OrganismFormId[]>();
  for (const formId of Object.keys(ORGANISM_DEFINITIONS) as OrganismFormId[]) {
    for (const parent of ORGANISM_DEFINITIONS[formId].prerequisiteForms) {
      const list = childrenMap.get(parent) ?? [];
      list.push(formId);
      childrenMap.set(parent, list);
    }
  }

  const reachable = new Set<OrganismFormId>();
  const queue: OrganismFormId[] = [...(childrenMap.get(currentForm) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (reachable.has(id) || id === currentForm) continue;
    reachable.add(id);
    for (const child of childrenMap.get(id) ?? []) {
      if (!reachable.has(child)) queue.push(child);
    }
  }
  return reachable;
}

export function buildEvolutionTreeGraph(params: {
  currentForm: OrganismFormId;
  dna: number;
  biomass: number;
  feeding?: Partial<FeedingProgress>;
  creaturesDefeated?: number;
  cellParts?: CellPartId[];
  playerY?: number;
  population: Record<OrganismFormId, PopulationSlotState>;
}): {
  nodes: TreeNodeState[];
  nodeMap: Record<OrganismFormId, TreeNodeState>;
  edges: TreeEdgeState[];
  ancestors: Set<OrganismFormId>;
  reachable: Set<OrganismFormId>;
} {
  const { currentForm, dna, biomass, feeding, creaturesDefeated, cellParts, playerY, population } = params;
  const ancestors = collectAncestorForms(currentForm);
  const reachable = collectForwardReachableForms(currentForm);
  const nodeMap = {} as Record<OrganismFormId, TreeNodeState>;
  const nodes: TreeNodeState[] = [];

  for (const formId of Object.keys(TREE_NODE_LAYOUTS) as OrganismFormId[]) {
    const layout = TREE_NODE_LAYOUTS[formId];
    const def = ORGANISM_DEFINITIONS[formId];
    const eligibility = evaluateEvolutionEligibility({
      currentForm,
      targetForm: formId,
      dna,
      biomass,
      feeding,
      creaturesDefeated,
      cellParts,
      playerY,
      population,
    });

    const isLineageIncompat = eligibility.checks.some((c) => c.id === 'lineage' && !c.met);

    let status: TreeNodeStatus;
    if (formId === currentForm) {
      status = 'current';
    } else if (eligibility.ok) {
      status = 'ready';
    } else if (ancestors.has(formId)) {
      status = 'unlocked';
    } else if (!reachable.has(formId) || (isLineageIncompat && !reachable.has(formId))) {
      status = 'lineage_locked';
    } else if (def.prerequisiteForms.includes(currentForm) && !isLineageIncompat) {
      status = 'next_locked';
    } else {
      status = 'locked';
    }

    const nodeState: TreeNodeState = {
      ...layout,
      status,
      eligibility,
    };
    nodeMap[formId] = nodeState;
    nodes.push(nodeState);
  }

  const edges: TreeEdgeState[] = [];
  for (const toId of Object.keys(ORGANISM_DEFINITIONS) as OrganismFormId[]) {
    const toNode = nodeMap[toId];
    const prereqs = ORGANISM_DEFINITIONS[toId].prerequisiteForms;
    for (const fromId of prereqs) {
      const fromNode = nodeMap[fromId];
      if (!fromNode || !toNode) continue;

      let status: TreeEdgeStatus;
      const fromInChain = ancestors.has(fromId) || fromId === currentForm;
      const toInChain = ancestors.has(toId) || toId === currentForm;

      if (fromInChain && toInChain) {
        status = 'traversed';
      } else if (fromId === currentForm && toNode.status === 'ready') {
        status = 'ready';
      } else if (fromId === currentForm && toNode.status === 'next_locked') {
        status = 'open';
      } else if (toNode.status === 'lineage_locked' || fromNode.status === 'lineage_locked') {
        status = 'lineage_locked';
      } else {
        status = 'locked';
      }

      edges.push({
        id: `${fromId}->${toId}`,
        from: fromId,
        to: toId,
        x1: fromNode.x + TREE_NODE_W,
        y1: fromNode.y + TREE_NODE_H / 2,
        x2: toNode.x,
        y2: toNode.y + TREE_NODE_H / 2,
        status,
      });
    }
  }

  return { nodes, nodeMap, edges, ancestors, reachable };
}
