import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import { formatTimestamp, formatValue } from '../utils/format';

function getReadingTrend(readings) {
  const values = readings
    .map((reading) => reading.value)
    .filter((value) => Number.isFinite(value));
  if (values.length < 2) return null;
  return values[values.length - 1] - values[0];
}

export default function ParameterCard({
  tag,
  readings = [],
  selected,
  loading,
  onSelect,
}) {
  const trend = getReadingTrend(readings.slice(-12));
  const latest = [...readings].reverse().find((reading) => Number.isFinite(reading.value));
  const TrendIcon =
    trend === null || trend === 0
      ? ArrowRight
      : trend > 0
        ? ArrowUpRight
        : ArrowDownRight;
  const trendColor =
    trend === null || trend === 0
      ? 'text-slate-400'
      : trend > 0
        ? 'text-sky-300'
        : 'text-violet-300';

  return (
    <button
      aria-pressed={selected}
      className={`group min-w-0 rounded-xl border bg-panel p-4 text-left shadow-panel transition hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal/70 ${
        selected ? 'border-teal/50 ring-1 ring-teal/20' : 'border-line'
      }`}
      onClick={onSelect}
      type="button"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-semibold text-slate-200">
            {tag.tag_id}
          </p>
          <p className="mt-1 text-[11px] text-muted">Verified dataset tag ID</p>
        </div>
        <ChevronRight
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 transition ${
            selected ? 'text-teal' : 'text-slate-600 group-hover:text-slate-300'
          }`}
        />
      </div>

      <div className="mt-5 flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-muted">
            Latest recorded value
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-50">
            {loading ? '…' : formatValue(latest?.value)}
          </p>
        </div>
        <div className={`flex items-center gap-1 text-xs tabular-nums ${trendColor}`}>
          <TrendIcon className="h-4 w-4" aria-hidden="true" />
          <span>{trend === null ? 'Trend unavailable' : `Δ ${formatValue(trend)}`}</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="text-[11px] text-muted">
          {latest ? formatTimestamp(latest.timestamp) : 'No reading in this date range'}
        </span>
        <span className="rounded-md border border-slate-600/70 px-2 py-1 text-[10px] text-slate-400">
          Unit / limits not supplied
        </span>
      </div>
    </button>
  );
}
