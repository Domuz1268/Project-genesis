import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ORGANISM_DEFINITIONS } from '../game/biology';
import type { DevSettings, HudSnapshot, OrganismFormId, TeleportSpot } from '../game/types';

interface DevModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSetDev: (key: keyof DevSettings, value: boolean) => void;
  onSkipForm: (formId: OrganismFormId) => void;
  onGrantResources: () => void;
  onTeleport: (spot: TeleportSpot) => void;
}

type DevTab = 'sandbox' | 'dashboard';

const TELEPORTS: Array<{ spot: TeleportSpot; label: string }> = [
  { spot: 'petri_dish', label: 'Primordial Microcosm' },
  { spot: 'coral_canyon', label: 'Coral Canyon' },
  { spot: 'main_beach', label: 'Main Beach' },
  { spot: 'jungle_plateau', label: 'Jungle Plateau' },
  { spot: 'volcanic_spire', label: 'Volcanic Spire' },
  { spot: 'western_jungle', label: 'Western Jungle' },
  { spot: 'eastern_basalt', label: 'Eastern Basalt' },
  { spot: 'abyssal_trench', label: 'Abyssal Trench' },
];

const STAGE_GROUPS: Array<{ title: string; accent: string; forms: OrganismFormId[] }> = [
  {
    title: 'Eras 1–3 · Primordial Microcosm',
    accent: 'text-[#6de8e0]',
    forms: [
      'microbe_prokaryote',
      'microbe_specialized',
      'microbe_photo',
      'microbe_chemo',
      'plankton_micro',
      'plankton_colonial',
      'plankton_sensory',
      'eukaryote_photo',
      'eukaryote_predator',
      'eukaryote_colonial',
    ],
  },
  {
    title: 'Eras 4–7 · Ocean & Shore Emergence',
    accent: 'text-[#7abef2]',
    forms: [
      'multi_simple',
      'multi_softbody',
      'animal_worm',
      'animal_arthropod',
      'animal_mollusc',
      'animal_chordate',
      'fish_jawless',
      'fish_jawed',
      'fish_pelagic',
      'trans_lobe_fish',
      'trans_tiktaalik',
      'trans_amphibian',
    ],
  },
  {
    title: 'Eras 8–10 · Animal & Beast Crowns',
    accent: 'text-[#f2875e]',
    forms: [
      'land_amniote',
      'beast_reptile',
      'beast_dinosaur',
      'beast_bird',
      'beast_raptor',
      'beast_bear',
    ],
  },
  {
    title: 'Eras 8–10 · Human Spine & Sapience',
    accent: 'text-[#f0c06d]',
    forms: ['human_mammal', 'human_primate', 'human_hominid', 'human_sapiens'],
  },
  {
    title: 'Plant P1–P8 · Botanical Colony',
    accent: 'text-[#6bd685]',
    forms: [
      'plant_microbe',
      'plant_colonial',
      'plant_algae',
      'plant_kelp',
      'plant_moss',
      'plant_fern',
      'plant_gymnosperm',
      'plant_angiosperm',
    ],
  },
];

const DEV_FLAGS: Array<{ key: keyof DevSettings; label: string }> = [
  { key: 'fly', label: 'Fly [Q/E]' },
  { key: 'noClip', label: 'No-Clip' },
  { key: 'godMode', label: 'God Mode' },
  { key: 'superSpeed', label: '3x Speed' },
];

