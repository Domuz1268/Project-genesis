import type { CellPartCategory, CellPartDefinition, CellPartId, DietType } from '../types';

export const CELL_PARTS: Record<CellPartId, CellPartDefinition> = {
  // === MOUTH / FEEDING APPARATUS ===
  mouth_chemo: {
    id: 'mouth_chemo',
    name: 'Mineral Siphon Mouth',
    category: 'mouth',
    dnaCost: 10,
    minEra: 1,
    description: 'Lets you absorb glowing mineral crystals and dissolved nutrients for extra Energy and DNA.',
    tradeoffText: 'Cannot eat large red meat chunks effectively.',
    dietGrant: 'chemosynthetic',
    modifiers: {
      chemoYieldMult: 0.45,
      maxEnergyDelta: 12,
    },
  },
  mouth_filter: {
    id: 'mouth_filter',
    name: 'Herbivore Filter Mouth',
    category: 'mouth',
    dnaCost: 12,
    minEra: 1,
    description: 'Sweeps up green plant cells and algae cleanly, giving +55% bonus food and DNA from plants.',
    tradeoffText: 'Weak biting power against enemies (-2 Attack).',
    dietGrant: 'herbivore',
    modifiers: {
      herbivoreYieldMult: 0.55,
      attackDamageDelta: -2,
      maxHungerDelta: undefined,
    } as CellPartDefinition['modifiers'],
  },
  mouth_proboscis: {
    id: 'mouth_proboscis',
    name: 'Omnivore Feeding Tube',
    category: 'mouth',
    dnaCost: 16,
    minEra: 1,
    description: 'Flexible needle-tube that lets you eat BOTH green plant cells and red meat from defeated rivals.',
    tradeoffText: 'Turns 8% slower while swimming.',
    dietGrant: 'omnivore',
    modifiers: {
      herbivoreYieldMult: 0.25,
      carnivoreYieldMult: 0.35,
      attackDamageDelta: 5,
      turnRateBonus: -0.08,
    },
  },
  mouth_mandible: {
    id: 'mouth_mandible',
    name: 'Carnivore Jaw Mandibles',
    category: 'mouth',
    dnaCost: 18,
    minEra: 1,
    description: 'Sharp snapping jaws built to hunt rival creatures (+11 Attack) and get +65% bonus value from red meat.',
    tradeoffText: 'Gets 25% less nutrition from green plant cells.',
    dietGrant: 'carnivore',
    modifiers: {
      carnivoreYieldMult: 0.65,
      herbivoreYieldMult: -0.25,
      attackDamageDelta: 11,
    },
  },

  // === EYES / SENSORY ===
  eye_ocellus: {
    id: 'eye_ocellus',
    name: 'Basic Light Eyes',
    category: 'eye',
    dnaCost: 12,
    minEra: 1,
    description: 'Light-sensing eyespots that sharpen your turning control (+14%) and bring blurry giant background creatures into clearer focus.',
    tradeoffText: 'Small extra energy use when spotting hazards.',
    modifiers: {
      visionRangeBonus: 0.16,
      turnRateBonus: 0.14,
    },
  },
  eye_compound: {
    id: 'eye_compound',
    name: 'Wide Stalk Eyes',
    category: 'eye',
    dnaCost: 22,
    minEra: 2,
    description: 'Articulated stalk eyes that greatly improve turning (+24%) and bring distant giant predators sharply into view.',
    tradeoffText: '4% slower top swim speed from eye stalk drag.',
    modifiers: {
      visionRangeBonus: 0.32,
      turnRateBonus: 0.24,
      speedMult: -0.04,
    },
  },

  // === PROPULSION / FLAGELLA & CILIA ===
  flagellum_single: {
    id: 'flagellum_single',
    name: 'Swimming Tail (Flagellum)',
    category: 'flagellum',
    dnaCost: 12,
    minEra: 1,
    description: 'Waving rear tail that pushes you faster (+14% Speed), reduces Dash energy cost, and waves faster as you swim.',
    tradeoffText: '-4 Max Health for a slimmer body.',
    modifiers: {
      speedMult: 0.14,
      swimEfficiency: -0.14,
      maxHealthDelta: -4,
    },
  },
  flagellum_twin: {
    id: 'flagellum_twin',
    name: 'Twin Jet Tails',
    category: 'flagellum',
    dnaCost: 22,
    minEra: 2,
    description: 'Two synchronized tail whips for rapid chases (+24% Speed), sharper turns (+16%), and cheaper dashes.',
    tradeoffText: 'Uses slightly more food energy when sprinting.',
    modifiers: {
      speedMult: 0.24,
      swimEfficiency: -0.2,
      turnRateBonus: 0.16,
    },
  },
  cilia_fringe: {
    id: 'cilia_fringe',
    name: 'Side Fin-Hairs (Cilia)',
    category: 'flagellum',
    dnaCost: 18,
    minEra: 1,
    description: 'Rowing hairs along both sides that give razor-sharp turning (+35% Turn Agility) and smoother dashes.',
    tradeoffText: 'Smaller top-speed boost (+10%) than twin tails.',
    modifiers: {
      speedMult: 0.1,
      turnRateBonus: 0.35,
      swimEfficiency: -0.18,
    },
  },

  // === DEFENSE & OFFENSE / SPIKES ===
  spike_anterior: {
    id: 'spike_anterior',
    name: 'Front Charging Horn',
    category: 'spike',
    dnaCost: 16,
    minEra: 1,
    description: 'Sharp front horn that deals heavy extra damage (+9 Attack) when you bite or dash into rivals.',
    tradeoffText: 'Turns 5% slower due to front horn weight.',
    modifiers: {
      attackDamageDelta: 9,
      turnRateBonus: -0.05,
    },
  },
  spike_lateral: {
    id: 'spike_lateral',
    name: 'Side Defense Spikes',
    category: 'spike',
    dnaCost: 18,
    minEra: 1,
    description: 'Protective spines along your sides that add +18 Max Health and block 14% of incoming enemy damage.',
    tradeoffText: '6% slower swimming from extra spike drag.',
    modifiers: {
      armorBonus: 0.14,
      maxHealthDelta: 18,
      speedMult: -0.06,
    },
  },

  // === INTERNAL ORGANELLES ===
  org_chloroplast: {
    id: 'org_chloroplast',
    name: 'Solar Energy Pods',
    category: 'organelle',
    dnaCost: 16,
    minEra: 1,
    description: 'Green internal pods visible inside your cell that passively generate Energy from light and boost plant nutrition.',
    tradeoffText: '5% slower sprint speed.',
    dietGrant: 'photosynthetic',
    modifiers: {
      photosynthesisRate: 2.6,
      herbivoreYieldMult: 0.2,
      speedMult: -0.05,
    },
  },
  org_mitochondria: {
    id: 'org_mitochondria',
    name: 'Powerhouse Organelles',
    category: 'organelle',
    dnaCost: 18,
    minEra: 2,
    description: 'Glowing orange energy cores inside your cell that add +28 Max Energy and make dashing more efficient.',
    tradeoffText: 'Needs steady food or oxygen in deep zones.',
    modifiers: {
      maxEnergyDelta: 28,
      swimEfficiency: -0.12,
    },
  },
  org_nucleus: {
    id: 'org_nucleus',
    name: 'True Cell Nucleus',
    category: 'organelle',
    dnaCost: 24,
    minEra: 2,
    description: 'Central genetic control core (+28 Max Health, +18 Max Energy, +5% Armor) that prepares your cell for complex life.',
    tradeoffText: 'Costs 24 DNA to unlock early.',
    modifiers: {
      maxHealthDelta: 28,
      maxEnergyDelta: 18,
      armorBonus: 0.05,
    },
  },
};

