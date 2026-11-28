import { ORGANISM_DEFINITIONS, computeEffectiveStats } from '../game/biology';
import type { HudSnapshot, ModalPanel, PlantSeedKind } from '../game/types';

interface HudOverlayProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onOpenModal: (modal: ModalPanel) => void;
  onOpenCellEditor: () => void;
  onToggleDev: () => void;
  onDash: () => void;
  onPrimaryAction: () => void;
  onEatOrGather: () => void;
  onBudClone: () => void;
  onSwitchClone: (targetId?: number) => void;
  onSelectPlantSeed: (seed: PlantSeedKind) => void;
  onPlantFlora: () => void;
}

const DIET_BADGE_MAP: Record<string, { label: string; color: string }> = {
  chemosynthetic: { label: 'Minerals', color: '#8adcf0' },
  photosynthetic: { label: 'Sunlight', color: '#72e69a' },
  herbivore: { label: 'Plants', color: '#6bd685' },
  carnivore: { label: 'Meat', color: '#f27863' },
  omnivore: { label: 'Plants & Meat', color: '#e8a838' },
};

function MeterBar({
  label,
  value,
  max,
  fillHex,
}: {
  label: string;
  value: number;
  max: number;
  fillHex: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 text-[10px] font-bold tracking-wider uppercase text-[#9cc8cd] hud-text-shadow">
        {label}
      </span>
      <div className="relative h-2.5 w-36 rounded-sm bg-[#061820]/92 border border-[#245966]/80 overflow-hidden">
        <div
          className="h-full transition-[width] duration-150"
          style={{ width: `${pct}%`, backgroundColor: fillHex }}
        />
      </div>
      <span className="w-9 text-right text-xs font-bold tabular-nums text-[#eef7f8] hud-text-shadow">
        {Math.round(value)}
      </span>
    </div>
  );
}

export function HudOverlay({
  hud,
  onToggleMute,
  onOpenModal,
  onOpenCellEditor,
  onToggleDev,
  onDash,
  onPrimaryAction,
  onEatOrGather,
  onBudClone,
  onSwitchClone,
  onSelectPlantSeed,
  onPlantFlora,
}: HudOverlayProps) {
  const def = ORGANISM_DEFINITIONS[hud.formId];
  const effective = computeEffectiveStats(hud.formId, hud.traits, hud.cellParts);
  const lowHp = hud.vitals.health / Math.max(1, hud.vitals.maxHealth) < 0.35;
  const dietInfo = DIET_BADGE_MAP[effective.activeDiet] ?? DIET_BADGE_MAP.omnivore;
  const growthPct = Math.max(
    0,
    Math.min(100, Math.round(((hud.growthFactor - 0.72) / (1.18 - 0.72)) * 100))
  );

  const activeDevTags: string[] = [];
  if (hud.dev.fly) activeDevTags.push('FLY');
  if (hud.dev.noClip) activeDevTags.push('NOCLIP');
  if (hud.dev.godMode) activeDevTags.push('GOD');
  if (hud.dev.superSpeed) activeDevTags.push('3X');

  const plantStage = def.lineage === 'plant' ? def.stage : 0;

  let strikeLabel = '[J] Bite';
  if (!def.canAttack) strikeLabel = 'Peaceful';
  else if (def.attackStyle === 'swoop_talon') strikeLabel = '[J] Swoop';
  else if (def.attackStyle === 'maul') strikeLabel = '[J] Maul';
  else if (def.attackStyle === 'spear') strikeLabel = '[J] Strike';

  let gatherLabel = hud.inPetriDish ? '[F] Feed' : '[F] Gather';
  if (hud.lineage === 'plant') gatherLabel = '[F] Plant';

  let controlHint: string;
  if (hud.selectedBuild) {
    controlHint = `Placing ${hud.selectedBuild.replace('_', ' ')} · [T] Rotate · Click / [F] Place`;
  } else if (hud.inPetriDish) {
    controlHint =
      'WASD Swim · [Space] Burst · [J] Bite · [K] Mating Call · [Tab] Evolution Tree';
  } else if (hud.lineage === 'plant') {
    controlHint = def.canRoot
      ? `WASD Drift · [V] Wind Clone · [G] Switch · [1-3] Seed · [F] Plant · [R] ${hud.isRooted ? 'Uproot' : 'Anchor'}`
      : 'WASD Drift · [V] Wind Clone (35 Energy) · [G] Switch · [1-3] Seed · [F] Plant';
  } else if (def.canGlide) {
    controlHint = 'WASD Move · [Hold Space] Flight (Capped) · [J] Talon Swoop · [F] Forage';
  } else if (def.canLeaveWater) {
    controlHint = 'WASD Move · [Space] Dash/Jump · [J] Strike · [F] Gather · [B] Craft/Build';
  } else {
    controlHint = 'Drag/Arrows Look · WASD Swim · Q/E Depth · [Space] Fin Dash · [J] Bite';
  }

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Peripheral critical-HP vignette */}
      {lowHp && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at center, transparent 58%, rgba(168, 28, 28, 0.42) 100%)',
          }}
        />
      )}

      {/* Top-Left Organism Vitals & Biological Telemetry Cluster */}
      <div className="fixed top-4 left-4 w-[316px] max-w-[calc(100vw-2rem)] flex flex-col gap-2 bg-[#071a22]/94 border border-[#225866] rounded-md px-3.5 py-2.5 shadow-[0_6px_20px_rgba(0,0,0,0.45)]">
        <div className="flex items-start justify-between gap-2 border-b border-[#1c4652] pb-1.5">
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-wide text-[#f7f3e8] leading-tight">
              {def.name}
            </div>
            <div className="text-[10px] text-[#8bc5cc] uppercase tracking-wider leading-snug">
              {def.stageCode} · {hud.biomeLabel}
              {!hud.inPetriDish &&
                ` · ${hud.depthMeters > 0 ? `${hud.depthMeters}m Depth` : `${Math.abs(hud.depthMeters)}m Elev`}`}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-widest font-bold" style={{ color: dietInfo.color }}>
              {dietInfo.label} · G{hud.generation}
            </div>
            <div className="text-sm font-extrabold tabular-nums text-[#5ff5e6]" data-testid="hud-dna">
              {Math.round(hud.vitals.dna)} DNA
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <MeterBar label="HP" value={hud.vitals.health} max={hud.vitals.maxHealth} fillHex="#de5b49" />
          <MeterBar label="ENERGY" value={hud.vitals.energy} max={hud.vitals.maxEnergy} fillHex="#4cd4b0" />
          <MeterBar label="FOOD" value={hud.vitals.hunger} max={hud.vitals.maxHunger} fillHex="#e8a838" />
          <MeterBar label="O2" value={hud.vitals.oxygen} max={100} fillHex="#6bc4f0" />
        </div>

        {/* Microcosm physical growth progress bar */}
        {hud.inPetriDish && (
          <div className="flex items-center gap-2 pt-0.5">
            <span className="w-12 text-[9px] font-bold tracking-wider uppercase text-[#8adcf0]">
              SIZE
            </span>
            <div className="relative h-2 flex-1 rounded-sm bg-[#061820] border border-[#245966]/80 overflow-hidden">
              <div
                className="h-full bg-[#72e69a] transition-[width] duration-150"
                style={{ width: `${growthPct}%` }}
              />
            </div>
            <span className="w-9 text-right text-[10px] font-bold tabular-nums text-[#72e69a]">
              {growthPct}%
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-0.5 text-[10px] text-[#9cc8cd] pt-0.5 tabular-nums">
          <span>Size {Math.round(hud.vitals.biomass)}</span>
          <span>Parts {hud.cellParts.length}</span>
          <span>
            {hud.inPetriDish
              ? `${hud.feeding.plantCellsEaten} Plants · ${hud.feeding.meatChunksEaten} Meat`
              : hud.islandDistanceMeters > 0
                ? `Shore ${hud.islandCompass} ${hud.islandDistanceMeters}m`
                : 'Island Shore'}
          </span>
          <span>{Math.round(hud.vitals.temperature)}°C</span>
          {effective.armorReduction >= 0.12 && (
            <span className="text-[#f29d6b] font-semibold">
              Armor {Math.round(effective.armorReduction * 100)}%
            </span>
          )}
          {def.maxDepthMeters != null && !hud.inPetriDish && (
            <span className="text-[#ffba7a]">Max Depth {def.maxDepthMeters}m</span>
          )}
          {def.maxFlightHeight > 0 && (
            <span className="text-[#8adcf0]">Ceiling {def.maxFlightHeight}m</span>
          )}
          {!def.canAttack && (
            <span className="text-[#72e69a] font-semibold">Peaceful</span>
          )}
          {hud.society && (
            <span className="text-[#e8a838]">
              {hud.society.kind}: {hud.society.name}
            </span>
          )}
          {hud.hasSpear && <span className="text-[#ffd27d]">Spear</span>}
          {hud.hasAxe && <span className="text-[#ffd27d]">Cleaver</span>}
          {activeDevTags.length > 0 && (
            <span className="text-[#5ff5e6] font-bold">{activeDevTags.join(' · ')}</span>
          )}
        </div>
      </div>

      {/* Top-Right Compact Utility Buttons */}
      <div className="fixed top-4 right-4 flex flex-wrap justify-end items-center gap-2 pointer-events-auto">
        {hud.lineage !== 'plant' && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Mating Call and Cell Editor (K)"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenCellEditor();
            }}
            className={`h-10 px-3 rounded-md border text-xs font-bold tracking-wider uppercase cursor-pointer transition-colors ${
              hud.matingCallReady
                ? 'bg-[#4cd4b0] border-[#a9ffea] text-[#051a1c]'
                : 'bg-[#071a22]/92 border-[#26606e] text-[#d9f0f2] hover:border-[#5ff5e6]'
            }`}
          >
            Mating Call [K]
          </button>
        )}

        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Evolution Chamber (Tab)"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenModal('evolution');
          }}
          className={`h-10 px-3 rounded-md border text-xs font-bold tracking-wider uppercase flex items-center gap-1.5 cursor-pointer transition-colors ${
            hud.nextEvolutionReady
              ? 'bg-[#e8a838] border-[#ffd88a] text-[#071a22]'
              : 'bg-[#071a22]/92 border-[#26606e] text-[#d9f0f2] hover:border-[#5ff5e6]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M8 3c0 5 8 5 8 10s-8 5-8 8M16 3c0 5-8 5-8 10s8 5 8 8" />
          </svg>
          <span>Evolve [Tab]</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Crafting and Building (B)"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenModal('crafting');
          }}
          className="h-10 px-3 rounded-md bg-[#071a22]/92 border border-[#26606e] hover:border-[#e8a838] text-[#d9f0f2] text-xs font-bold tracking-wider uppercase cursor-pointer"
        >
          Craft [B]
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Open Society Panel (C)"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenModal('society');
          }}
          className="h-10 px-3 rounded-md bg-[#071a22]/92 border border-[#26606e] hover:border-[#e8a838] text-[#d9f0f2] text-xs font-bold tracking-wider uppercase cursor-pointer"
        >
          Society [C]
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Toggle Developer Sandbox Menu (F9)"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDev();
          }}
          className={`h-10 px-3 rounded-md border text-xs font-bold tracking-wider uppercase cursor-pointer transition-colors ${
            hud.devOpen
              ? 'bg-[#e8a838] border-[#ffd88a] text-[#071a22]'
              : 'bg-[#071a22]/92 border-[#26606e] hover:border-[#e8a838] text-[#d9f0f2]'
          }`}
        >
          Dev [F9]
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="w-10 h-10 rounded-md bg-[#071a22]/92 border border-[#26606e] hover:border-[#5ff5e6] text-[#d9f0f2] flex items-center justify-center cursor-pointer"
        >
          {hud.muted ? (
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" />
            </svg>
          )}
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause Game (Esc)"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenModal('pause');
          }}
          className="w-10 h-10 rounded-md bg-[#071a22]/92 border border-[#26606e] hover:border-[#5ff5e6] text-[#d9f0f2] flex items-center justify-center cursor-pointer"
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
      </div>

      {/* Plant Lineage RTS Colony & Botanical Planting Dock */}
      {hud.lineage === 'plant' && (
        <aside
          aria-label="Plant Colony RTS Controls"
          data-testid="plant-rts-dock"
          className="fixed bottom-4 left-4 w-72 rounded-md bg-[#061816]/94 border border-[#2f6e49] p-3 shadow-xl pointer-events-auto flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between border-b border-[#1c4b36] pb-1.5">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#72e69a]">
                Colony Wind-Clones
              </div>
              <div className="text-[10px] text-[#9acdb3]">
                {hud.plantClones.length || 1}/8 Active · Flora Planted: {hud.plantedFloraCount}
              </div>
            </div>
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#bfe8cc] bg-[#103824] px-1.5 py-0.5 rounded">
              Peaceful
            </span>
          </div>

          {/* Bud & Switch Clone Controls */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onBudClone();
              }}
              className="px-2 py-1.5 rounded bg-[#2b7a4b] hover:bg-[#37945c] text-[#eefcf3] text-[10px] font-bold uppercase tracking-wider cursor-pointer"
            >
              [V] Wind Clone
            </button>
            <button
              type="button"
              tabIndex={-1}
              disabled={hud.plantClones.length < 2}
              onClick={(e) => {
                e.currentTarget.blur();
                onSwitchClone();
              }}
              className="px-2 py-1.5 rounded bg-[#0c2d23] hover:bg-[#144737] disabled:opacity-45 border border-[#2a6646] text-[#c7f2d6] text-[10px] font-bold uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed"
            >
              [G] Switch Clone
            </button>
          </div>

          {/* Clone Switcher List */}
          {hud.plantClones.length > 0 && (
            <div className="flex flex-col gap-1 max-h-28 overflow-y-auto" data-testid="plant-clone-list">
              {hud.plantClones.map((clone) => (
                <button
                  key={clone.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSwitchClone(clone.id);
                  }}
                  className={`px-2 py-1 rounded border text-left flex items-center justify-between text-[10px] cursor-pointer ${
                    clone.isActive
                      ? 'bg-[#13422b] border-[#72e69a] text-[#eefcf3] font-bold'
                      : 'bg-[#071e18] border-[#1c4b36] hover:border-[#59b87d] text-[#a7d4b8]'
                  }`}
                >
                  <span className="truncate">
                    #{clone.id} · {clone.biomeLabel}
                  </span>
                  <span className="tabular-nums shrink-0 ml-1">
                    {Math.round(clone.hp)}/{Math.round(clone.maxHp)} HP
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Seed Selector + Plant Button (P3=sea_moss, P4=kelp_stalk, P5=island_flora) */}
          <div className="border-t border-[#1c4b36] pt-2 flex flex-col gap-1.5">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#9acdb3]">
              Plant Seeds Anywhere
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'sea_moss', label: 'Moss [1]', minStage: 3 },
                  { id: 'kelp_stalk', label: 'Kelp [2]', minStage: 4 },
                  { id: 'island_flora', label: 'Flora [3]', minStage: 5 },
                ] as const
              ).map((seed) => {
                const unlocked = plantStage >= seed.minStage;
                const selected = hud.selectedPlantSeed === seed.id;
                return (
                  <button
                    key={seed.id}
                    type="button"
                    tabIndex={-1}
                    disabled={!unlocked}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectPlantSeed(seed.id);
                    }}
                    className={`px-1.5 py-1 rounded border text-[9px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      selected && unlocked
                        ? 'bg-[#e8a838] border-[#ffd88a] text-[#071a22]'
                        : 'bg-[#071e18] border-[#1f533c] text-[#bce6cb]'
                    }`}
                  >
                    {seed.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              tabIndex={-1}
              disabled={plantStage < 3}
              onClick={(e) => {
                e.currentTarget.blur();
                onPlantFlora();
              }}
              className="w-full py-1.5 rounded bg-[#4cd4b0] hover:bg-[#65e4c2] disabled:bg-[#0c2620] disabled:text-[#587c6e] text-[#051a1c] text-[10px] font-extrabold uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed"
            >
              {plantStage < 3
                ? 'Unlocks at Wind-Drift Algae (P3)'
                : '[F] Plant Selected Seed (12 Energy)'}
            </button>
          </div>
        </aside>
      )}

      {/* Bottom-Center Gamer Action Dock + Alert Toast */}
      <div className="fixed bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 max-w-[calc(100vw-2rem)]">
        {hud.alertText && (
          <div className="px-4 py-1.5 rounded bg-[#071a22]/94 border border-[#e8a838]/80 text-xs font-semibold tracking-wide text-[#ffe5ad] shadow-md text-center">
            {hud.alertText}
          </div>
        )}

        {/* Clickable Gamer-Ready Hotbar */}
        <div
          className="flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#061820]/94 border border-[#1f5260] shadow-lg pointer-events-auto"
          data-testid="gamer-action-dock"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="Dash or Boost (Space)"
            onClick={(e) => {
              e.currentTarget.blur();
              onDash();
            }}
            className="px-2.5 py-1 rounded bg-[#0c2c38] hover:bg-[#144354] border border-[#2a6b7d] text-[10px] font-extrabold uppercase tracking-wider text-[#d9f4f6] cursor-pointer"
          >
            [Space] Dash
          </button>

          <button
            type="button"
            tabIndex={-1}
            disabled={!def.canAttack}
            aria-label={strikeLabel}
            onClick={(e) => {
              e.currentTarget.blur();
              onPrimaryAction();
            }}
            className={`px-2.5 py-1 rounded border text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
              def.canAttack
                ? 'bg-[#2c1b1a] hover:bg-[#422624] border-[#8c463d] text-[#ffd4cb] cursor-pointer'
                : 'bg-[#0a221d] border-[#1c4b36] text-[#72e69a] cursor-default'
            }`}
          >
            {strikeLabel}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={gatherLabel}
            onClick={(e) => {
              e.currentTarget.blur();
              onEatOrGather();
            }}
            className="px-2.5 py-1 rounded bg-[#0e2d24] hover:bg-[#154537] border border-[#2d785b] text-[10px] font-extrabold uppercase tracking-wider text-[#bbf5d6] cursor-pointer"
          >
            {gatherLabel}
          </button>

          {(hud.inPetriDish || hud.lineage !== 'plant') && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Mating Call Cell Editor (K)"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenCellEditor();
              }}
              className={`px-2.5 py-1 rounded border text-[10px] font-extrabold uppercase tracking-wider cursor-pointer ${
                hud.matingCallReady
                  ? 'bg-[#4cd4b0] border-[#a9ffea] text-[#051a1c]'
                  : 'bg-[#0b2733] hover:bg-[#123d4f] border-[#296878] text-[#8bece0]'
              }`}
            >
              [K] Mating Call
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-label="Evolution Chamber (Tab)"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenModal('evolution');
            }}
            className={`px-2.5 py-1 rounded border text-[10px] font-extrabold uppercase tracking-wider cursor-pointer ${
              hud.nextEvolutionReady
                ? 'bg-[#e8a838] border-[#ffd88a] text-[#071a22]'
                : 'bg-[#0b2733] hover:bg-[#123d4f] border-[#296878] text-[#f2d085]'
            }`}
          >
            [Tab] Evolve
          </button>
        </div>

        <div className="px-3 py-0.5 rounded bg-[#061820]/88 border border-[#1d4a57]/75 text-[10px] tracking-wider text-[#aad1d6] text-center">
          {controlHint}
        </div>
      </div>
    </div>
  );
}
