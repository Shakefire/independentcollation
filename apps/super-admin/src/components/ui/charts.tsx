import { formatNumber } from "@/lib/format";
import { formatCoverageLabel } from "@/lib/coverage";

export function BarChart({
  items,
  emptyLabel = "No party totals to display for the current filters.",
}: {
  items: Array<{ label: string; value: number; hint?: string }>;
  emptyLabel?: string;
}) {
  if (items.length === 0) {
    return <p className="py-8 text-center text-sm text-muted">{emptyLabel}</p>;
  }

  const max = Math.max(...items.map((item) => item.value), 1);

  return (
    <div className="space-y-3" role="img" aria-label="Horizontal bar chart">
      {items.map((item) => {
        const width = `${Math.max(4, (item.value / max) * 100)}%`;
        return (
          <div key={item.label} className="grid gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-ink" title={item.hint}>
                {item.label}
              </span>
              <span className="text-muted">{formatNumber(item.value)}</span>
            </div>
            <div className="h-3 rounded bg-[#f3f4f6]">
              <div className="h-3 rounded bg-pine" style={{ width }} title={`${item.label}: ${formatNumber(item.value)}`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function LineChart({
  points,
  emptyLabel = "No submission activity to display.",
}: {
  points: Array<{ label: string; count: number }>;
  emptyLabel?: string;
}) {
  if (points.length === 0) {
    return <p className="py-8 text-center text-sm text-muted">{emptyLabel}</p>;
  }

  const max = Math.max(...points.map((point) => point.count), 1);
  const width = 560;
  const height = 180;
  const padX = 28;
  const padY = 24;
  const step = (width - padX * 2) / Math.max(points.length - 1, 1);
  const coords = points.map((point, index) => {
    const x = padX + index * step;
    const y = height - padY - (point.count / max) * (height - padY * 2);
    return { ...point, x, y };
  });
  const path = coords.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-full" role="img" aria-label="Submissions over time">
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#e5e7eb" />
        <line x1={padX} y1={padY} x2={padX} y2={height - padY} stroke="#e5e7eb" />
        <path d={path} fill="none" stroke="#1f4b3a" strokeWidth="2.5" />
        {coords.map((point) => (
          <g key={point.label}>
            <circle cx={point.x} cy={point.y} r="4" fill="#1f4b3a">
              <title>{`${point.label}: ${point.count}`}</title>
            </circle>
            <text x={point.x} y={height - 6} textAnchor="middle" fontSize="11" fill="#6b7280">
              {point.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function CoverageMeter({
  submitted,
  expected,
}: {
  submitted: number;
  expected: number;
}) {
  const raw = expected === 0 ? 0 : (submitted / expected) * 100;
  const percent = Math.round(raw * 10) / 10;
  const label = formatCoverageLabel(percent, submitted);
  return (
    <div>
      <div className="mb-2 flex items-end justify-between gap-3">
        <p className="text-2xl font-semibold text-ink">
          {formatNumber(submitted)} / {formatNumber(expected)}
        </p>
        <p className="text-sm text-muted">{label} reported</p>
      </div>
      <div className="h-3 rounded bg-[#f3f4f6]">
        <div className="h-3 rounded bg-pine" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm text-muted">Submitted polling units / Expected polling units</p>
    </div>
  );
}
