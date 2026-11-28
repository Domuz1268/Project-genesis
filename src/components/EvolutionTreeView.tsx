import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ORGANISM_DEFINITIONS,
  TREE_BANDS,
  TREE_CANVAS_HEIGHT,
  TREE_CANVAS_WIDTH,
  TREE_NODE_H,
  TREE_NODE_W,
  buildEvolutionTreeGraph,
} from '../game/biology';
import type { TreeEdgeStatus, TreeLaneId, TreeNodeStatus } from '../game/biology';
import type { HudSnapshot, OrganismFormId } from '../game/types';

interface EvolutionTreeViewProps {
  hud: HudSnapshot;
  onEvolve: (formId: OrganismFormId) => void;
}

type FocusFilter = 'all' | TreeLaneId;

const DIET_LABELS: Record<string, string> = {
  chemosynthetic: 'Minerals',
  photosynthetic: 'Sunlight',
  herbivore: 'Plants',
  carnivore: 'Meat',
  omnivore: 'Plants & Meat',
};

const BAND_STYLES: Record<TreeLaneId, { bg: string; border: string; titleColor: string }> = {
  plant: {
    bg: 'rgba(18, 66, 44, 0.36)',
    border: 'rgba(82, 204, 128, 0.35)',
    titleColor: '#7be89e',
  },
  microcosm: {
    bg: 'rgba(11, 51, 66, 0.34)',
    border: 'rgba(95, 225, 230, 0.28)',
    titleColor: '#78e6eb',
  },
  animal: {
    bg: 'rgba(20, 44, 68, 0.34)',
    border: 'rgba(116, 178, 232, 0.28)',
    titleColor: '#8fc8f8',
  },
  human: {
    bg: 'rgba(66, 48, 18, 0.36)',
    border: 'rgba(232, 168, 56, 0.38)',
    titleColor: '#f2c56b',
  },
};

const STATUS_META: Record<
  TreeNodeStatus,
  {
    badge: string;
    cardClass: string;
    labelColor: string;
    inspectorBanner: string;
  }
> = {
  current: {
    badge: 'CURRENT',
    cardClass: 'bg-[#173a47] border-2 border-[#e8a838] shadow-[0_0_0_1px_rgba(232,168,56,0.35)]',
    labelColor: 'text-[#ffd075]',
    inspectorBanner: 'bg-[#2a2411] border-[#e8a838] text-[#ffd88a]',
  },
  ready: {
    badge: 'READY',
    cardClass: 'bg-[#0b332e] border-2 border-[#4cd4b0] shadow-[0_0_0_1px_rgba(76,212,176,0.3)]',
    labelColor: 'text-[#6bf2cb]',
    inspectorBanner: 'bg-[#0b332b] border-[#4cd4b0] text-[#8ef7da]',
  },
  next_locked: {
    badge: 'OPEN',
    cardClass: 'bg-[#0a2633] border border-[#56b4d3]',
    labelColor: 'text-[#84d8f2]',
    inspectorBanner: 'bg-[#092430] border-[#499cb8] text-[#9de0f5]',
  },
  unlocked: {
    badge: 'PASSED',
    cardClass: 'bg-[#0a2926] border border-[#3a8f7a]',
    labelColor: 'text-[#73cbb3]',
    inspectorBanner: 'bg-[#0b2924] border-[#3d8c77] text-[#8bd9c4]',
  },
  locked: {
    badge: 'LOCKED',
    cardClass: 'bg-[#061822] border border-[#244f5c]',
    labelColor: 'text-[#7ca2ad]',
    inspectorBanner: 'bg-[#071822] border-[#26505e] text-[#9cc0ca]',
  },
  lineage_locked: {
    badge: 'LOCKED PATH',
    cardClass: 'bg-[#171217] border border-[#593236]',
    labelColor: 'text-[#c98482]',
    inspectorBanner: 'bg-[#241317] border-[#783c40] text-[#eba8a6]',
  },
};

