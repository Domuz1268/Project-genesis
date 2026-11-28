import { useState } from 'react';
import { CRAFTING_RECIPES, canAffordRecipe } from '../game/biology';
import type { HudSnapshot } from '../game/types';

interface CraftingModalProps {
  hud: HudSnapshot;
  onCraft: (recipeId: string) => void;
  onClose: () => void;
}

const COST_LABELS: Record<string, string> = {
  driftwood: 'Driftwood',
  flint: 'Flint',
  kelpFiber: 'Fiber',
  tropicalFruit: 'Fruit',
  basaltStone: 'Basalt',
  amberResin: 'Resin',
};

export function CraftingModal({ hud, onCraft, onClose }: CraftingModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030e14]/78 p-4">
      <div className="w-full max-w-3xl rounded-lg bg-[#081c25] border border-[#2a6776] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1c4c59] bg-[#06151c]">
          <div>
            <h2 className="text-base font-extrabold tracking-wider uppercase text-[#f7f3e8]">
              Crafting &amp; Island Building
            </h2>
            <p className="text-xs text-[#91c4ca] tabular-nums">
              Driftwood: {hud.inventory.driftwood} · Flint: {hud.inventory.flint} · Fiber: {hud.inventory.kelpFiber} · Fruit: {hud.inventory.tropicalFruit} · Basalt: {hud.inventory.basaltStone} · Resin: {hud.inventory.amberResin}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-[#113340] hover:bg-[#194a5c] text-xs font-bold uppercase text-[#e2f2f4] cursor-pointer"
          >
            Close [B]
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto">
          {CRAFTING_RECIPES.map((recipe) => {
            const lineageMatch = recipe.requiredLineage === 'any' || recipe.requiredLineage === hud.lineage;
            const affordable = canAffordRecipe(hud.inventory, recipe);
            const costText = Object.entries(recipe.costs)
              .map(([k, v]) => `${v} ${COST_LABELS[k] ?? k}`)
              .join(' · ');

            return (
              <div
                key={recipe.id}
                className="rounded-md p-3.5 bg-[#06161e] border border-[#1c4b59] flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#f7f3e8]">{recipe.name}</span>
                    <span className="text-[10px] uppercase tracking-wider text-[#e8a838]">
                      {recipe.requiredLineage}
                    </span>
                  </div>
                  <div className="text-xs text-[#9ac7cd] mt-0.5">{recipe.roleClue}</div>
                  <div className="text-[11px] text-[#78a6ac] mt-1.5 tabular-nums">Cost: {costText}</div>
                </div>
                <button
                  type="button"
                  disabled={!lineageMatch || !affordable}
                  onClick={() => onCraft(recipe.id)}
                  className={`w-full py-1.5 rounded text-xs font-bold uppercase tracking-wider ${
                    lineageMatch && affordable
                      ? 'bg-[#e8a838] hover:bg-[#f2b84b] text-[#071a22] cursor-pointer'
                      : 'bg-[#0c2631] text-[#5c8087] cursor-not-allowed'
                  }`}
                >
                  {!lineageMatch ? `Requires ${recipe.requiredLineage} Lineage` : affordable ? 'Craft / Prepare' : 'Gather More'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface SocietyModalProps {
  hud: HudSnapshot;
  onCreateSociety: (name: string) => void;
  onClose: () => void;
}

export function SocietyModal({ hud, onCreateSociety, onClose }: SocietyModalProps) {
  const [name, setName] = useState('');
  const expectedKind = hud.lineage === 'animal' ? 'Pack' : hud.lineage === 'plant' ? 'Colony' : 'Clan';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030e14]/78 p-4">
      <div className="w-full max-w-lg rounded-lg bg-[#081c25] border border-[#2a6776] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1c4c59] bg-[#06151c]">
          <h2 className="text-base font-extrabold tracking-wider uppercase text-[#f7f3e8]">
            Player Societies — {expectedKind}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-[#113340] hover:bg-[#194a5c] text-xs font-bold uppercase text-[#e2f2f4] cursor-pointer"
          >
            Close [C]
          </button>
        </div>

        <div className="p-6 flex flex-col gap-4">
          {hud.society ? (
            <div className="rounded-md p-4 bg-[#06161e] border border-[#2a6776] flex flex-col gap-2">
              <div className="text-xs uppercase tracking-widest text-[#e8a838]">
                Active {hud.society.kind}
              </div>
              <div className="text-xl font-extrabold text-[#f7f3e8]">{hud.society.name}</div>
              <div className="text-xs text-[#9ec7cc]">
                Leader: {hud.society.leaderName} · Members: {hud.society.memberCount} · Territory Totems:{' '}
                <span className="tabular-nums font-bold text-[#5ff5e6]">{hud.society.territoryMarkers}</span>
              </div>
              <p className="text-xs text-[#83aeb4] mt-1">
                Craft a Territory Totem [B] and place it on the island or reef to expand your {hud.society.kind.toLowerCase()} territory.
              </p>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) onCreateSociety(name);
              }}
              className="flex flex-col gap-3"
            >
              <p className="text-xs text-[#b6d6da] leading-relaxed">
                Start your own player-led <strong className="text-[#e8a838]">{expectedKind}</strong> to
                claim island territory, place totems, and survive together.
              </p>
              <label className="text-xs font-bold uppercase tracking-wider text-[#91c4ca]" htmlFor="society-name-input">
                {expectedKind} Name
              </label>
              <input
                id="society-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={`Enter ${expectedKind} name...`}
                maxLength={24}
                className="px-3.5 py-2.5 rounded bg-[#051218] border border-[#255a68] text-sm text-[#f7f3e8] focus:outline-none focus:border-[#5ff5e6]"
              />
              <button
                type="submit"
                disabled={!name.trim()}
                className="py-2.5 rounded bg-[#e8a838] hover:bg-[#f2b84b] disabled:bg-[#0e2a36] disabled:text-[#5c8087] text-[#071a22] font-bold uppercase tracking-wider text-xs cursor-pointer"
              >
                Found {expectedKind}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
