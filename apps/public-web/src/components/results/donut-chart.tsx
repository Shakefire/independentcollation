import { formatCoveragePercent, formatNumber } from "@/lib/public-api";

export function DonutChart({
  submitted,
  notSubmitted,
  total,
  percent,
  mode,
}: {
  submitted: number;
  notSubmitted: number;
  total: number;
  percent: number;
  mode: "reporting" | "publication";
}) {
  const size = 148;
  const stroke = 16;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const submittedLength = total === 0 ? 0 : (submitted / total) * circumference;
  const title = mode === "reporting" ? "Reporting progress" : "Publication coverage";
  const submittedLabel = mode === "reporting" ? "Submitted" : "Published";
  const remainingLabel = mode === "reporting" ? "Not submitted" : "Not published";

  return (
    <section aria-labelledby="reporting-heading" className="rounded border border-line bg-white p-5">
      <h2 id="reporting-heading" className="text-sm font-semibold uppercase tracking-wide text-muted">
        {title}
      </h2>
      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <div
          className="relative"
          role="img"
          aria-label={`${title}: ${formatCoveragePercent(percent, submitted)}`}
        >
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#e7e5e4"
              strokeWidth={stroke}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#1f4b3a"
              strokeWidth={stroke}
              strokeDasharray={`${submittedLength} ${circumference - submittedLength}`}
              strokeLinecap="butt"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-semibold text-ink">
              {formatCoveragePercent(percent, submitted)}
            </span>
            <span className="text-xs text-muted">coverage</span>
          </div>
        </div>
        <dl className="grid flex-1 grid-cols-2 gap-3 text-sm sm:grid-cols-1">
          <div>
            <dt className="text-muted">{submittedLabel} polling units</dt>
            <dd className="mt-1 text-xl font-semibold text-ink">{formatNumber(submitted)}</dd>
          </div>
          <div>
            <dt className="text-muted">{remainingLabel} polling units</dt>
            <dd className="mt-1 text-xl font-semibold text-ink">{formatNumber(notSubmitted)}</dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-muted">Total polling units</dt>
            <dd className="mt-1 text-xl font-semibold text-ink">{formatNumber(total)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
