import { useState } from 'react';
import {
  CELL_PARTS,
  CELL_PART_CATEGORIES,
  CELL_PART_LIST,
  ORGANISM_DEFINITIONS,
  computeEffectiveStats,
  resolveActiveDiet,
} from '../game/biology';
import type { CellPartCategory, CellPartId, HudSnapshot } from '../game/types';

interface CellEditorModalProps {
  hud: HudSnapshot;
  onEquipPart: (partId: CellPartId) => void;
  onClose: () => void;
}

const DIET_LABELS: Record<string, { label: string; color: string }> = {
  chemosynthetic: { label: 'Minerals', color: '#8adcf0' },
  photosynthetic: { label: 'Sunlight & Plants', color: '#72e69a' },
  herbivore: { label: 'Plants Only', color: '#6bd685' },
  carnivore: { label: 'Meat & Prey', color: '#f27863' },
  omnivore: { label: 'Plants & Meat', color: '#e8a838' },
};

const CATEGORY_SHORT_LABELS: Record<CellPartCategory, string> = {
  mouth: 'Mouths',
  eye: 'Eyes',
  flagellum: 'Tails',
  spike: 'Spikes',
  organelle: 'Organs',
};

function CellPreviewSvg({ hud }: { hud: HudSnapshot }) {
  const def = ORGANISM_DEFINITIONS[hud.formId];
  const parts = hud.cellParts;
  const hasPart = (id: CellPartId) => parts.includes(id);

  const hasSingleFlagellum = hasPart('flagellum_single');
  const hasTwinFlagella = hasPart('flagellum_twin');
  const hasCilia = hasPart('cilia_fringe');
  const hasOcellus = hasPart('eye_ocellus');
  const hasCompound = hasPart('eye_compound');
  const hasVorSpike = hasPart('spike_anterior');
  const hasLatSpike = hasPart('spike_lateral');
  const hasChloroplast = hasPart('org_chloroplast') || def.diet === 'photosynthetic';
  const hasMitochondria = hasPart('org_mitochondria');
  const hasNucleus = def.hasNucleus || hasPart('org_nucleus');

  const activeMouth = parts.find((p) => CELL_PARTS[p]?.category === 'mouth');

  return (
    <svg
      viewBox="0 0 320 230"
      className="w-full h-56 rounded-md bg-[#04141d] border border-[#1a4957]"
      role="img"
      aria-label="Cell Body Preview"
    >
      <defs>
        <radialGradient id="soupBg" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="#0a3345" />
          <stop offset="100%" stopColor="#031118" />
        </radialGradient>
        <radialGradient id="cellGel" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#58dfd0" stopOpacity="0.45" />
          <stop offset="65%" stopColor="#1b8c8e" stopOpacity="0.62" />
          <stop offset="100%" stopColor="#0d505b" stopOpacity="0.82" />
        </radialGradient>
      </defs>

      <rect width="320" height="230" fill="url(#soupBg)" />
      {/* Subtle depth bubbles */}
      <circle cx="42" cy="48" r="7" fill="#46c2cc" fillOpacity="0.14" />
      <circle cx="276" cy="56" r="11" fill="#46c2cc" fillOpacity="0.12" />
      <circle cx="255" cy="184" r="6" fill="#46c2cc" fillOpacity="0.14" />
      <circle cx="64" cy="178" r="9" fill="#46c2cc" fillOpacity="0.11" />

      {/* Flagella & Cilia (Tail / Left side = Posterior, creature faces Right) */}
      {hasSingleFlagellum && (
        <path
          d="M 96 115 Q 64 96, 40 118 T 10 112"
          fill="none"
          stroke="#6cefe0"
          strokeWidth="4"
          strokeLinecap="round"
        />
      )}
      {hasTwinFlagella && (
        <g stroke="#7af5e8" strokeWidth="3.5" fill="none" strokeLinecap="round">
          <path d="M 98 104 Q 64 78, 34 95 T 10 84" />
          <path d="M 98 126 Q 64 152, 34 135 T 10 146" />
        </g>
      )}
      {hasCilia && (
        <g stroke="#8be7de" strokeWidth="2.2" strokeLinecap="round">
          {[116, 134, 152, 170, 188, 204].map((x) => (
            <g key={x}>
              <line x1={x} y1="70" x2={x - 6} y2="57" />
              <line x1={x} y1="160" x2={x - 6} y2="173" />
            </g>
          ))}
        </g>
      )}

      {/* Lateral Defense Spikes */}
      {hasLatSpike && (
        <g fill="#f0c878" stroke="#6d4714" strokeWidth="1">
          <polygon points="145,70 138,44 157,68" />
          <polygon points="182,71 182,42 195,72" />
          <polygon points="145,160 138,186 157,162" />
          <polygon points="182,159 182,188 195,158" />
        </g>
      )}

      {/* Anterior Keratin Lance */}
      {hasVorSpike && (
        <polygon
          points="224,107 278,115 224,123"
          fill="#f6cf7f"
          stroke="#754911"
          strokeWidth="1.4"
        />
      )}

      {/* Translucent Amoeba Soft-Body Membrane */}
      <path
        d="M 102 115 C 98 84, 128 67, 164 68 C 198 69, 226 86, 228 115 C 226 144, 198 161, 164 162 C 128 163, 98 146, 102 115 Z"
        fill="url(#cellGel)"
        stroke="#7ff5ea"
        strokeWidth="2.4"
      />
      <path
        d="M 110 115 C 108 92, 132 76, 164 77 C 194 78, 217 92, 219 115 C 217 138, 194 152, 164 153 C 132 154, 108 138, 110 115 Z"
        fill="none"
        stroke="#c6fff9"
        strokeOpacity="0.3"
        strokeWidth="1.2"
      />

      {/* Internal Organelles */}
      {hasChloroplast && (
        <g fill="#59e27e" fillOpacity="0.88" stroke="#186032" strokeWidth="1">
          <ellipse cx="136" cy="96" rx="11" ry="6" transform="rotate(-18 136 96)" />
          <ellipse cx="142" cy="136" rx="11" ry="6" transform="rotate(15 142 136)" />
          <ellipse cx="186" cy="134" rx="10" ry="5.5" transform="rotate(-22 186 134)" />
        </g>
      )}

      {hasMitochondria && (
        <g fill="#f08949" fillOpacity="0.9" stroke="#6f2d0d" strokeWidth="1">
          <ellipse cx="185" cy="94" rx="10" ry="5.5" transform="rotate(24 185 94)" />
          <ellipse cx="122" cy="116" rx="8" ry="4.5" transform="rotate(-12 122 116)" />
        </g>
      )}

      {hasNucleus ? (
        <g>
          <circle cx="160" cy="115" r="20" fill="#a97bf5" fillOpacity="0.48" stroke="#dcbfff" strokeWidth="1.6" />
          <circle cx="157" cy="113" r="8" fill="#ebd9ff" fillOpacity="0.82" />
        </g>
      ) : (
        <path
          d="M 148 112 Q 160 101, 170 115 T 155 123"
          fill="none"
          stroke="#98f5eb"
          strokeOpacity="0.65"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      )}

      {/* Anterior Mouth / Feeding Apparatus */}
      {activeMouth === 'mouth_chemo' && (
        <path
          d="M 225 108 L 244 103 L 244 127 L 225 122 Z"
          fill="#62d7eb"
          stroke="#104957"
          strokeWidth="1.2"
        />
      )}
      {activeMouth === 'mouth_filter' && (
        <g stroke="#7ff59c" strokeWidth="2.4" strokeLinecap="round">
          <path d="M 224 105 Q 246 98, 248 109" fill="none" />
          <path d="M 226 115 Q 250 115, 250 115" fill="none" />
          <path d="M 224 125 Q 246 132, 248 121" fill="none" />
        </g>
      )}
      {activeMouth === 'mouth_proboscis' && (
        <g>
          <rect x="224" y="111" width="38" height="8" rx="4" fill="#e8a838" stroke="#5f3a07" strokeWidth="1" />
          <circle cx="263" cy="115" r="4.5" fill="#ffd98a" />
        </g>
      )}
      {activeMouth === 'mouth_mandible' && (
        <g fill="#e6644f" stroke="#5a170e" strokeWidth="1.2">
          <path d="M 222 103 Q 252 96, 256 112 Q 240 110, 224 111 Z" />
          <path d="M 222 127 Q 252 134, 256 118 Q 240 120, 224 119 Z" />
        </g>
      )}

      {/* Eyes */}
      {hasOcellus && (
        <g>
          <circle cx="204" cy="96" r="6" fill="#fff7df" stroke="#163c47" strokeWidth="1.5" />
          <circle cx="206" cy="96" r="2.8" fill="#102026" />
          <circle cx="204" cy="134" r="6" fill="#fff7df" stroke="#163c47" strokeWidth="1.5" />
          <circle cx="206" cy="134" r="2.8" fill="#102026" />
        </g>
      )}
      {hasCompound && (
        <g>
          <line x1="198" y1="90" x2="214" y2="78" stroke="#6cefe0" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="198" y1="140" x2="214" y2="152" stroke="#6cefe0" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="216" cy="77" r="7.5" fill="#fff4cf" stroke="#183f4a" strokeWidth="1.5" />
          <circle cx="218" cy="77" r="3.5" fill="#122129" />
          <circle cx="216" cy="153" r="7.5" fill="#fff4cf" stroke="#183f4a" strokeWidth="1.5" />
          <circle cx="218" cy="153" r="3.5" fill="#122129" />
        </g>
      )}

      {/* Orientation label */}
      <text x="12" y="216" fill="#6ca4ab" fontSize="10" fontWeight="700" letterSpacing="1.2">
        BACK (TAIL)
      </text>
      <text x="234" y="216" fill="#6ca4ab" fontSize="10" fontWeight="700" letterSpacing="1.2">
        FRONT (HEAD)
      </text>
    </svg>
  );
}

