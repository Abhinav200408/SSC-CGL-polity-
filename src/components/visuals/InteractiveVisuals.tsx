import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { VisualArtifact, VisualNode } from '../../engine/types';

export function InteractiveVisuals({ visuals }: { visuals: VisualArtifact[] }) {
  const [activeVisIdx, setActiveVisIdx] = useState(0);
  const vis = visuals[activeVisIdx];

  if (!vis) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          No visual diagram attached to this chapter yet.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          When you upload structured dates, hierarchies, or processes in Content Studio, dual-coding diagrams appear here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {visuals.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {visuals.map((v, idx) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setActiveVisIdx(idx)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                idx === activeVisIdx
                  ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] dark:bg-[#5B9CF0] dark:text-[#0B111A] dark:border-[#5B9CF0]'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {v.title}
            </button>
          ))}
        </div>
      )}

      {vis.kind === 'timeline' && <TimelineVisualizer visual={vis} />}
      {(vis.kind === 'flowchart' || vis.kind === 'concept_map') && (
        <NodeGraphVisualizer visual={vis} />
      )}
      {vis.kind === 'diagram' && <LabelledDiagramVisualizer visual={vis} />}
      {vis.kind === 'geo_map' && <GeoMapVisualizer visual={vis} />}
      {vis.kind === 'comparison' && <TimelineVisualizer visual={vis} />}
    </div>
  );
}

