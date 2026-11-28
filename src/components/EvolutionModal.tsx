import { useState } from 'react';
import {
  GENETIC_TRAITS,
  ORGANISM_DEFINITIONS,
  computeEffectiveStats,
  evaluateEvolutionEligibility,
} from '../game/biology';
import type { HudSnapshot, OrganismFormId } from '../game/types';
import { EvolutionTreeView } from './EvolutionTreeView';

interface EvolutionModalProps {
  hud: HudSnapshot;
  onEvolve: (formId: OrganismFormId) => void;
  onUnlockTrait: (traitId: string) => void;
  onClose: () => void;
}

type EvoTabId = 'tree' | 'microcosm' | 'ocean' | 'land' | 'plant' | 'traits';

function getInitialTab(): EvoTabId {
  return 'tree';
}

const DIET_LABELS: Record<string, string> = {
  chemosynthetic: 'Minerals',
  photosynthetic: 'Sunlight & Plants',
  herbivore: 'Plants Only',
  carnivore: 'Meat & Prey',
  omnivore: 'Plants & Meat',
};

const EVO_TABS: Array<{ id: EvoTabId; label: string; subtitle: string }> = [
  { id: 'tree', label: 'Tree Map · Visual', subtitle: 'Interactive Path & Locks' },
  { id: 'microcosm', label: 'Eras 1–3 · Tiny Cells', subtitle: 'Microbes · Plankton · Complex Cells' },
  { id: 'ocean', label: 'Eras 4–7 · Ocean & Shore', subtitle: 'Reef Life · Fish · Shore Walkers' },
  { id: 'land', label: 'Eras 8–10 · Land & Sky', subtitle: 'Beasts & Birds vs. Human Path' },
  { id: 'plant', label: 'Plant Tree · Colony', subtitle: 'Peaceful Clones & Planting World Flora' },
  { id: 'traits', label: 'Bonus Traits', subtitle: 'Permanent Upgrades Kept Across Lives' },
];

const MICROCOSM_SECTIONS: Array<{ heading: string; accent: string; forms: OrganismFormId[] }> = [
  {
    heading: 'Era 1 · First Microbes (Tiny cells smaller than mineral grains)',
    accent: 'text-[#6de8e0]',
    forms: ['microbe_prokaryote', 'microbe_specialized', 'microbe_photo', 'microbe_chemo'],
  },
  {
    heading: 'Era 2 · Drifting Plankton & Early Senses',
    accent: 'text-[#64e0b8]',
    forms: ['plankton_micro', 'plankton_colonial', 'plankton_sensory'],
  },
  {
    heading: 'Era 3 · Complex Cells (Add a Cell Nucleus in Mating Call [K])',
    accent: 'text-[#9bd8ff]',
    forms: ['eukaryote_photo', 'eukaryote_predator', 'eukaryote_colonial'],
  },
];

const OCEAN_SECTIONS: Array<{ heading: string; accent: string; forms: OrganismFormId[] }> = [
  {
    heading: 'Era 4 · Multi-Cell Reef Life (Enter the 3D Ocean)',
    accent: 'text-[#72e2cf]',
    forms: ['multi_simple', 'multi_softbody'],
  },
  {
    heading: 'Era 5 · Early Ocean Animals (Worms, Claws, Shells & Early Spines)',
    accent: 'text-[#7abef2]',
    forms: ['animal_worm', 'animal_arthropod', 'animal_mollusc', 'animal_chordate'],
  },
  {
    heading: 'Era 6 · True Fish (Jawless, Armored & Fast Open-Water Hunters)',
    accent: 'text-[#f2a866]',
    forms: ['fish_jawless', 'fish_jawed', 'fish_pelagic'],
  },
  {
    heading: 'Era 7 · Legged Fish & Shore Walkers (Locked out of deep sea)',
    accent: 'text-[#f0c06d]',
    forms: ['trans_lobe_fish', 'trans_tiktaalik', 'trans_amphibian'],
  },
];