const LINEAGE_TEXT: Record<TreeLaneId, { name: string; color: string }> = {
  microcosm: { name: 'Origin', color: 'text-[#78e6eb]' },
  plant: { name: 'Plant', color: 'text-[#7be89e]' },
  animal: { name: 'Animal', color: 'text-[#8fc8f8]' },
  human: { name: 'Human', color: 'text-[#f2c56b]' },
};

function edgeStrokeProps(status: TreeEdgeStatus, highlighted: boolean) {
  switch (status) {
    case 'traversed':
      return {
        stroke: '#44bfa0',
        strokeWidth: highlighted ? 3.2 : 2.4,
        strokeDasharray: undefined,
        opacity: 0.95,
        markerEnd: 'url(#arrow-traversed)',
      };
    case 'ready':
      return {
        stroke: '#6bf2cb',
        strokeWidth: highlighted ? 3.6 : 3,
        strokeDasharray: undefined,
        opacity: 1,
        markerEnd: 'url(#arrow-ready)',
      };
    case 'open':
      return {
        stroke: '#5ec1e0',
        strokeWidth: highlighted ? 2.8 : 2.2,
        strokeDasharray: '6 3',
        opacity: 0.92,
        markerEnd: 'url(#arrow-open)',
      };
    case 'lineage_locked':
      return {
        stroke: '#783c42',
        strokeWidth: 1.5,
        strokeDasharray: '2 4',
        opacity: highlighted ? 0.75 : 0.45,
        markerEnd: 'url(#arrow-lineage-locked)',
      };
    case 'locked':
    default:
      return {
        stroke: '#2e5d6b',
        strokeWidth: highlighted ? 2.2 : 1.6,
        strokeDasharray: '5 4',
        opacity: highlighted ? 0.95 : 0.7,
        markerEnd: 'url(#arrow-locked)',
      };
  }
}

