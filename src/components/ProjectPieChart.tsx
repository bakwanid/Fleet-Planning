import React, { useMemo, useState } from 'react';
import type { ProjectAllocationSlice } from '../lib/fleetRules';

interface ProjectPieChartProps {
  slices: ProjectAllocationSlice[];
  activeProject: string;
  onSelectProject: (project: string) => void;
}

const SLICE_PALETTE = [
  '#4F81E1', // Blue (reference dominant blue)
  '#7D8085', // Slate Gray (reference dominant gray)
  '#0F172A', // Deep Charcoal
  '#1E40AF', // Cobalt Navy
  '#15803D', // Logistics Green
  '#D97706', // Amber
  '#0D9488', // Teal
  '#6D28D9', // Indigo
];

interface ComputedSlice {
  slice: ProjectAllocationSlice;
  value: number;
  percentage: number;
  color: string;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  pathD: string;
  anchorX: number;
  anchorY: number;
  elbowX: number;
  elbowY: number;
  labelX: number;
  labelY: number;
  isRight: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleRad: number) {
  return {
    x: cx + r * Math.cos(angleRad),
    y: cy + r * Math.sin(angleRad),
  };
}

function createPieSlicePath(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep >= Math.PI * 2 - 0.0001) {
    // Full circle as two semi-circles
    return [
      `M ${cx} ${cy - r}`,
      `A ${r} ${r} 0 1 1 ${cx} ${cy + r}`,
      `A ${r} ${r} 0 1 1 ${cx} ${cy - r}`,
      'Z',
    ].join(' ');
  }

  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = sweep > Math.PI ? 1 : 0;

  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const ProjectPieChart: React.FC<ProjectPieChartProps> = ({
  slices,
  activeProject,
  onSelectProject,
}) => {
  const [metric, setMetric] = useState<'qtyAllocated' | 'tripCount'>('qtyAllocated');
  const [hoveredProject, setHoveredProject] = useState<string | null>(null);

  const cx = 310;
  const cy = 165;
  const radius = 104;

  const { totalValue, computed } = useMemo(() => {
    const items = slices
      .map((s, idx) => ({
        slice: s,
        value: metric === 'qtyAllocated' ? s.qtyAllocated : s.tripCount,
        color: SLICE_PALETTE[idx % SLICE_PALETTE.length],
      }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);

    const total = items.reduce((sum, item) => sum + item.value, 0);
    if (total === 0) return { totalValue: 0, computed: [] as ComputedSlice[] };

    let currentAngle = -Math.PI / 2; // Start at 12 o'clock
    const rawList: ComputedSlice[] = items.map((item) => {
      const frac = item.value / total;
      const sweep = frac * Math.PI * 2;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      const midAngle = startAngle + sweep / 2;
      currentAngle = endAngle;

      const anchor = polarToCartesian(cx, cy, radius, midAngle);
      const elbow = polarToCartesian(cx, cy, radius + 18, midAngle);
      const isRight = Math.cos(midAngle) >= 0;

      return {
        slice: item.slice,
        value: item.value,
        percentage: Math.round(frac * 1000) / 10,
        color: item.color,
        startAngle,
        endAngle,
        midAngle,
        pathD: createPieSlicePath(cx, cy, radius, startAngle, endAngle),
        anchorX: anchor.x,
        anchorY: anchor.y,
        elbowX: elbow.x,
        elbowY: elbow.y,
        labelX: isRight ? cx + radius + 36 : cx - radius - 36,
        labelY: elbow.y,
        isRight,
      };
    });

    // De-collide vertical callout label positions independently on right and left halves
    const minSpacing = 28;
    const decollide = (group: ComputedSlice[]) => {
      group.sort((a, b) => a.labelY - b.labelY);
      for (let i = 1; i < group.length; i++) {
        if (group[i].labelY - group[i - 1].labelY < minSpacing) {
          group[i].labelY = group[i - 1].labelY + minSpacing;
        }
      }
      // Pull up if bottom overflows viewBox
      const maxBottom = 315;
      if (group.length > 0 && group[group.length - 1].labelY > maxBottom) {
        const overflow = group[group.length - 1].labelY - maxBottom;
        for (let i = 0; i < group.length; i++) {
          group[i].labelY -= overflow;
        }
      }
      // Ensure top stays inside viewBox
      const minTop = 24;
      if (group.length > 0 && group[0].labelY < minTop) {
        group[0].labelY = minTop;
        for (let i = 1; i < group.length; i++) {
          if (group[i].labelY - group[i - 1].labelY < minSpacing) {
            group[i].labelY = group[i - 1].labelY + minSpacing;
          }
        }
      }
    };

    const rightSide = rawList.filter((s) => s.isRight);
    const leftSide = rawList.filter((s) => !s.isRight);
    decollide(rightSide);
    decollide(leftSide);

    return { totalValue: total, computed: rawList };
  }, [slices, metric]);

  const activeSlice = computed.find(
    (c) => c.slice.project === (hoveredProject || activeProject)
  );

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            {metric === 'qtyAllocated'
              ? 'Sum of QTY ALLOCATED per Project'
              : 'Distribusi Jumlah Trip per Project'}
          </h3>
          <p className="text-xs text-slate-500">
            Klik potongan grafik atau baris tabel untuk memfilter project · Total{' '}
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {totalValue} {metric === 'qtyAllocated' ? 'koli' : 'trip'}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMetric('qtyAllocated')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              metric === 'qtyAllocated'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sum of QTY ALLOCATED
          </button>
          <button
            type="button"
            onClick={() => setMetric('tripCount')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              metric === 'tripCount'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Jumlah Trip
          </button>
        </div>
      </div>

      {computed.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Belum ada alokasi muatan pada filter yang dipilih.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-4 items-center">
          {/* Pie Chart with external boxed callout labels & leader lines */}
          <div className="lg:col-span-7 relative">
            <svg
              viewBox="0 0 620 330"
              role="img"
              aria-label="Pie chart alokasi muatan per project"
              className="w-full h-auto max-h-[330px] select-none"
            >
              {computed.map((item) => {
                const isHighlighted =
                  !hoveredProject || hoveredProject === item.slice.project;
                const isSelected = activeProject === item.slice.project;
                const labelText = `${item.slice.project}, ${item.value}`;
                const boxWidth = Math.max(66, labelText.length * 7.2 + 16);
                const boxHeight = 22;
                const boxX = item.isRight
                  ? item.labelX
                  : item.labelX - boxWidth;
                const boxY = item.labelY - boxHeight / 2;

                return (
                  <g
                    key={item.slice.project}
                    className="cursor-pointer transition-opacity duration-150"
                    style={{ opacity: isHighlighted ? 1 : 0.35 }}
                    onMouseEnter={() => setHoveredProject(item.slice.project)}
                    onMouseLeave={() => setHoveredProject(null)}
                    onClick={() =>
                      onSelectProject(
                        activeProject === item.slice.project
                          ? ''
                          : item.slice.project
                      )
                    }
                  >
                    <path
                      d={item.pathD}
                      fill={item.color}
                      stroke="#ffffff"
                      strokeWidth={isSelected ? 3 : 2}
                    />
                    <polyline
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth={1.25}
                      points={`${item.anchorX.toFixed(1)},${item.anchorY.toFixed(
                        1
                      )} ${item.elbowX.toFixed(1)},${item.labelY.toFixed(
                        1
                      )} ${item.labelX.toFixed(1)},${item.labelY.toFixed(1)}`}
                    />
                    <rect
                      x={boxX}
                      y={boxY}
                      width={boxWidth}
                      height={boxHeight}
                      rx={3}
                      fill="#ffffff"
                      stroke={isSelected ? '#1d4ed8' : '#cbd5e1'}
                      strokeWidth={isSelected ? 1.5 : 1}
                    />
                    <text
                      x={boxX + boxWidth / 2}
                      y={item.labelY + 4}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight="600"
                      fill="#1e293b"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })}
            </svg>

            {activeSlice && (
              <div className="mt-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-700 flex items-center justify-between">
                <span>
                  <strong className="text-slate-900">
                    {activeSlice.slice.project}
                  </strong>{' '}
                  · {activeSlice.slice.tripCount} trip
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {activeSlice.value}{' '}
                  {metric === 'qtyAllocated' ? 'koli' : 'trip'} (
                  {activeSlice.percentage}%)
                </span>
              </div>
            )}
          </div>

          {/* Breakdown Table */}
          <div className="lg:col-span-5 overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                  <th className="py-2 px-3">Project</th>
                  <th className="py-2 px-3 text-right">Qty Allocated</th>
                  <th className="py-2 px-3 text-right">Trip</th>
                  <th className="py-2 px-3 text-right">Porsi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {computed.map((item) => {
                  const isSelected = activeProject === item.slice.project;
                  return (
                    <tr
                      key={item.slice.project}
                      onMouseEnter={() => setHoveredProject(item.slice.project)}
                      onMouseLeave={() => setHoveredProject(null)}
                      onClick={() =>
                        onSelectProject(isSelected ? '' : item.slice.project)
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-2 px-3 font-medium text-slate-900 flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.slice.project}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {item.slice.qtyAllocated}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        {item.slice.tripCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        {item.percentage}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