const LAND_COLUMNS: Array<{
  title: string;
  subtitle: string;
  accent: string;
  borderHex: string;
  sections: Array<{ heading: string; forms: OrganismFormId[] }>;
}> = [
  {
    title: 'Era 8 · First Land Walkers',
    subtitle: 'Shared land ancestor before choosing Beast or Human path',
    accent: 'text-[#72e69a]',
    borderHex: 'border-[#2d6e55]',
    sections: [
      {
        heading: 'Early Land Ancestor (E8)',
        forms: ['land_amniote'],
      },
    ],
  },
  {
    title: 'Beasts & Birds (E9–E10)',
    subtitle: 'Armored reptiles, dinosaurs, bears, or birds with capped flight',
    accent: 'text-[#f2875e]',
    borderHex: 'border-[#7a4534]',
    sections: [
      {
        heading: 'Armored Land Beasts',
        forms: ['beast_reptile', 'beast_dinosaur', 'beast_bear'],
      },
      {
        heading: 'Flying Birds (Medium Ceiling)',
        forms: ['beast_bird', 'beast_raptor'],
      },
    ],
  },
  {
    title: 'Human Spine & Intelligence (E8–E10)',
    subtitle: 'Early Mammal → Monkey-Like Primate → Upright Hominid → Human',
    accent: 'text-[#f0c06d]',
    borderHex: 'border-[#78602d]',
    sections: [
      {
        heading: 'Spine & Brain Evolution',
        forms: ['human_mammal', 'human_primate', 'human_hominid', 'human_sapiens'],
      },
    ],
  },
];

const PLANT_SECTIONS: Array<{ heading: string; accent: string; forms: OrganismFormId[] }> = [
  {
    heading: 'Stages P1–P4 · Plant Cell → Drifting Algae & Sea Kelp',
    accent: 'text-[#6bd685]',
    forms: ['plant_microbe', 'plant_colonial', 'plant_algae', 'plant_kelp'],
  },
  {
    heading: 'Stages P5–P8 · Island Moss, Ferns, Pines & Flowering Trees',
    accent: 'text-[#89f0a4]',
    forms: ['plant_moss', 'plant_fern', 'plant_gymnosperm', 'plant_angiosperm'],
  },
];

