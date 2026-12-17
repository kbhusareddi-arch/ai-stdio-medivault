import React from 'react';

interface BarSeriesItem {
  label: string;
  value: number;
  maxValue?: number;
  unit?: string;
  tone?: 'blue' | 'green' | 'amber';
}

export const MetricBarChart: React.FC<{
  title: string;
  subtitle?: string;
  items: BarSeriesItem[];
}> = ({ title, subtitle, items }) => {
  const max = Math.max(...items.map((i) => i.maxValue ?? i.value), 1);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
      <div className="mb-4">
        <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>

      <div className="space-y-3.5">
        {items.map((item) => {
          const pct = Math.min(100, Math.round((item.value / max) * 100));
          const barColor =
            item.tone === 'green'
              ? 'bg-emerald-500'
              : item.tone === 'amber'
                ? 'bg-amber-500'
                : 'bg-sky-600';
          return (
            <div key={item.label}>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">{item.label}</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {item.value}
                  {item.unit ? ` ${item.unit}` : ''}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className={`h-full rounded-full ${barColor} transition-all duration-300`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const VitalsSparkChart: React.FC<{
  title: string;
  subtitle?: string;
  points: Array<{ label: string; systolic: number; heartRate: number }>;
}> = ({ title, subtitle, points }) => {
  const width = 460;
  const height = 150;
  const padX = 28;
  const padY = 20;

  const toCoords = (vals: number[], minVal: number, maxVal: number) =>
    vals
      .map((v, idx) => {
        const x = padX + (idx * (width - padX * 2)) / Math.max(vals.length - 1, 1);
        const norm = (v - minVal) / Math.max(maxVal - minVal, 1);
        const y = height - padY - norm * (height - padY * 2);
        return `${x},${y}`;
      })
      .join(' ');

  const sysPoints = toCoords(
    points.map((p) => p.systolic),
    60,
    160
  );
  const hrPoints = toCoords(
    points.map((p) => p.heartRate),
    50,
    120
  );

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-4 text-xs">
          <span className="text-sky-600 dark:text-sky-400 font-medium">Systolic BP (mmHg)</span>
          <span className="text-emerald-600 dark:text-emerald-400 font-medium">Heart Rate (bpm)</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40 overflow-visible">
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={padX}
            x2={width - padX}
            y1={padY + ratio * (height - padY * 2)}
            y2={padY + ratio * (height - padY * 2)}
            stroke="currentColor"
            className="text-slate-200 dark:text-slate-800"
            strokeDasharray="3 3"
          />
        ))}
        <polyline
          fill="none"
          stroke="#0284C7"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={sysPoints}
        />
        <polyline
          fill="none"
          stroke="#10B981"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={hrPoints}
        />
        {points.map((p, idx) => {
          const x = padX + (idx * (width - padX * 2)) / Math.max(points.length - 1, 1);
          return (
            <text
              key={p.label}
              x={x}
              y={height - 2}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
            >
              {p.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
};