export function CellEditorModal({ hud, onEquipPart, onClose }: CellEditorModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<CellPartCategory>('mouth');
  const def = ORGANISM_DEFINITIONS[hud.formId];
  const stats = computeEffectiveStats(hud.formId, hud.traits, hud.cellParts);
  const activeDiet = resolveActiveDiet(def.diet, hud.cellParts);
  const dietMeta = DIET_LABELS[activeDiet] ?? DIET_LABELS.omnivore;

  const activeCategoryMeta =
    CELL_PART_CATEGORIES.find((c) => c.category === selectedCategory) ?? CELL_PART_CATEGORIES[0];
  const categoryParts = CELL_PART_LIST.filter((p) => p.category === selectedCategory);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#020d13]/86 p-3 md:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Mating Call and Cell Editor"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-lg bg-[#071c25] border border-[#2d7282] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#1c4d5b] bg-[#05141b]">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-base md:text-lg font-extrabold tracking-wider uppercase text-[#f7f3e8]">
                Mating Call · Cell Editor
              </h2>
              <span className="px-2 py-0.5 rounded bg-[#0e3442] border border-[#2a6e80] text-[10px] font-bold uppercase tracking-wider text-[#5ff5e6]">
                {def.eraLabel}
              </span>
              <span
                className="px-2 py-0.5 rounded bg-[#071f27] border border-[#1d5160] text-[10px] font-bold uppercase tracking-wider"
                style={{ color: dietMeta.color }}
              >
                Diet: {dietMeta.label}
              </span>
            </div>
            <p className="text-xs text-[#91c4ca] mt-0.5">
              Available DNA:{' '}
              <span className="font-extrabold text-[#5ff5e6] tabular-nums" data-testid="editor-dna">
                {Math.round(hud.vitals.dna)}
              </span>{' '}
              · Current Form: <span className="font-bold text-[#e8a838]">{def.name}</span> · Add or swap
              body parts to boost speed, defense, and change what food you can eat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded bg-[#e8a838] hover:bg-[#f2b84b] text-[#071a22] text-xs font-extrabold uppercase tracking-wider cursor-pointer"
          >
            Return to Game [Esc / K]
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 md:p-5 overflow-y-auto">
          {/* Left: Interactive Anatomy Preview & Live Stat Sheet */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <CellPreviewSvg hud={hud} />

            <div className="rounded-md bg-[#05151d] border border-[#1b4b59] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between border-b border-[#143944] pb-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#91c4ca]">
                  Your Cell Stats
                </span>
                <span className="text-[11px] font-bold text-[#5ff5e6] tabular-nums">
                  {hud.cellParts.length} Parts Added
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div className="rounded bg-[#071e28] px-2.5 py-1.5 border border-[#143c48]">
                  <div className="text-[9px] uppercase text-[#7aa5ac]">Max Health</div>
                  <div className="font-extrabold text-[#f7f3e8]">{stats.maxHealth}</div>
                </div>
                <div className="rounded bg-[#071e28] px-2.5 py-1.5 border border-[#143c48]">
                  <div className="text-[9px] uppercase text-[#7aa5ac]">Swim Speed</div>
                  <div className="font-extrabold text-[#5ff5e6]">{stats.baseSpeed.toFixed(1)}</div>
                </div>
                <div className="rounded bg-[#071e28] px-2.5 py-1.5 border border-[#143c48]">
                  <div className="text-[9px] uppercase text-[#7aa5ac]">Turning</div>
                  <div className="font-extrabold text-[#72e69a]">
                    {Math.round(stats.turnRateMult * 100)}%
                  </div>
                </div>
                <div className="rounded bg-[#071e28] px-2.5 py-1.5 border border-[#143c48]">
                  <div className="text-[9px] uppercase text-[#7aa5ac]">Attack Power</div>
                  <div className="font-extrabold text-[#f2875e]">{stats.attackDamage}</div>
                </div>
                <div className="rounded bg-[#071e28] px-2.5 py-1.5 border border-[#143c48]">
                  <div className="text-[9px] uppercase text-[#7aa5ac]">Armor</div>
                  <div className="font-extrabold text-[#e8a838]">
                    {Math.round(stats.armorReduction * 100)}%
                  </div>
                </div>
                <div className="rounded bg-[#071e28] px-2.5 py-1.5 border border-[#143c48]">
                  <div className="text-[9px] uppercase text-[#7aa5ac]">Max Energy</div>
                  <div className="font-extrabold text-[#4cd4b0]">{stats.maxEnergy}</div>
                </div>
              </div>

              {/* Equipped Part Pills Strip (Plain text list) */}
              <div className="pt-1 border-t border-[#143944]">
                <div className="text-[10px] uppercase tracking-wider text-[#7aa5ac] mb-1">
                  Equipped Parts
                </div>
                {hud.cellParts.length === 0 ? (
                  <p className="text-[11px] text-[#6d949b]">
                    No parts added yet — pick a Mouth, Eye, or Tail from the list on the right.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {hud.cellParts.map((pid) => (
                      <span
                        key={pid}
                        className="px-2 py-0.5 rounded bg-[#0e3340] border border-[#2a6a7b] text-[10px] font-bold text-[#c9f6f2]"
                      >
                        {CELL_PARTS[pid]?.name ?? pid}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right: Modular Parts Catalog */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            {/* Category Tabs */}
            <div
              role="tablist"
              aria-label="Cell Part Categories"
              className="grid grid-cols-5 gap-1.5"
            >
              {CELL_PART_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.category;
                const countInCat = hud.cellParts.filter(
                  (id) => CELL_PARTS[id]?.category === cat.category
                ).length;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat.category)}
                    className={`px-2 py-2 rounded border text-center cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#103948] border-[#5ff5e6] text-[#f7f3e8]'
                        : 'bg-[#05151d] border-[#194654] text-[#8dbac0] hover:border-[#3d8899]'
                    }`}
                  >
                    <div className="text-[10px] font-extrabold uppercase tracking-wider truncate">
                      {CATEGORY_SHORT_LABELS[cat.category]}
                    </div>
                    <div className="text-[9px] text-[#7aa8ae] tabular-nums">
                      {countInCat}/{cat.slotLimit} slot{cat.slotLimit > 1 ? 's' : ''}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="px-3 py-2 rounded bg-[#05151d] border border-[#184350] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#d8f1f4]">{activeCategoryMeta.label}</span>
              <span className="text-[11px] text-[#8ab7bd]">{activeCategoryMeta.hint}</span>
            </div>

            {/* Parts List */}
            <div className="flex flex-col gap-2.5" role="tabpanel" aria-label={activeCategoryMeta.label}>
              {categoryParts.map((part) => {
                const equipped = hud.cellParts.includes(part.id);
                const eraLocked = def.era < part.minEra;
                const affordable = hud.vitals.dna >= part.dnaCost;
                const canEquip = !equipped && !eraLocked && affordable;

                return (
                  <div
                    key={part.id}
                    className={`rounded-md p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      equipped
                        ? 'bg-[#0d353b] border-[#5ff5e6]'
                        : 'bg-[#06161f] border-[#1b4a58]'
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[#f7f3e8]">{part.name}</span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#09242f] text-[#8adcf0]">
                          Era {part.minEra}+
                        </span>
                        {part.dietGrant && (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0c2d23] text-[#72e69a]">
                            Diet: {DIET_LABELS[part.dietGrant]?.label ?? part.dietGrant}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#bedadd] mt-1 leading-snug">{part.description}</p>
                      <p className="text-[11px] text-[#e5927c] mt-0.5">
                        Trade-off: {part.tradeoffText}
                      </p>
                    </div>

                    <div className="shrink-0 flex sm:flex-col items-end justify-between gap-1.5">
                      {equipped ? (
                        <span className="px-3 py-1.5 rounded bg-[#154c54] border border-[#5ff5e6] text-[11px] font-extrabold uppercase tracking-wider text-[#5ff5e6]">
                          Equipped
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canEquip}
                          onClick={() => onEquipPart(part.id)}
                          className={`px-3.5 py-2 rounded text-xs font-extrabold uppercase tracking-wider transition-colors ${
                            canEquip
                              ? 'bg-[#4cd4b0] hover:bg-[#65e4c2] text-[#051a1c] cursor-pointer'
                              : 'bg-[#0c2530] text-[#5e828a] cursor-not-allowed'
                          }`}
                        >
                          {eraLocked
                            ? `Requires Era ${part.minEra}`
                            : affordable
                              ? `Add (${part.dnaCost} DNA)`
                              : `Needs ${part.dnaCost} DNA`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