function FormCard({
  id,
  hud,
  onEvolve,
  accentText,
}: {
  id: OrganismFormId;
  hud: HudSnapshot;
  onEvolve: (formId: OrganismFormId) => void;
  accentText: string;
}) {
  const def = ORGANISM_DEFINITIONS[id];
  const slot = hud.population[id];
  const eligibility = evaluateEvolutionEligibility({
    currentForm: hud.formId,
    targetForm: id,
    dna: hud.vitals.dna,
    biomass: hud.vitals.biomass,
    feeding: hud.feeding,
    creaturesDefeated: hud.creaturesDefeated,
    cellParts: hud.cellParts,
    playerY: hud.inPetriDish ? 210 : -hud.depthMeters,
    population: hud.population,
  });
  const isCurrent = hud.formId === id;

  return (
    <div
      className={`rounded-md p-3 border flex flex-col justify-between gap-2 ${
        isCurrent
          ? 'bg-[#0e3240] border-[#e8a838]'
          : eligibility.ok
            ? 'bg-[#08222d] border-[#4cd4b0]'
            : 'bg-[#06161e] border-[#1c4b59]'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className={`text-xs font-extrabold ${accentText} truncate block`}>{def.name}</span>
            <span className="text-[10px] italic text-[#76a5ab]">{def.scientificName}</span>
          </div>
          <span className="text-[10px] font-bold tabular-nums text-[#8ab7bd] shrink-0">
            {def.stageCode} · {slot?.occupied ?? 0}/{slot?.capacity ?? 0}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] uppercase tracking-wider text-[#7aa3a8] mt-1">
          <span>{def.dnaRequirement} DNA</span>
          <span>Diet: {DIET_LABELS[def.diet] ?? def.diet}</span>
          {def.armorReduction >= 0.12 && (
            <span className="text-[#f29d6b] font-semibold">
              +{Math.round(def.armorReduction * 100)}% Armor
            </span>
          )}
          {def.maxDepthMeters != null && (
            <span className="text-[#ffba7a]">Max {def.maxDepthMeters}m Depth</span>
          )}
          {def.maxFlightHeight > 0 && (
            <span className="text-[#8adcf0]">Flight ≤{def.maxFlightHeight}m</span>
          )}
          {!def.canAttack && <span className="text-[#72e69a]">Peaceful (No Attack)</span>}
        </div>

        <p className="text-[11px] text-[#bfd9dc] leading-snug mt-1.5">{def.description}</p>
        <div className="mt-1 text-[10px] text-[#7ad69e]">+ {def.strengths[0]}</div>
        <div className="text-[10px] text-[#e38c7b]">- {def.weaknesses[0]}</div>

        {/* Multi-factor checklist chips */}
        {!isCurrent && eligibility.checks.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {eligibility.checks.map((c) => (
              <span
                key={c.id}
                className={`px-1.5 py-0.5 rounded text-[9px] font-bold tabular-nums border ${
                  c.met
                    ? 'bg-[#0c2f27] border-[#38a37f] text-[#7ef2c4]'
                    : 'bg-[#081a22] border-[#1f4957] text-[#8db2b8]'
                }`}
              >
                {c.label} ({c.current}/{c.required})
              </span>
            ))}
          </div>
        )}
      </div>

      {isCurrent ? (
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#e8a838] pt-1">
          Current Form
        </div>
      ) : (
        <button
          type="button"
          disabled={!eligibility.ok}
          onClick={() => onEvolve(id)}
          className={`w-full py-1.5 px-2.5 rounded text-[11px] font-extrabold uppercase tracking-wider transition-colors ${
            eligibility.ok
              ? 'bg-[#e8a838] hover:bg-[#f2b84b] text-[#071a22] cursor-pointer'
              : 'bg-[#0c2631] text-[#6d9299] cursor-not-allowed'
          }`}
        >
          {eligibility.ok
            ? `Evolve to ${def.stageCode} (${def.dnaRequirement} DNA)`
            : `${eligibility.readinessPct}% · ${eligibility.reason ?? 'Locked'}`}
        </button>
      )}
    </div>
  );
}

export function EvolutionModal({ hud, onEvolve, onUnlockTrait, onClose }: EvolutionModalProps) {
  const [activeTab, setActiveTab] = useState<EvoTabId>(() => getInitialTab());
  const def = ORGANISM_DEFINITIONS[hud.formId];
  const effective = computeEffectiveStats(hud.formId, hud.traits, hud.cellParts);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#030e14]/86 p-3 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Evolution and Genetics Chamber"
    >
      <div className="w-full max-w-[96vw] xl:max-w-[1380px] h-[90vh] flex flex-col rounded-lg bg-[#081c25] border border-[#2a6776] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1c4c59] bg-[#06151c]">
          <div>
            <h2 className="text-lg font-extrabold tracking-wider uppercase text-[#f7f3e8]">
              Evolution Tree · 40 Forms
            </h2>
            <p className="text-xs text-[#91c4ca]">
              DNA:{' '}
              <span className="font-bold text-[#5ff5e6] tabular-nums">{Math.round(hud.vitals.dna)}</span> ·
              Size:{' '}
              <span className="font-bold text-[#72e69a] tabular-nums">
                {Math.round(hud.vitals.biomass)}
              </span>{' '}
              · Form: <span className="font-bold text-[#e8a838]">{def.name} ({def.stageCode})</span> ·
              Path:{' '}
              <span className="font-bold uppercase text-[#f7f3e8]">
                {hud.lineage === 'undecided' ? 'Starting Cell (Choose Path)' : `${hud.lineage}`}
              </span>{' '}
              · Health {effective.maxHealth} · Speed {effective.baseSpeed.toFixed(1)} · Attack{' '}
              {effective.attackDamage}
            </p>
            <p className="text-[11px] text-[#7caeb5] mt-0.5">
              Eat food to grow, add body parts in Mating Call [K], and unlock the next form below.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded bg-[#113340] hover:bg-[#194a5c] text-xs font-bold uppercase tracking-wider text-[#e2f2f4] cursor-pointer"
          >
            Resume [Esc]
          </button>
        </div>

        {/* 6-Tab Navigation */}
        <div
          role="tablist"
          aria-label="Evolution Branches"
          className="grid grid-cols-2 sm:grid-cols-6 border-b border-[#1c4c59] bg-[#06151c]"
        >
          {EVO_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2.5 text-left border-r border-[#123642] last:border-r-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0d2c39] text-[#f7f3e8] border-b-2 border-b-[#e8a838]'
                    : 'text-[#87b5bb] hover:bg-[#092029]'
                }`}
              >
                <div className="text-[11px] font-extrabold uppercase tracking-wider truncate">
                  {tab.label}
                </div>
                <div className="text-[10px] text-[#75a2a8] truncate">{tab.subtitle}</div>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="p-4 md:p-5 overflow-y-auto flex-1 min-h-0 flex flex-col">
          {activeTab === 'tree' && <EvolutionTreeView hud={hud} onEvolve={onEvolve} />}

          {activeTab === 'microcosm' && (
            <div className="flex flex-col gap-4">
              {MICROCOSM_SECTIONS.map((sec) => (
                <section key={sec.heading} className="flex flex-col gap-2">
                  <h3 className={`text-xs font-extrabold uppercase tracking-wider ${sec.accent}`}>
                    {sec.heading}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                    {sec.forms.map((formId) => (
                      <FormCard
                        key={formId}
                        id={formId}
                        hud={hud}
                        onEvolve={onEvolve}
                        accentText={sec.accent}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {activeTab === 'ocean' && (
            <div className="flex flex-col gap-4">
              {OCEAN_SECTIONS.map((sec) => (
                <section key={sec.heading} className="flex flex-col gap-2">
                  <h3 className={`text-xs font-extrabold uppercase tracking-wider ${sec.accent}`}>
                    {sec.heading}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                    {sec.forms.map((formId) => (
                      <FormCard
                        key={formId}
                        id={formId}
                        hud={hud}
                        onEvolve={onEvolve}
                        accentText={sec.accent}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {activeTab === 'land' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {LAND_COLUMNS.map((col) => (
                <div
                  key={col.title}
                  className={`rounded-md p-3 border bg-[#071922] ${col.borderHex} flex flex-col gap-3`}
                >
                  <div className="border-b border-[#183d47] pb-2">
                    <h3 className={`text-xs font-extrabold uppercase tracking-wider ${col.accent}`}>
                      {col.title}
                    </h3>
                    <p className="text-[10px] text-[#83aeb4]">{col.subtitle}</p>
                  </div>
                  {col.sections.map((sec) => (
                    <div key={sec.heading} className="flex flex-col gap-2">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#7cb2b8]">
                        {sec.heading}
                      </div>
                      {sec.forms.map((formId) => (
                        <FormCard
                          key={formId}
                          id={formId}
                          hud={hud}
                          onEvolve={onEvolve}
                          accentText={col.accent}
                        />
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'plant' && (
            <div className="flex flex-col gap-4">
              {PLANT_SECTIONS.map((sec) => (
                <section key={sec.heading} className="flex flex-col gap-2">
                  <h3 className={`text-xs font-extrabold uppercase tracking-wider ${sec.accent}`}>
                    {sec.heading}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
                    {sec.forms.map((formId) => (
                      <FormCard
                        key={formId}
                        id={formId}
                        hud={hud}
                        onEvolve={onEvolve}
                        accentText={sec.accent}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {activeTab === 'traits' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-widest text-[#91c4ca]">
                  Permanent Upgrades (Kept Across Generations)
                </h3>
                <span className="text-[11px] font-bold tabular-nums text-[#4cd4b0]">
                  {hud.traits.length} / {GENETIC_TRAITS.length} Unlocked
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {GENETIC_TRAITS.map((trait) => {
                  const active = hud.traits.includes(trait.id);
                  const affordable = hud.vitals.dna >= trait.dnaCost;
                  return (
                    <div
                      key={trait.id}
                      className={`rounded-md p-3 border ${
                        active ? 'bg-[#0f3638] border-[#4cd4b0]' : 'bg-[#06161e] border-[#1c4b59]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#f3efe2]">{trait.name}</span>
                        <span className="text-[10px] uppercase tracking-wider text-[#8ab7bd]">
                          {trait.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#b4d2d6] mt-1 leading-snug">
                        {trait.bioExplanation}
                      </p>
                      <div className="mt-1.5 flex flex-col gap-0.5 text-[11px]">
                        <span className="text-[#6be09d]">{trait.benefitText}</span>
                        <span className="text-[#e68a75]">Trade-off: {trait.tradeoffText}</span>
                      </div>
                      <div className="mt-2">
                        {active ? (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#4cd4b0]">
                            Unlocked
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!affordable}
                            onClick={() => onUnlockTrait(trait.id)}
                            className={`px-3 py-1 rounded text-[11px] font-bold uppercase tracking-wider ${
                              affordable
                                ? 'bg-[#4cd4b0] hover:bg-[#65e4c2] text-[#051a1c] cursor-pointer'
                                : 'bg-[#0c2631] text-[#5c8087] cursor-not-allowed'
                            }`}
                          >
                            Unlock ({trait.dnaCost} DNA)
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