export function EvolutionTreeView({ hud, onEvolve }: EvolutionTreeViewProps) {
  const [selectedFormId, setSelectedFormId] = useState<OrganismFormId>(hud.formId);
  const [focusFilter, setFocusFilter] = useState<FocusFilter>('all');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const dragPanRef = useRef<{ active: boolean; startX: number; scrollLeft: number }>({
    active: false,
    startX: 0,
    scrollLeft: 0,
  });

  const graph = useMemo(
    () =>
      buildEvolutionTreeGraph({
        currentForm: hud.formId,
        dna: hud.vitals.dna,
        biomass: hud.vitals.biomass,
        feeding: hud.feeding,
        creaturesDefeated: hud.creaturesDefeated,
        cellParts: hud.cellParts,
        playerY: hud.inPetriDish ? 210 : -hud.depthMeters,
        population: hud.population,
      }),
    [hud]
  );

  const scrollToForm = (formId: OrganismFormId, behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    const node = graph.nodeMap[formId];
    if (!el || !node) return;
    const targetLeft = Math.max(0, node.x - el.clientWidth * 0.35);
    el.scrollTo({ left: targetLeft, behavior });
  };

  useEffect(() => {
    setSelectedFormId(hud.formId);
    scrollToForm(hud.formId, 'auto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.formId]);

  const handleSelectFilter = (next: FocusFilter) => {
    setFocusFilter(next);
    if (next === 'all') {
      scrollToForm(hud.formId, 'smooth');
    } else if (next === 'microcosm') {
      scrollToForm('microbe_prokaryote', 'smooth');
    } else if (next === 'plant') {
      scrollToForm('plant_microbe', 'smooth');
    } else if (next === 'animal') {
      scrollToForm('multi_simple', 'smooth');
    } else if (next === 'human') {
      scrollToForm('human_mammal', 'smooth');
    }
  };

  const selectedNode = graph.nodeMap[selectedFormId] ?? graph.nodeMap[hud.formId];
  const selectedDef = ORGANISM_DEFINITIONS[selectedNode.formId];
  const selectedSlot = hud.population[selectedNode.formId];
  const selectedMeta = STATUS_META[selectedNode.status];
  const selectedLineageMeta = LINEAGE_TEXT[selectedNode.lane];

  const isNodeDimmed = (lane: TreeLaneId) => {
    if (focusFilter === 'all') return false;
    if (focusFilter === 'plant') return lane !== 'plant' && lane !== 'microcosm';
    if (focusFilter === 'human') return lane !== 'human';
    return lane !== focusFilter;
  };

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Top Toolbar: Branch Focus & Clear Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2 border-b border-[#194552]">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Lineage Branch Filter">
          {(
            [
              { id: 'all', label: 'Full Tree (40)' },
              { id: 'microcosm', label: 'Tiny Cells (E1–3)' },
              { id: 'plant', label: 'Plant Kingdom (P1–P8)' },
              { id: 'animal', label: 'Ocean & Beasts (E4–10)' },
              { id: 'human', label: 'Human Path (8M–10S)' },
            ] as Array<{ id: FocusFilter; label: string }>
          ).map((item) => {
            const active = focusFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectFilter(item.id)}
                className={`px-2.5 py-1.5 rounded text-[11px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#144354] border border-[#5ff5e6] text-[#f7f3e8]'
                    : 'bg-[#061820] border border-[#194654] text-[#8db8bf] hover:text-[#e2f2f4] hover:border-[#347587]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setFocusFilter('all');
              setSelectedFormId(hud.formId);
              scrollToForm(hud.formId, 'smooth');
            }}
            className="px-2.5 py-1.5 rounded bg-[#213018] border border-[#e8a838]/70 hover:border-[#ffd075] text-[11px] font-bold text-[#ffd88a] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Center on Current
          </button>
        </div>

        {/* Clean Unboxed Status Legend (Text + Symbol + Color) */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold">
          <span className="text-[#ffd075]">● Current</span>
          <span className="text-[#6bf2cb]">★ Ready to Evolve</span>
          <span className="text-[#84d8f2]">→ Open Next</span>
          <span className="text-[#73cbb3]">✓ Unlocked / Past</span>
          <span className="text-[#7ca2ad]">Lock: Future</span>
          <span className="text-[#c98482]">Lock: Other Lineage</span>
        </div>
      </div>

      {/* Main Split: Interactive Tree Viewport + Selected Stage Inspector */}
      <div className="flex flex-col lg:flex-row gap-3.5 flex-1 min-h-0">
        {/* Scrollable / Draggable Tree Map */}
        <div
          ref={scrollContainerRef}
          data-testid="evolution-tree-canvas"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            const el = scrollContainerRef.current;
            if (!el) return;
            dragPanRef.current = { active: true, startX: e.clientX, scrollLeft: el.scrollLeft };
          }}
          onMouseMove={(e) => {
            if (!dragPanRef.current.active || !scrollContainerRef.current) return;
            const dx = e.clientX - dragPanRef.current.startX;
            scrollContainerRef.current.scrollLeft = dragPanRef.current.scrollLeft - dx;
          }}
          onMouseUp={() => {
            dragPanRef.current.active = false;
          }}
          onMouseLeave={() => {
            dragPanRef.current.active = false;
          }}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-auto rounded-md bg-[#041219] border border-[#1a4856] select-none cursor-grab active:cursor-grabbing"
        >
          <div
            className="relative"
            style={{ width: `${TREE_CANVAS_WIDTH}px`, height: `${TREE_CANVAS_HEIGHT}px` }}
          >
            {/* Major Lineage Zone Bands */}
            {TREE_BANDS.map((band) => {
              const st = BAND_STYLES[band.id];
              const dimmed = isNodeDimmed(band.id);
              return (
                <div
                  key={band.id}
                  style={{
                    left: `${band.x}px`,
                    top: `${band.y}px`,
                    width: `${band.width}px`,
                    height: `${band.height}px`,
                    backgroundColor: st.bg,
                    borderColor: st.border,
                    opacity: dimmed ? 0.32 : 1,
                  }}
                  className="absolute rounded-md border pointer-events-none transition-opacity duration-150"
                >
                  <div className="px-3 py-1 flex items-center gap-2 text-[10px]">
                    <span className="font-extrabold uppercase tracking-wider" style={{ color: st.titleColor }}>
                      {band.title}
                    </span>
                    <span className="text-[#8cb2b8]">· {band.subtitle}</span>
                  </div>
                </div>
              );
            })}

            {/* SVG Edges Layer */}
            <svg
              width={TREE_CANVAS_WIDTH}
              height={TREE_CANVAS_HEIGHT}
              className="absolute inset-0 pointer-events-none"
              aria-hidden="true"
            >
              <defs>
                <marker id="arrow-traversed" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#44bfa0" />
                </marker>
                <marker id="arrow-ready" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#6bf2cb" />
                </marker>
                <marker id="arrow-open" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#5ec1e0" />
                </marker>
                <marker id="arrow-locked" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#2e5d6b" />
                </marker>
                <marker id="arrow-lineage-locked" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
                  <path d="M0,1 L7,4 L0,7 Z" fill="#783c42" />
                </marker>
              </defs>

              {graph.edges.map((edge) => {
                const midX = (edge.x1 + edge.x2) * 0.5;
                const d = `M ${edge.x1} ${edge.y1} C ${midX} ${edge.y1}, ${midX} ${edge.y2}, ${edge.x2} ${edge.y2}`;
                const touchesSelection = edge.from === selectedNode.formId || edge.to === selectedNode.formId;
                const fromLane = graph.nodeMap[edge.from].lane;
                const toLane = graph.nodeMap[edge.to].lane;
                const dimmed = isNodeDimmed(fromLane) && isNodeDimmed(toLane);
                const props = edgeStrokeProps(edge.status, touchesSelection);

                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    stroke={props.stroke}
                    strokeWidth={props.strokeWidth}
                    strokeDasharray={props.strokeDasharray}
                    strokeLinecap="round"
                    opacity={dimmed ? 0.2 : props.opacity}
                    markerEnd={props.markerEnd}
                  />
                );
              })}
            </svg>

            {/* Interactive Organism Nodes */}
            {graph.nodes.map((node) => {
              const def = ORGANISM_DEFINITIONS[node.formId];
              const meta = STATUS_META[node.status];
              const lineageMeta = LINEAGE_TEXT[node.lane];
              const selected = selectedNode.formId === node.formId;
              const dimmed = isNodeDimmed(node.lane);

              return (
                <button
                  key={node.formId}
                  type="button"
                  data-testid={`tree-node-${node.formId}`}
                  aria-pressed={selected}
                  onClick={() => setSelectedFormId(node.formId)}
                  onDoubleClick={() => {
                    if (node.eligibility.ok) onEvolve(node.formId);
                  }}
                  style={{
                    left: `${node.x}px`,
                    top: `${node.y}px`,
                    width: `${TREE_NODE_W}px`,
                    height: `${TREE_NODE_H}px`,
                    opacity: dimmed ? 0.34 : 1,
                  }}
                  className={`absolute rounded-md px-2.5 py-1.5 text-left flex flex-col justify-between cursor-pointer transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-[#5ff5e6] ${
                    meta.cardClass
                  } ${selected ? 'ring-2 ring-[#f7f3e8] z-10 scale-[1.03]' : 'hover:brightness-110'}`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] font-bold uppercase tracking-wider">
                    <span className="tabular-nums text-[#a5cad0]">
                      {def.stageCode} · <span className={lineageMeta.color}>{lineageMeta.name}</span>
                    </span>
                    <span className={`${meta.labelColor} shrink-0`}>{meta.badge}</span>
                  </div>

                  <div className="text-[11px] font-extrabold text-[#f7f3e8] truncate leading-tight">
                    {def.name}
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[9px] text-[#8ab4ba] tabular-nums">
                    <span>{def.dnaRequirement} DNA</span>
                    <span className="truncate">{DIET_LABELS[def.diet] ?? def.diet}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Side Inspector: Details & Evolve Action for Clicked Node */}
        <aside
          data-testid="evolution-tree-inspector"
          aria-label="Selected Stage Details"
          className="w-full lg:w-80 xl:w-[340px] shrink-0 rounded-md bg-[#06161f] border border-[#1d4e5d] p-3.5 flex flex-col justify-between gap-3 overflow-y-auto"
        >
          <div className="flex flex-col gap-2.5">
            <div className={`px-2.5 py-1.5 rounded border text-[10px] font-extrabold uppercase tracking-wider ${selectedMeta.inspectorBanner}`}>
              {selectedNode.status === 'current' && 'Current Active Form'}
              {selectedNode.status === 'ready' && 'Ready to Evolve Now'}
              {selectedNode.status === 'next_locked' && 'Unlocked Next Stage (Meet Goals Below)'}
              {selectedNode.status === 'unlocked' && 'Unlocked Ancestor Stage'}
              {selectedNode.status === 'locked' && 'Locked Future Stage'}
              {selectedNode.status === 'lineage_locked' && 'Locked — Different Evolutionary Path'}
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#f7f3e8]">{selectedDef.name}</h3>
                <span className="text-[10px] font-bold tabular-nums text-[#8ab7bd] shrink-0">
                  {selectedDef.stageCode} · {selectedSlot?.occupied ?? 0}/{selectedSlot?.capacity ?? 0}
                </span>
              </div>
              <div className="text-[11px] text-[#8ab7bd] mt-0.5">
                <span className={`font-bold ${selectedLineageMeta.color}`}>{selectedLineageMeta.name}</span>
                {' · '}
                <span>{selectedDef.eraLabel}</span>
                {' · '}
                <span>{DIET_LABELS[selectedDef.diet] ?? selectedDef.diet}</span>
              </div>
            </div>

            <p className="text-xs text-[#c7dfe2] leading-relaxed">{selectedDef.description}</p>

            <div className="text-[11px] flex flex-col gap-1 border-t border-[#143944] pt-2">
              <div className="text-[#7be89e]">+ {selectedDef.strengths[0]}</div>
              <div className="text-[#e89584]">- {selectedDef.weaknesses[0]}</div>
            </div>

            {/* Clickable Prerequisite Links */}
            {selectedDef.prerequisiteForms.length > 0 && (
              <div className="border-t border-[#143944] pt-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#7eaab0] mb-1">
                  Evolves From
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDef.prerequisiteForms.map((pid) => {
                    const pDef = ORGANISM_DEFINITIONS[pid];
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => {
                          setSelectedFormId(pid);
                          scrollToForm(pid, 'smooth');
                        }}
                        className="px-2 py-1 rounded bg-[#0b2733] hover:bg-[#123d4f] border border-[#245968] text-[10px] font-bold text-[#a9dde3] cursor-pointer"
                      >
                        {pDef.stageCode} · {pDef.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Multi-factor Requirements Checklist */}
            {selectedNode.status !== 'current' && selectedNode.eligibility.checks.length > 0 && (
              <div className="border-t border-[#143944] pt-2 flex flex-col gap-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#7eaab0] mb-0.5">
                  Requirements ({selectedNode.eligibility.readinessPct}%)
                </div>
                {selectedNode.eligibility.checks.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-center justify-between gap-2 text-[11px] tabular-nums ${
                      c.met ? 'text-[#7ef2c4]' : 'text-[#9abdc2]'
                    }`}
                  >
                    <span>
                      {c.met ? '✓' : '·'} {c.label}
                    </span>
                    <span className="font-bold shrink-0">
                      {c.current}/{c.required}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-[#143944]">
            {selectedNode.status === 'current' ? (
              <div className="w-full py-2 px-3 rounded bg-[#153540] border border-[#e8a838]/60 text-center text-xs font-extrabold uppercase tracking-wider text-[#ffd88a]">
                Currently Playing This Form
              </div>
            ) : (
              <button
                type="button"
                disabled={!selectedNode.eligibility.ok}
                onClick={() => onEvolve(selectedNode.formId)}
                className={`w-full py-2.5 px-4 rounded text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  selectedNode.eligibility.ok
                    ? 'bg-[#e8a838] hover:bg-[#f2b84b] text-[#071a22] cursor-pointer'
                    : 'bg-[#0c2631] text-[#6d9299] cursor-not-allowed'
                }`}
              >
                {selectedNode.eligibility.ok
                  ? `Evolve to ${selectedDef.stageCode} (${selectedDef.dnaRequirement} DNA)`
                  : selectedNode.eligibility.reason ?? 'Locked'}
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
