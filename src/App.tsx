import { useEffect, useRef, useState } from 'react';
import { CellEditorModal } from './components/CellEditorModal';
import { CraftingModal, SocietyModal } from './components/CraftingSocietyModal';
import { DevModal } from './components/DevModal';
import { EvolutionModal } from './components/EvolutionModal';
import { GameOverModal, PauseModal } from './components/GameModals';
import { HudOverlay } from './components/HudOverlay';
import { TitleScreen } from './components/TitleScreen';
import { computeDynamicPopulationCapacities } from './game/biology';
import { GenesisEngine } from './game/engine';
import type {
  CellPartId,
  DevSettings,
  HudSnapshot,
  ModalPanel,
  OrganismFormId,
  TeleportSpot,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  activeModal: 'none',
  formId: 'microbe_prokaryote',
  lineage: 'undecided',
  generation: 1,
  biome: 'petri_dish',
  biomeLabel: 'Primordial Soup Microcosm',
  depthMeters: 0,
  islandCompass: 'N',
  islandDistanceMeters: 0,
  inPetriDish: true,
  vitals: {
    health: 40,
    maxHealth: 40,
    energy: 90,
    maxEnergy: 90,
    hunger: 100,
    maxHunger: 100,
    oxygen: 100,
    temperature: 25,
    dna: 0,
    biomass: 6,
  },
  traits: [],
  cellParts: [],
  feeding: {
    plantCellsEaten: 0,
    meatChunksEaten: 0,
    mineralsAbsorbed: 0,
    dnaOrbsCollected: 0,
    stageSurvivalSec: 0,
  },
  growthFactor: 0.72,
  matingCallReady: false,
  nextEvolutionReady: false,
  inventory: {
    driftwood: 0,
    flint: 0,
    kelpFiber: 0,
    tropicalFruit: 0,
    basaltStone: 0,
    amberResin: 0,
  },
  hasSpear: false,
  hasAxe: false,
  selectedBuild: null,
  isRooted: false,
  isGliding: false,
  plantClones: [],
  activeCloneId: null,
  selectedPlantSeed: 'sea_moss',
  plantedFloraCount: 0,
  population: computeDynamicPopulationCapacities(32, { microbe_prokaryote: 10 }),
  society: null,
  alertText: null,
  muted: false,
  survivalSeconds: 0,
  bestBiomass: 6,
  nutrientsEaten: 0,
  creaturesDefeated: 0,
  structuresBuilt: 0,
  deathReason: null,
  dev: { fly: false, noClip: false, godMode: false, superSpeed: false },
  devOpen: false,
  biomeTelemetry: [],
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GenesisEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GenesisEngine(mount, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => engineRef.current?.startGame();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleOpenModal = (m: ModalPanel) => engineRef.current?.openModal(m);
  const handleOpenCellEditor = () => engineRef.current?.openCellEditor();
  const handleEquipPart = (partId: CellPartId) => engineRef.current?.equipCellPart(partId);
  const handleEvolve = (f: OrganismFormId) => engineRef.current?.evolveTo(f);
  const handleUnlockTrait = (t: string) => engineRef.current?.unlockTrait(t);
  const handleCraft = (r: string) => engineRef.current?.craftRecipe(r);
  const handleCreateSociety = (n: string) => engineRef.current?.formSociety(n);
  const handleToggleDev = () => engineRef.current?.toggleDevPanel();
  const handleSetDev = (key: keyof DevSettings, value: boolean) =>
    engineRef.current?.setDevSetting(key, value);
  const handleSkipForm = (f: OrganismFormId) => engineRef.current?.devSkipToForm(f);
  const handleGrantResources = () => engineRef.current?.devGrantResources();
  const handleTeleport = (spot: TeleportSpot) => engineRef.current?.devTeleport(spot);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#04141d]">
      {/* Isolated WebGL canvas container — never re-rendered by HUD updates */}
      <div
        ref={canvasMountRef}
        data-testid="genesis-canvas-mount"
        className="absolute inset-0 w-full h-full"
      />

      {hud.phase === 'title' && <TitleScreen onStart={handleStart} />}

      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <HudOverlay
          hud={hud}
          onToggleMute={handleToggleMute}
          onOpenModal={handleOpenModal}
          onOpenCellEditor={handleOpenCellEditor}
          onToggleDev={handleToggleDev}
          onDash={() => engineRef.current?.triggerDash()}
          onPrimaryAction={() => engineRef.current?.triggerPrimaryAction()}
          onEatOrGather={() => engineRef.current?.triggerEatOrGather()}
          onBudClone={() => engineRef.current?.budPlantClone()}
          onSwitchClone={(id) => engineRef.current?.switchToPlantClone(id)}
          onSelectPlantSeed={(seed) => engineRef.current?.selectPlantSeed(seed)}
          onPlantFlora={() => engineRef.current?.plantFloraAtPlayer()}
        />
      )}

      {hud.devOpen && (hud.phase === 'playing' || hud.phase === 'paused') && (
        <DevModal
          hud={hud}
          onClose={handleToggleDev}
          onSetDev={handleSetDev}
          onSkipForm={handleSkipForm}
          onGrantResources={handleGrantResources}
          onTeleport={handleTeleport}
        />
      )}

      {hud.phase === 'paused' && hud.activeModal === 'pause' && (
        <PauseModal
          hud={hud}
          onResume={() => handleOpenModal('none')}
          onRestart={() => engineRef.current?.restartFresh()}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {hud.phase === 'paused' && hud.activeModal === 'cell_editor' && (
        <CellEditorModal
          hud={hud}
          onEquipPart={handleEquipPart}
          onClose={() => handleOpenModal('none')}
        />
      )}

      {hud.phase === 'paused' && hud.activeModal === 'evolution' && (
        <EvolutionModal
          hud={hud}
          onEvolve={handleEvolve}
          onUnlockTrait={handleUnlockTrait}
          onClose={() => handleOpenModal('none')}
        />
      )}

      {hud.phase === 'paused' && hud.activeModal === 'crafting' && (
        <CraftingModal
          hud={hud}
          onCraft={handleCraft}
          onClose={() => handleOpenModal('none')}
        />
      )}

      {hud.phase === 'paused' && hud.activeModal === 'society' && (
        <SocietyModal
          hud={hud}
          onCreateSociety={handleCreateSociety}
          onClose={() => handleOpenModal('none')}
        />
      )}

      {hud.phase === 'gameover' && (
        <GameOverModal
          hud={hud}
          onInheritNextGen={() => engineRef.current?.respawnNextGeneration()}
          onRestartFresh={() => engineRef.current?.restartFresh()}
        />
      )}
    </div>
  );
}