function TimelineVisualizer({ visual }: { visual: VisualArtifact }) {
  const [selectedId, setSelectedId] = useState(visual.nodes[0]?.id ?? '');
  const selected = visual.nodes.find((n) => n.id === selectedId) ?? visual.nodes[0];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-[#111827] dark:text-slate-100">{visual.title}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{visual.caption}</p>
      </div>

      {/* Horizontal scrollable clickable timeline */}
      <div className="relative overflow-x-auto pb-2">
        <div className="min-w-[560px] flex items-start justify-between gap-3 relative pt-2">
          <div
            className="absolute top-6 left-8 right-8 h-0.5 bg-slate-200 dark:bg-slate-700"
            aria-hidden="true"
          />
          {visual.nodes.map((node) => {
            const active = node.id === selected?.id;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                className="relative z-10 flex flex-col items-center text-center flex-1 group cursor-pointer"
              >
                <div
                  className={`w-8 h-8 rounded-full border-2 flex items-center justify-center font-mono text-[10px] font-semibold transition-all ${
                    active
                      ? 'bg-[#1E3A5F] border-[#1E3A5F] text-white scale-110 dark:bg-[#5B9CF0] dark:border-[#5B9CF0] dark:text-[#0B111A]'
                      : 'bg-white dark:bg-[#121B28] border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 group-hover:border-[#1E3A5F] dark:group-hover:border-[#5B9CF0]'
                  }`}
                >
                  {visual.nodes.indexOf(node) + 1}
                </div>
                {node.year && (
                  <span className="mt-2 font-mono text-[11px] font-semibold text-[#1E3A5F] dark:text-[#7BB4F8] tabular-nums">
                    {node.year}
                  </span>
                )}
                <span className="mt-0.5 text-xs font-medium text-[#111827] dark:text-slate-100 leading-tight">
                  {node.label}
                </span>
                {node.sublabel && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {node.sublabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selected && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0B111A]/60 p-4 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#1E3A5F] dark:text-[#7BB4F8]">
            {selected.year && <span className="font-mono tabular-nums">{selected.year}</span>}
            {selected.year && <span aria-hidden="true">·</span>}
            <span>{selected.label}</span>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{selected.detail}</p>
        </div>
      )}
    </div>
  );
}

function NodeGraphVisualizer({ visual }: { visual: VisualArtifact }) {
  const [selected, setSelected] = useState<VisualNode | undefined>(visual.nodes[0]);
  const nodeMap = new Map(visual.nodes.map((n) => [n.id, n]));

  // Map 0..100 percentages cleanly into a roomy 160x100 SVG space
  const sx = (val?: number) => ((val ?? 50) / 100) * 160;
  const sy = (val?: number) => ((val ?? 50) / 100) * 100;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-[#111827] dark:text-slate-100">{visual.title}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{visual.caption}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0B111A] p-3">
          <svg
            viewBox="0 0 160 100"
            className="w-full h-auto max-h-[400px]"
            role="img"
            aria-label={visual.title}
          >
            {/* Connectors */}
            {(visual.edges ?? []).map((edge, idx) => {
              const from = nodeMap.get(edge.from);
              const to = nodeMap.get(edge.to);
              if (!from || !to) return null;
              const x1 = sx(from.x);
              const y1 = sy(from.y);
              const x2 = sx(to.x);
              const y2 = sy(to.y);
              const mx = (x1 + x2) / 2;
              const my = (y1 + y2) / 2;
              const labelOffsetX = x2 < x1 ? -8 : 8;
              return (
                <g key={`${edge.from}-${edge.to}-${idx}`}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    className="stroke-slate-300 dark:stroke-slate-700"
                    strokeWidth="0.7"
                  />
                  {edge.label && (
                    <g>
                      <rect
                        x={mx + labelOffsetX - 13}
                        y={my - 3.6}
                        width="26"
                        height="6"
                        rx="1.2"
                        className="fill-[#F7F8FA] dark:fill-[#0B111A]"
                      />
                      <text
                        x={mx + labelOffsetX}
                        y={my + 0.5}
                        textAnchor="middle"
                        className="fill-slate-600 dark:fill-slate-300"
                        fontSize="2.7"
                        fontWeight="500"
                      >
                        {edge.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Interactive Nodes */}
            {visual.nodes.map((node) => {
              const active = selected?.id === node.id;
              const cx = sx(node.x);
              const cy = sy(node.y);
              const w = node.group === 'root' ? 58 : node.group === 'leaf' ? 42 : 34;
              const h = 16;
              return (
                <g
                  key={node.id}
                  onClick={() => setSelected(node)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${node.label}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(node);
                    }
                  }}
                >
                  <rect
                    x={cx - w / 2}
                    y={cy - h / 2}
                    width={w}
                    height={h}
                    rx="2.6"
                    className={
                      active
                        ? 'fill-[#1E3A5F] stroke-[#1E3A5F] dark:fill-[#5B9CF0] dark:stroke-[#5B9CF0]'
                        : 'fill-white dark:fill-[#121B28] stroke-slate-300 dark:stroke-slate-600'
                    }
                    strokeWidth="0.7"
                  />
                  <text
                    x={cx}
                    y={cy - 1.1}
                    textAnchor="middle"
                    fontSize="3.2"
                    fontWeight="600"
                    className={
                      active
                        ? 'fill-white dark:fill-[#0B111A]'
                        : 'fill-[#111827] dark:fill-slate-100'
                    }
                  >
                    {node.label}
                  </text>
                  {node.sublabel && (
                    <text
                      x={cx}
                      y={cy + 3.8}
                      textAnchor="middle"
                      fontSize="2.55"
                      className={
                        active
                          ? 'fill-slate-200 dark:fill-slate-800'
                          : 'fill-slate-500 dark:fill-slate-400'
                      }
                    >
                      {node.sublabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111A]/60 p-5 flex flex-col justify-between gap-4">
          {selected ? (
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#1E3A5F] dark:text-[#7BB4F8]">
                {selected.sublabel || 'Selected Node'}
              </div>
              <h4 className="text-base font-semibold text-[#111827] dark:text-slate-100">
                {selected.label}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selected.detail}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Select a node in the diagram to inspect details.</p>
          )}
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Click any block in the structure diagram to compare articles and scope.
          </div>
        </div>
      </div>
    </div>
  );
}

function LabelledDiagramVisualizer({ visual }: { visual: VisualArtifact }) {
  const [selected, setSelected] = useState<VisualNode | undefined>(visual.nodes[0]);
  const [hideLabels, setHideLabels] = useState(false);
  const nodeMap = new Map(visual.nodes.map((n) => [n.id, n]));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-[#111827] dark:text-slate-100">{visual.title}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{visual.caption}</p>
        </div>
        <button
          type="button"
          onClick={() => setHideLabels((h) => !h)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          {hideLabels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          {hideLabels ? 'Reveal Labels' : 'Hide Labels (Recall Test)'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0B111A] p-3">
          <svg viewBox="0 0 100 90" className="w-full h-auto max-h-[380px]" role="img" aria-label={visual.title}>
            <defs>
              <marker id="arrow-sm" markerWidth="6" markerHeight="6" refX="4.5" refY="2" orient="auto">
                <path d="M0,0 L5,2 L0,4 Z" className="fill-slate-400 dark:fill-slate-500" />
              </marker>
            </defs>
            {(visual.edges ?? []).map((edge, idx) => {
              const from = nodeMap.get(edge.from);
              const to = nodeMap.get(edge.to);
              if (!from || !to) return null;
              return (
                <g key={idx}>
                  <line
                    x1={from.x ?? 50}
                    y1={from.y ?? 50}
                    x2={to.x ?? 50}
                    y2={to.y ?? 50}
                    className="stroke-slate-400 dark:stroke-slate-500"
                    strokeWidth="0.65"
                    markerEnd="url(#arrow-sm)"
                  />
                  {edge.label && !hideLabels && (
                    <text
                      x={((from.x ?? 50) + (to.x ?? 50)) / 2}
                      y={((from.y ?? 50) + (to.y ?? 50)) / 2 - 2}
                      textAnchor="middle"
                      fontSize="2.5"
                      className="fill-slate-600 dark:fill-slate-300"
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}

            {visual.nodes.map((node, i) => {
              const active = selected?.id === node.id;
              const tone =
                node.group === 'oxy'
                  ? 'stroke-[#B91C1C] dark:stroke-[#F87171]'
                  : node.group === 'deoxy'
                  ? 'stroke-[#1E3A5F] dark:stroke-[#60A5FA]'
                  : 'stroke-[#0D7A5F] dark:stroke-[#34D399]';
              return (
                <g
                  key={node.id}
                  onClick={() => setSelected(node)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={hideLabels ? `Hidden label ${i + 1}` : node.label}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(node);
                    }
                  }}
                >
                  <rect
                    x={(node.x ?? 50) - 13}
                    y={(node.y ?? 50) - 8}
                    width="26"
                    height="16"
                    rx="3"
                    strokeWidth={active ? '1.3' : '0.8'}
                    className={`fill-white dark:fill-[#121B28] ${tone}`}
                  />
                  <text
                    x={node.x ?? 50}
                    y={(node.y ?? 50) - 0.5}
                    textAnchor="middle"
                    fontSize="3"
                    fontWeight="600"
                    className="fill-[#111827] dark:fill-slate-100"
                  >
                    {hideLabels ? `? #${i + 1}` : node.label}
                  </text>
                  {!hideLabels && node.sublabel && (
                    <text
                      x={node.x ?? 50}
                      y={(node.y ?? 50) + 4}
                      textAnchor="middle"
                      fontSize="2.2"
                      className="fill-slate-500 dark:fill-slate-400"
                    >
                      {node.sublabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111A]/60 p-5 space-y-2">
          {selected && (
            <>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {hideLabels ? 'Recall check — click Reveal Labels to verify' : selected.sublabel}
              </div>
              <h4 className="text-base font-semibold text-[#111827] dark:text-slate-100">
                {hideLabels ? 'Hidden Component' : selected.label}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selected.detail}
              </p>
            </>
          )}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Blue outline: Deoxygenated</span>
            <span>Red outline: Oxygenated</span>
            <span>Green outline: Exchange</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function GeoMapVisualizer({ visual }: { visual: VisualArtifact }) {
  const [selected, setSelected] = useState<VisualNode | undefined>(visual.nodes[0]);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-[#111827] dark:text-slate-100">{visual.title}</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{visual.caption}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0B111A] p-4">
          <svg viewBox="0 0 100 100" className="w-full h-auto max-h-[380px]" role="img" aria-label={visual.title}>
            {/* Clean schematic outline of India */}
            <path
              d="M32,6 L42,10 L46,20 L55,24 L66,29 L78,24 L86,32 L78,42 L72,40 L65,50 L60,64 L52,78 L46,92 L41,85 L36,68 L28,55 L20,48 L22,38 L16,30 L26,20 Z"
              className="fill-white dark:fill-[#152235] stroke-slate-300 dark:stroke-slate-700"
              strokeWidth="0.9"
            />
            <text x="16" y="72" fontSize="2.8" className="fill-slate-400">Arabian Sea</text>
            <text x="64" y="72" fontSize="2.8" className="fill-slate-400">Bay of Bengal</text>

            {visual.nodes.map((node) => {
              const active = selected?.id === node.id;
              return (
                <g
                  key={node.id}
                  onClick={() => setSelected(node)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${node.label}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelected(node);
                    }
                  }}
                >
                  <circle
                    cx={node.x ?? 50}
                    cy={node.y ?? 50}
                    r={active ? 3.5 : 2.5}
                    className={
                      active
                        ? 'fill-[#1E3A5F] stroke-white dark:fill-[#5B9CF0] dark:stroke-[#0B111A]'
                        : node.group === 'west'
                        ? 'fill-[#B45309] stroke-white dark:stroke-[#0B111A]'
                        : 'fill-[#0D7A5F] stroke-white dark:stroke-[#0B111A]'
                    }
                    strokeWidth="0.7"
                  />
                  <text
                    x={(node.x ?? 50) + 4}
                    y={(node.y ?? 50) + 1}
                    fontSize="2.8"
                    fontWeight={active ? '700' : '500'}
                    className="fill-[#111827] dark:fill-slate-100"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B111A]/60 p-5 space-y-2">
          {selected && (
            <>
              <div className="text-xs font-medium text-[#1E3A5F] dark:text-[#7BB4F8]">
                {selected.sublabel}
              </div>
              <h4 className="text-base font-semibold text-[#111827] dark:text-slate-100">
                {selected.label}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selected.detail}
              </p>
            </>
          )}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs text-slate-500 dark:text-slate-400">
            <div>Teal marker: East-flowing / Himalayan basin</div>
            <div>Amber marker: West-flowing rift-valley river</div>
          </div>
        </div>
      </div>
    </div>
  );
}
