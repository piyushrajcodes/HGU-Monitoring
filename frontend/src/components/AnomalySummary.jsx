import { AlertTriangle, Clock3 } from 'lucide-react';
import { formatTimestamp, formatValue } from '../utils/format';

function statusLabel(status) {
  return (status || 'candidate')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function AnomalySummary({ total, items, loading, error }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-4 shadow-panel md:p-5" id="anomalies">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-amber-300">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <p className="text-xs font-semibold uppercase tracking-[0.15em]">
              Statistical anomaly candidates
            </p>
          </div>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-50">
            {Number.isFinite(total) ? total.toLocaleString() : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">Records in supplied anomaly-score artifact</p>
        </div>
        <span className="rounded-lg border border-amber-300/20 bg-amber-300/5 px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-wide text-amber-200">
          Not plant alarms
        </span>
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-200">Latest candidates</h3>
        {loading ? (
          <p className="py-5 text-center text-sm text-muted">Loading anomaly records…</p>
        ) : error ? (
          <p className="rounded-lg border border-rose-300/15 bg-rose-400/5 p-3 text-xs text-rose-200">
            Anomaly data unavailable: {error}
          </p>
        ) : items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted">
            No anomaly candidate records are available.
          </p>
        ) : (
          <ul className="space-y-3">
            {items.slice(0, 5).map((item) => (
              <li
                className="rounded-lg border border-line/80 bg-ink/60 p-3"
                key={`${item.timestamp}-${item.hotelling_t2}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <Clock3 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    {formatTimestamp(item.timestamp)}
                  </span>
                  <span className="rounded-full bg-amber-300/10 px-2 py-1 text-[10px] text-amber-200">
                    {statusLabel(item.candidate_status)}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted">T²</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-100">
                      {formatValue(item.hotelling_t2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-muted">SPE / Q</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-100">
                      {formatValue(item.spe_q_residual)}
                    </p>
                  </div>
                </div>
                {Array.isArray(item.top_contributing_tags) &&
                  item.top_contributing_tags.length > 0 && (
                    <p className="mt-2 line-clamp-2 font-mono text-[10px] leading-relaxed text-muted">
                      Contributors: {item.top_contributing_tags.join(', ')}
                    </p>
                  )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="mt-4 border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
        A candidate is a statistical flag from the supplied PCA model; it is not a confirmed
        equipment fault or operator alarm.
      </p>
    </section>
  );
}
