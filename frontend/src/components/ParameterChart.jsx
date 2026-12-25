import { useEffect, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, CalendarDays } from 'lucide-react';
import { getTagHistory } from '../services/dashboard-service';
import { errorMessage, formatTimestamp, formatValue, shiftDate } from '../utils/format';

const RANGE_OPTIONS = [
  { days: 1, label: '24 hours' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
];

function formatAxisTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

function ChartTooltip({ active, payload, label, tagId }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-[#081522] px-3 py-2 shadow-xl">
      <p className="text-xs text-muted">{formatTimestamp(label)}</p>
      <p className="mt-1 font-mono text-xs text-teal">{tagId}</p>
      <p className="mt-1 text-sm font-semibold text-slate-100">
        {formatValue(payload[0].value)}
      </p>
    </div>
  );
}

export default function ParameterChart({
  tagId,
  latestTimestamp,
  refreshRevision = 0,
}) {
  const [days, setDays] = useState(7);
  const [result, setResult] = useState({ key: '', items: [], error: '' });
  const endDate = latestTimestamp?.slice(0, 10) || '';
  const startDate = endDate ? shiftDate(endDate, -(days - 1)) : '';
  const requestKey =
    tagId && startDate && endDate
      ? `${tagId}|${startDate}|${endDate}|${refreshRevision}`
      : '';

  useEffect(() => {
    let active = true;
    if (!requestKey) return undefined;

    getTagHistory(tagId, {
      start: startDate,
      end: endDate,
      limit: 5000,
      offset: 0,
    })
      .then((items) => {
        if (active) {
          setResult({
            key: requestKey,
            error: '',
            items: items.filter(
              (item) =>
                item &&
                typeof item.timestamp === 'string' &&
                (item.value === null || Number.isFinite(item.value)),
            ),
          });
        }
      })
      .catch((requestError) => {
        if (active) {
          setResult({
            key: requestKey,
            items: [],
            error: errorMessage(requestError),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [tagId, requestKey, startDate, endDate]);

  const loading = Boolean(requestKey) && result.key !== requestKey;
  const loaded = Boolean(requestKey) && result.key === requestKey;
  const readings = loaded ? result.items : [];
  const error = loaded ? result.error : '';

  const chartReadings = readings.filter((reading) => Number.isFinite(reading.value));

  return (
    <section
      className="rounded-xl border border-line bg-panel p-4 shadow-panel md:p-5"
      id="parameter-trend"
    >
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-teal">
            <Activity className="h-4 w-4" aria-hidden="true" />
            <p className="text-xs font-semibold uppercase tracking-[0.15em]">
              Historical trend
            </p>
          </div>
          <h2 className="mt-2 break-all font-mono text-base font-semibold text-slate-100">
            {tagId || 'Select a sensor tag'}
          </h2>
          <p className="mt-1 text-xs text-muted">
            Historical readings from the supplied dataset; engineering units are unavailable.
          </p>
        </div>
        <div
          aria-label="Select trend time range"
          className="inline-flex w-fit rounded-lg border border-line bg-ink p-1"
          role="group"
        >
          {RANGE_OPTIONS.map((option) => (
            <button
              aria-pressed={days === option.days}
              className={`rounded-md px-3 py-1.5 text-xs transition ${
                days === option.days
                  ? 'bg-panelRaised text-teal'
                  : 'text-muted hover:text-slate-200'
              }`}
              key={option.days}
              onClick={() => setDays(option.days)}
              type="button"
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative h-[280px] w-full sm:h-[340px]" aria-live="polite">
        {loading && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-panel/70 text-sm text-muted">
            Loading actual history…
          </div>
        )}
        {error ? (
          <div className="grid h-full place-items-center rounded-lg border border-rose-300/15 bg-rose-400/5 p-5 text-center">
            <div>
              <p className="text-sm font-medium text-rose-200">History could not be loaded</p>
              <p className="mt-1 text-xs text-muted">{error}</p>
            </div>
          </div>
        ) : !tagId ? (
          <div className="grid h-full place-items-center rounded-lg border border-dashed border-line text-center">
            <p className="text-sm text-muted">No sensor tag is available to chart.</p>
          </div>
        ) : !latestTimestamp ? (
          <div className="grid h-full place-items-center rounded-lg border border-dashed border-line text-center">
            <p className="text-sm text-muted">
              Trend history is unavailable until the dataset timestamp loads.
            </p>
          </div>
        ) : loaded && chartReadings.length === 0 ? (
          <div className="grid h-full place-items-center rounded-lg border border-dashed border-line text-center">
            <div>
              <CalendarDays className="mx-auto h-6 w-6 text-slate-500" aria-hidden="true" />
              <p className="mt-2 text-sm text-slate-300">No historical readings in this range</p>
              <p className="mt-1 text-xs text-muted">Choose a wider date range or another tag.</p>
            </div>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              aria-label={`Historical readings for ${tagId}`}
              data={chartReadings}
              margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
            >
              <CartesianGrid stroke="#203447" strokeDasharray="3 5" vertical={false} />
              <XAxis
                axisLine={false}
                dataKey="timestamp"
                minTickGap={32}
                tick={{ fill: '#8da2b6', fontSize: 11 }}
                tickFormatter={formatAxisTime}
                tickLine={false}
              />
              <YAxis
                axisLine={false}
                domain={['auto', 'auto']}
                tick={{ fill: '#8da2b6', fontSize: 11 }}
                tickFormatter={formatValue}
                tickLine={false}
                width={58}
              />
              <Tooltip content={<ChartTooltip tagId={tagId} />} />
              <Line
                activeDot={{ r: 4, fill: '#48d6c5', stroke: '#07131f', strokeWidth: 2 }}
                connectNulls={false}
                dataKey="value"
                dot={false}
                isAnimationActive={false}
                name={tagId}
                stroke="#48d6c5"
                strokeWidth={2}
                type="monotone"
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
      <p className="mt-3 text-[11px] text-muted">
        {chartReadings.length.toLocaleString()} non-missing readings shown
      </p>
    </section>
  );
}