export function DevModal({
  hud,
  onClose,
  onSetDev,
  onSkipForm,
  onGrantResources,
  onTeleport,
}: DevModalProps) {
  const [activeTab, setActiveTab] = useState<DevTab>('sandbox');

  const activeRows = hud.biomeTelemetry;
  const totalOrganisms = activeRows.reduce((sum, r) => sum + r.populationCount, 0);
  const totalNutrients = activeRows.reduce((sum, r) => sum + r.totalNutrients, 0);

  return (
    <aside
      aria-label="Developer Sandbox Menu"
      className={`fixed top-16 right-4 z-30 ${
        activeTab === 'dashboard' ? 'w-[460px] max-w-[calc(100vw-2rem)]' : 'w-80'
      } max-h-[calc(100vh-7.5rem)] flex flex-col rounded-lg bg-[#071921]/96 border border-[#e8a838]/80 shadow-2xl overflow-hidden pointer-events-auto transition-[width] duration-150`}
    >
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#1d4b58] bg-[#051218]">
        <div>
          <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#e8a838]">
            Developer Sandbox
          </h2>
          <p className="text-[10px] text-[#8ab7bd]">
            F9 or ` toggles · Tools &amp; Live Ecosystem Telemetry
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-2.5 py-1 rounded bg-[#10323f] hover:bg-[#194a5c] text-[10px] font-bold uppercase tracking-wider text-[#e2f2f4] cursor-pointer"
        >
          Close
        </button>
      </div>

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label="Developer Menu Sections"
        className="grid grid-cols-2 border-b border-[#1d4b58] bg-[#06141b]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sandbox'}
          onClick={() => setActiveTab('sandbox')}
          className={`py-2 text-[11px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
            activeTab === 'sandbox'
              ? 'bg-[#0b2733] text-[#e8a838] border-b-2 border-[#e8a838]'
              : 'text-[#83aeb4] hover:text-[#d7eef0]'
          }`}
        >
          Sandbox Controls
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'dashboard'}
          onClick={() => setActiveTab('dashboard')}
          className={`py-2 text-[11px] font-extrabold uppercase tracking-wider cursor-pointer transition-colors ${
            activeTab === 'dashboard'
              ? 'bg-[#0b2733] text-[#5ff5e6] border-b-2 border-[#5ff5e6]'
              : 'text-[#83aeb4] hover:text-[#d7eef0]'
          }`}
        >
          Biome Dashboard
        </button>
      </div>

      {activeTab === 'sandbox' ? (
        <div className="p-3.5 flex flex-col gap-3.5 overflow-y-auto">
          {/* Sandbox Toggles */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#8ab7bd] mb-1.5">
              Movement &amp; Survival Overrides
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DEV_FLAGS.map(({ key, label }) => {
                const active = hud.dev[key];
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSetDev(key, !active)}
                    className={`px-2.5 py-1.5 rounded border text-[11px] font-bold uppercase tracking-wider cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#e8a838] border-[#ffd88a] text-[#071a22]'
                        : 'bg-[#06151c] border-[#1f4d5a] text-[#b8dce0] hover:border-[#5ff5e6]'
                    }`}
                  >
                    {label}: {active ? 'ON' : 'OFF'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grants */}
          <div>
            <button
              type="button"
              onClick={onGrantResources}
              className="w-full py-2 rounded bg-[#4cd4b0] hover:bg-[#65e4c2] text-[#051a1c] text-xs font-extrabold uppercase tracking-wider cursor-pointer"
            >
              +150 DNA &amp; +25 All Materials
            </button>
          </div>

          {/* World Teleports */}
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#8ab7bd] mb-1.5">
              World Landmarks
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {TELEPORTS.map((tp) => (
                <button
                  key={tp.spot}
                  type="button"
                  onClick={() => onTeleport(tp.spot)}
                  className="px-2 py-1.5 rounded bg-[#0a222d] hover:bg-[#133848] border border-[#1f4d5a] text-[11px] font-semibold text-[#d7eef0] text-left cursor-pointer"
                >
                  {tp.label}
                </button>
              ))}
            </div>
          </div>

          {/* Stage Skipper */}
          <div className="flex flex-col gap-2.5">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#8ab7bd]">
              Skip to Evolution Stage (All 40 Forms)
            </div>
            {STAGE_GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-1">
                <div className={`text-[10px] font-bold uppercase tracking-wider ${group.accent}`}>
                  {group.title}
                </div>
                <div className="flex flex-col gap-1">
                  {group.forms.map((formId) => {
                    const def = ORGANISM_DEFINITIONS[formId];
                    const isCurrent = hud.formId === formId;
                    return (
                      <button
                        key={formId}
                        type="button"
                        onClick={() => onSkipForm(formId)}
                        className={`px-2.5 py-1.5 rounded border text-left flex items-center justify-between text-[11px] cursor-pointer ${
                          isCurrent
                            ? 'bg-[#103846] border-[#e8a838] text-[#fff0c9] font-bold'
                            : 'bg-[#06151c] border-[#19404b] hover:border-[#5ff5e6] text-[#cbe4e7]'
                        }`}
                      >
                        <span className="truncate">{def.name}</span>
                        <span className="text-[10px] opacity-80 tabular-nums shrink-0 ml-2">
                          {def.stageCode}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div
          role="tabpanel"
          aria-label="Biome Telemetry Dashboard"
          data-testid="dev-biome-dashboard"
          className="p-3.5 flex flex-col gap-3.5 overflow-y-auto"
        >
          {/* Live KPI Row */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-[#051319] border border-[#1c4b59] px-2.5 py-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#8ab7bd]">
                Active Organisms
              </div>
              <div
                className="text-base font-extrabold tabular-nums text-[#5ff5e6]"
                data-testid="telemetry-total-pop"
              >
                {totalOrganisms}
              </div>
            </div>
            <div className="rounded bg-[#051319] border border-[#1c4b59] px-2.5 py-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#8ab7bd]">
                Active Nutrients
              </div>
              <div
                className="text-base font-extrabold tabular-nums text-[#e8a838]"
                data-testid="telemetry-total-nutrients"
              >
                {totalNutrients}
              </div>
            </div>
            <div className="rounded bg-[#051319] border border-[#1c4b59] px-2.5 py-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-[#8ab7bd]">
                Active Biomes
              </div>
              <div className="text-base font-extrabold tabular-nums text-[#4cd4b0]">
                {activeRows.length}
              </div>
            </div>
          </div>

          {/* Chart 1: Population Density Across Active Biomes */}
          <div className="rounded-md bg-[#051319] border border-[#1c4b59] p-3">
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#f7f3e8]">
                Population Density by Active Biome
              </h3>
              <span className="text-[10px] text-[#5ff5e6] uppercase tracking-wider">Live</span>
            </div>
            <div className="w-full h-44 min-w-0">
              <ResponsiveContainer width="100%" height={176}>
                <BarChart data={activeRows} margin={{ top: 6, right: 8, left: -18, bottom: 2 }}>
                  <CartesianGrid stroke="#163b47" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: '#9cc8cd', fontSize: 10 }}
                    axisLine={{ stroke: '#1d4b58' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#8ab7bd', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#06151c',
                      border: '1px solid #2a6776',
                      borderRadius: '6px',
                      fontSize: '11px',
                      color: '#eef7f8',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '10px', color: '#9cc8cd' }} />
                  <Bar
                    dataKey="populationCount"
                    name="Active Organisms"
                    stackId="pop"
                    fill="#5ff5e6"
                    radius={[2, 2, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="koCount"
                    name="Respawning (KO)"
                    stackId="pop"
                    fill="#e67360"
                    radius={[2, 2, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Chart 2: Nutrient & Material Distribution Across Active Biomes */}
          <div className="rounded-md bg-[#051319] border border-[#1c4b59] p-3">
            <div className="flex items-center justify-between mb-1.5">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#f7f3e8]">
                Nutrient Distribution by Active Biome
              </h3>
              <span className="text-[10px] text-[#e8a838] uppercase tracking-wider">
                {hud.biomeLabel}
              </span>
            </div>
            <div className="w-full h-44 min-w-0">
              <ResponsiveContainer width="100%" height={176}>
                <BarChart data={activeRows} margin={{ top: 6, right: 8, left: -18, bottom: 2 }}>
                  <CartesianGrid stroke="#163b47" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="shortLabel"
                    tick={{ fill: '#9cc8cd', fontSize: 10 }}
                    axisLine={{ stroke: '#1d4b58' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#8ab7bd', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#06151c',
                      border: '1px solid #2a6776',
                      borderRadius: '6px',
                      fontSize: '11px',
                      color: '#eef7f8',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '10px', color: '#9cc8cd' }} />
                  <Bar
                    dataKey="microNutrients"
                    name="Spores / Amino / DNA"
                    stackId="nutrients"
                    fill="#e8a838"
                    radius={[0, 0, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="landResources"
                    name="Island Materials"
                    stackId="nutrients"
                    fill="#4cd4b0"
                    radius={[2, 2, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Per-Biome Breakdown Strip */}
          <div className="rounded-md bg-[#051319] border border-[#1c4b59] p-2.5 flex flex-col gap-1">
            <div className="grid grid-cols-4 text-[9px] font-bold uppercase tracking-wider text-[#7aa3a8] pb-1 border-b border-[#163b47]">
              <span>Biome</span>
              <span className="text-right">Pop</span>
              <span className="text-right">Spores/DNA</span>
              <span className="text-right">Materials</span>
            </div>
            {activeRows.map((row) => {
              const isHere = row.biome === hud.biome;
              return (
                <div
                  key={row.biome}
                  className={`grid grid-cols-4 text-[11px] tabular-nums py-0.5 ${
                    isHere ? 'text-[#ffe5ad] font-bold' : 'text-[#bfe0e4]'
                  }`}
                >
                  <span className="truncate">{row.shortLabel}{isHere ? ' *' : ''}</span>
                  <span className="text-right">{row.populationCount}</span>
                  <span className="text-right">{row.microNutrients}</span>
                  <span className="text-right">{row.landResources}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </aside>
  );
}
