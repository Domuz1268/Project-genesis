import { ORGANISM_DEFINITIONS } from '../game/biology';
import type { HudSnapshot } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({ hud, onResume, onRestart, onTitle }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030e14]/78 p-4">
      <div className="w-full max-w-sm rounded-lg bg-[#081c25] border border-[#2a6776] p-6 shadow-2xl flex flex-col gap-5">
        <div>
          <div className="text-[11px] uppercase tracking-widest text-[#e8a838]">Simulation Paused</div>
          <h2 className="text-xl font-extrabold text-[#f7f3e8] mt-0.5">
            {ORGANISM_DEFINITIONS[hud.formId].name}
          </h2>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center bg-[#051319] border border-[#1a434f] rounded p-3">
          <div>
            <div className="text-[10px] uppercase text-[#82aeb4]">Time</div>
            <div className="text-sm font-bold tabular-nums text-[#f7f3e8]">{hud.survivalSeconds}s</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#82aeb4]">Size</div>
            <div className="text-sm font-bold tabular-nums text-[#5ff5e6]">{Math.round(hud.vitals.biomass)}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#82aeb4]">Gen</div>
            <div className="text-sm font-bold tabular-nums text-[#e8a838]">{hud.generation}</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 rounded bg-[#e8a838] hover:bg-[#f2b84b] text-[#071a22] font-bold uppercase tracking-wider text-xs cursor-pointer"
          >
            Resume Survival
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 rounded bg-[#10323f] hover:bg-[#17485a] text-[#e2f2f4] font-bold uppercase tracking-wider text-xs cursor-pointer"
          >
            Re-Seed Primordial Cell
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 rounded bg-[#071b24] border border-[#1f515e] hover:border-[#5ff5e6] text-[#9ec7cc] font-bold uppercase tracking-wider text-xs cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  hud: HudSnapshot;
  onInheritNextGen: () => void;
  onRestartFresh: () => void;
}

export function GameOverModal({ hud, onInheritNextGen, onRestartFresh }: GameOverModalProps) {
  const def = ORGANISM_DEFINITIONS[hud.formId];
  const slot = hud.population[hud.formId];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030e14]/84 p-4">
      <div className="w-full max-w-md rounded-lg bg-[#081c25] border border-[#a84232] p-6 shadow-2xl flex flex-col gap-5">
        <div>
          <div className="text-[11px] uppercase tracking-widest text-[#e67360]">Organism Perished</div>
          <h2 className="text-xl font-extrabold text-[#f7f3e8] mt-1">
            Lineage Inheritance — Generation {hud.generation + 1}
          </h2>
          <p className="text-xs text-[#cf9f97] mt-1">
            {hud.deathReason ?? 'Ran out of health or energy'}
          </p>
        </div>

        <div className="rounded bg-[#051319] border border-[#1a434f] p-3 text-xs text-[#b5d4d8] leading-relaxed">
          Your <strong className="text-[#e8a838]">{def.name}</strong> species stays alive in the world (
          <span className="tabular-nums">{slot?.occupied}/{slot?.capacity}</span>). Continue as the next
          generation with your unlocked path and bonus traits.
        </div>

        <div className="grid grid-cols-3 gap-2 text-center bg-[#051319] border border-[#1a434f] rounded p-3">
          <div>
            <div className="text-[10px] uppercase text-[#82aeb4]">Survived</div>
            <div className="text-sm font-bold tabular-nums text-[#f7f3e8]">{hud.survivalSeconds}s</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#82aeb4]">Peak Size</div>
            <div className="text-sm font-bold tabular-nums text-[#5ff5e6]">{hud.bestBiomass}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase text-[#82aeb4]">Food Eaten</div>
            <div className="text-sm font-bold tabular-nums text-[#e8a838]">{hud.nutrientsEaten}</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onInheritNextGen}
            className="w-full py-2.5 rounded bg-[#e8a838] hover:bg-[#f2b84b] text-[#071a22] font-bold uppercase tracking-wider text-xs cursor-pointer"
          >
            Spawn Generation {hud.generation + 1}
          </button>
          <button
            type="button"
            onClick={onRestartFresh}
            className="w-full py-2.5 rounded bg-[#10323f] hover:bg-[#17485a] text-[#e2f2f4] font-bold uppercase tracking-wider text-xs cursor-pointer"
          >
            Re-Seed Primordial Cell
          </button>
        </div>
      </div>
    </div>
  );
}