export const CELL_PART_LIST: CellPartDefinition[] = Object.values(CELL_PARTS);

export const CELL_PART_CATEGORIES: Array<{
  category: CellPartCategory;
  label: string;
  slotLimit: number;
  hint: string;
}> = [
  { category: 'mouth', label: 'Mouths (Pick Your Diet)', slotLimit: 1, hint: 'Chooses what food gives you the most DNA: Plants, Meat, Minerals, or Both' },
  { category: 'eye', label: 'Eyes & Focus', slotLimit: 1, hint: 'Helps you steer tighter and brings giant background creatures into clear focus' },
  { category: 'flagellum', label: 'Tails & Propulsion', slotLimit: 1, hint: 'Makes you swim faster and waves automatically with your speed and turns' },
  { category: 'spike', label: 'Spikes & Defense', slotLimit: 2, hint: 'Adds front attack horns or side armor spines to protect your cell' },
  { category: 'organelle', label: 'Inside Your Cell', slotLimit: 3, hint: 'Visible glowing organs inside your see-through body for Energy and Health' },
];

export function resolveActiveDiet(baseDiet: DietType, parts: CellPartId[]): DietType {
  for (const pid of parts) {
    const def = CELL_PARTS[pid];
    if (def?.category === 'mouth' && def.dietGrant) {
      return def.dietGrant;
    }
  }
  if (parts.includes('org_chloroplast') && baseDiet === 'chemosynthetic') {
    return 'photosynthetic';
  }
  return baseDiet;
}

export function applyCellPartSelection(currentParts: CellPartId[], partId: CellPartId): CellPartId[] {
  const part = CELL_PARTS[partId];
  if (!part) return currentParts;
  if (currentParts.includes(partId)) return currentParts;

  const catMeta = CELL_PART_CATEGORIES.find((c) => c.category === part.category);
  const limit = catMeta?.slotLimit ?? 1;
  const sameCat = currentParts.filter((id) => CELL_PARTS[id]?.category === part.category);

  let next = [...currentParts];
  if (sameCat.length >= limit) {
    // Replace oldest in this anatomical slot
    const toRemove = sameCat[0];
    next = next.filter((id) => id !== toRemove);
  }
  next.push(partId);
  return next;
}
