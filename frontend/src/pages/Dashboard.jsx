import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Database,
  Gauge,
  Radio,
  Tags,
} from 'lucide-react';
import AnomalySummary from '../components/AnomalySummary';
import Header from '../components/Header';
import ParameterCard from '../components/ParameterCard';
import {
  getAnomalies,
  getOverview,
  getTagHistory,
  getTags,
  logout as apiLogout,
} from '../services/dashboard-service';
import { clearAccessToken } from '../services/api';
import { DEFAULT_TAG_CARD_COUNT, DEFAULT_TAG_IDS } from '../config/dashboard-config';
import { dateOnly, errorMessage, formatPercent, formatTimestamp, shiftDate } from '../utils/format';

const ParameterChart = lazy(() => import('../components/ParameterChart'));

function chooseCardTags(tags) {
  const validIds = new Set(
    tags.filter((tag) => tag && typeof tag.tag_id === 'string').map((tag) => tag.tag_id),
  );
  const defaults = DEFAULT_TAG_IDS.filter((tagId) => validIds.has(tagId));
  const others = tags
    .filter(
      (tag) =>
        typeof tag?.tag_id === 'string' &&
        !tag.constant_candidate &&
        !defaults.includes(tag.tag_id),
    )
    .map((tag) => tag.tag_id);
  return [...defaults, ...others].slice(0, DEFAULT_TAG_CARD_COUNT);
}

function SummaryCard({ icon: Icon, label, value, detail, accent = 'text-teal' }) {
  return (
    <article className="rounded-xl border border-line bg-panel p-4 shadow-panel">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted">{label}</p>
          <p className="mt-2 text-xl font-semibold tabular-nums text-slate-100">{value}</p>
          <p className="mt-1 text-[11px] text-muted">{detail}</p>
        </div>
        <span className="rounded-lg border border-line bg-ink p-2">
          <Icon className={`h-4 w-4 ${accent}`} aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}

function fetchDashboardData() {
  return Promise.allSettled([getOverview(), getTags(), getAnomalies()]);
}

export default function Dashboard({ user, onLogout }) {
  const [overview, setOverview] = useState(null);
  const [tags, setTags] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [anomalyTotal, setAnomalyTotal] = useState(null);
  const [selectedTag, setSelectedTag] = useState(DEFAULT_TAG_IDS[0]);
  const [cardHistoryResult, setCardHistoryResult] = useState({
    key: '',
    readings: {},
  });
  const [tagError, setTagError] = useState('');
  const [anomalyError, setAnomalyError] = useState('');
  const [overviewError, setOverviewError] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('loading');
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [refreshMessage, setRefreshMessage] = useState('');

  const applyDashboardResults = useCallback(
    ([overviewResult, tagsResult, anomalyResult], interactive = false) => {
      if (overviewResult.status === 'fulfilled') {
        setOverview(overviewResult.value);
        setOverviewError('');
        setConnectionStatus('connected');
      } else {
        setOverviewError(errorMessage(overviewResult.reason));
        setConnectionStatus('offline');
      }

      if (tagsResult.status === 'fulfilled') {
        setTags(tagsResult.value);
        setTagError('');
      } else {
        setTagError(errorMessage(tagsResult.reason));
      }

      if (anomalyResult.status === 'fulfilled') {
        setAnomalies(anomalyResult.value.items);
        setAnomalyTotal(anomalyResult.value.total);
        setAnomalyError('');
      } else {
        setAnomalyError(errorMessage(anomalyResult.reason));
      }

      setInitialLoading(false);
      setRefreshing(false);
      if (
        interactive &&
        overviewResult.status === 'fulfilled' &&
        tagsResult.status === 'fulfilled' &&
        anomalyResult.status === 'fulfilled'
      ) {
        setRefreshMessage('Dashboard data refreshed.');
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    fetchDashboardData().then((results) => {
      if (active) applyDashboardResults(results);
    });
    return () => {
      active = false;
    };
  }, [applyDashboardResults]);

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setRefreshMessage('');
    fetchDashboardData().then((results) => {
      applyDashboardResults(results, true);
      setRefreshRevision((revision) => revision + 1);
    });
  }, [applyDashboardResults]);

  const cardTagIds = useMemo(() => chooseCardTags(tags), [tags]);

  const selectedTagIsAvailable = tags.some((tag) => tag.tag_id === selectedTag);
  const firstUsableTag = tags.find((tag) => !tag.constant_candidate) || tags[0];
  const activeSelectedTag =
    tags.length === 0
      ? ''
      : selectedTagIsAvailable
        ? selectedTag
        : firstUsableTag?.tag_id || '';

  const latestDate = overview?.latest_timestamp
    ? dateOnly(overview.latest_timestamp)
    : '';
  const cardHistoryKey =
    latestDate && cardTagIds.length > 0
      ? `${latestDate}|${cardTagIds.join(',')}`
      : '';
  useEffect(() => {
    let active = true;
    if (!cardHistoryKey) return undefined;
    Promise.all(
      cardTagIds.map(async (tagId) => {
        try {
          const items = await getTagHistory(tagId, {
            start: latestDate,
            end: latestDate,
            limit: 5000,
            offset: 0,
          });
          return [tagId, items];
        } catch (error) {
          return [tagId, { error: errorMessage(error) }];
        }
      }),
    )
      .then((entries) => {
        if (active) {
          setCardHistoryResult({
            key: cardHistoryKey,
            readings: Object.fromEntries(entries),
          });
        }
      });

    return () => {
      active = false;
    };
  }, [cardHistoryKey, cardTagIds, latestDate]);

  const cardHistoryIsCurrent =
    Boolean(cardHistoryKey) && cardHistoryResult.key === cardHistoryKey;
  const cardReadings = cardHistoryIsCurrent ? cardHistoryResult.readings : {};
  const cardLoading = Boolean(cardHistoryKey) && !cardHistoryIsCurrent;

  const tagById = useMemo(
    () => new Map(tags.map((tag) => [tag.tag_id, tag])),
    [tags],
  );

  async function handleLogout() {
    try {
      await apiLogout();
    } catch {
      setRefreshMessage('Logged out locally; the server could not confirm token revocation.');
    } finally {
      clearAccessToken();
      onLogout();
    }
  }

  const modelReady = overview?.model_status === 'compatible';
  const weekStart = latestDate ? shiftDate(latestDate, -6) : '';

  return (
    <div className="min-h-screen bg-ink text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-[#091724] px-5 py-6 xl:flex">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-teal/20 bg-teal/10 text-teal">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold tracking-[0.12em] text-slate-100">HGU PORTAL</p>
              <p className="mt-1 text-[10px] text-muted">Process observability</p>
            </div>
          </div>

          <p className="mb-2 mt-10 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            Monitoring
          </p>
          <nav aria-label="Dashboard sections" className="space-y-1">
            <a
              className="flex items-center gap-3 rounded-lg bg-teal/10 px-3 py-2.5 text-sm font-medium text-teal"
              href="#overview"
            >
              <Gauge className="h-4 w-4" aria-hidden="true" />
              Overview
            </a>
            <a
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-400 transition hover:bg-panel hover:text-slate-200"
              href="#parameter-trend"
            >
              <Activity className="h-4 w-4" aria-hidden="true" />
              Sensor trends
            </a>
            <a
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-400 transition hover:bg-panel hover:text-slate-200"
              href="#anomalies"
            >
              <Radio className="h-4 w-4" aria-hidden="true" />
              Anomaly candidates
            </a>
          </nav>

          <div className="mt-auto rounded-xl border border-line bg-panel p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-teal">
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              Historical replay
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Supplied refinery records. No live historian connection.
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          <div className="mx-auto max-w-[1380px]">
            <Header
              connectionStatus={connectionStatus}
              onLogout={handleLogout}
              onRefresh={handleRefresh}
              refreshing={refreshing}
              user={user}
            />
            <nav
              aria-label="Dashboard sections"
              className="mt-4 grid grid-cols-3 gap-2 xl:hidden"
            >
              {[
                ['#overview', 'Overview'],
                ['#parameters', 'Parameters'],
                ['#anomalies', 'Anomalies'],
              ].map(([href, label]) => (
                <a
                  className="rounded-lg border border-line bg-panel px-3 py-2 text-center text-xs text-slate-300 transition hover:border-teal/40 hover:text-teal"
                  href={href}
                  key={href}
                >
                  {label}
                </a>
              ))}
            </nav>

            {overviewError && (
              <div
                className="mt-5 flex flex-col gap-2 rounded-xl border border-rose-300/20 bg-rose-400/5 p-4 sm:flex-row sm:items-center sm:justify-between"
                role="alert"
              >
                <div>
                  <p className="text-sm font-medium text-rose-200">
                    Dashboard data could not be reached
                  </p>
                  <p className="mt-1 text-xs text-muted">{overviewError}</p>
                </div>
                <button
                  className="w-fit rounded-lg border border-rose-200/20 px-3 py-2 text-xs text-rose-100 hover:bg-rose-300/10"
                  onClick={handleRefresh}
                  type="button"
                >
                  Retry
                </button>
              </div>
            )}
            {refreshMessage && (
              <p className="sr-only" role="status">
                {refreshMessage}
              </p>
            )}

            <section className="mt-6" id="overview">
              <div className="mb-3 flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Dataset overview
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Values below come from the configured historical replay API.
                  </p>
                </div>
                <span className="hidden rounded-full border border-line bg-panel px-3 py-1.5 text-[10px] uppercase tracking-wide text-slate-400 sm:inline-flex">
                  {overview?.data_mode?.replaceAll('_', ' ') || 'Status unavailable'}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <SummaryCard
                  accent="text-teal"
                  detail={overview ? `${overview.record_count.toLocaleString()} observations` : 'Waiting for API'}
                  icon={Database}
                  label="Dataset records"
                  value={overview ? overview.record_count.toLocaleString() : initialLoading ? '…' : '—'}
                />
                <SummaryCard
                  accent="text-sky-300"
                  detail="Actual tag IDs from API"
                  icon={Tags}
                  label="Available sensor tags"
                  value={overview ? overview.sensor_tag_count.toLocaleString() : initialLoading ? '…' : '—'}
                />
                <SummaryCard
                  accent="text-amber-300"
                  detail="Statistical candidates; not alarms"
                  icon={Radio}
                  label="Anomaly candidates"
                  value={
                    overview
                      ? overview.anomaly_candidate_count.toLocaleString()
                      : initialLoading
                        ? '…'
                        : '—'
                  }
                />
                <SummaryCard
                  accent={modelReady ? 'text-teal' : 'text-slate-400'}
                  detail={overview?.latest_timestamp ? formatTimestamp(overview.latest_timestamp) : 'Timestamp unavailable'}
                  icon={modelReady ? ArrowUpRight : ArrowDownRight}
                  label="Model / latest data"
                  value={
                    overview
                      ? modelReady
                        ? 'Compatible'
                        : 'Check status'
                      : initialLoading
                        ? '…'
                        : 'Unavailable'
                  }
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-panel/70 px-4 py-3 text-xs">
                <span className="inline-flex items-center gap-2 text-slate-300">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      overview ? 'bg-teal' : connectionStatus === 'offline' ? 'bg-rose-300' : 'bg-slate-500'
                    }`}
                  />
                  Dataset: {overview ? 'loaded' : connectionStatus === 'offline' ? 'unavailable' : 'checking'}
                </span>
                <span className="text-muted">
                  Latest available: {overview?.latest_timestamp || '—'}
                </span>
                <span className="text-muted">
                  Model: {overview?.model_status || '—'}
                </span>
                <span className="text-muted">
                  Coverage: {overview ? formatPercent(overview.data_coverage) : '—'}
                </span>
              </div>
            </section>

            <section className="mt-8" id="parameters">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-100">
                    Parameter monitoring
                  </h2>
                  <p className="mt-1 text-xs text-muted">
                    Configurable sample of verified, variable sensor tags. Engineering labels,
                    units, and limits were not provided.
                  </p>
                </div>
                {weekStart && latestDate && (
                  <span className="text-[11px] text-muted">
                    Latest available date: {weekStart} — {latestDate}
                  </span>
                )}
              </div>

              {tagError ? (
                <div className="rounded-xl border border-rose-300/20 bg-rose-400/5 p-4 text-sm text-rose-200">
                  Sensor tag data unavailable: {tagError}
                </div>
              ) : cardTagIds.length === 0 && !initialLoading ? (
                <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">
                  No sensor tags are available from the API.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                  {(cardTagIds.length > 0 ? cardTagIds : DEFAULT_TAG_IDS).map((tagId) => {
                    const readings = cardReadings[tagId];
                    const safeReadings = Array.isArray(readings) ? readings : [];
                    return (
                      <ParameterCard
                        key={tagId}
                        loading={cardLoading || initialLoading}
                        onSelect={() => setSelectedTag(tagId)}
                        readings={safeReadings}
                        selected={activeSelectedTag === tagId}
                        tag={tagById.get(tagId) || { tag_id: tagId }}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            <section className="mt-8 grid items-start gap-4 2xl:grid-cols-[minmax(0,1.65fr)_minmax(340px,0.9fr)]">
              <div className="min-w-0">
                {tagError ? (
                  <div className="rounded-xl border border-line bg-panel p-5 text-sm text-muted">
                    Chart selector is unavailable until sensor tags load.
                  </div>
                ) : tags.length > 0 ? (
                  <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <label className="flex items-center gap-2 text-xs text-muted">
                      Select sensor tag
                      <select
                        className="max-w-full rounded-lg border border-line bg-panel px-3 py-2 font-mono text-xs text-slate-200 outline-none focus:border-teal/60"
                        onChange={(event) => setSelectedTag(event.target.value)}
                        value={activeSelectedTag}
                      >
                        {tags.map((tag) => (
                          <option key={tag.tag_id} value={tag.tag_id}>
                            {tag.tag_id}
                            {tag.constant_candidate ? ' (constant candidate)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    {tagById.get(selectedTag)?.constant_candidate && (
                      <span className="text-[11px] text-amber-200">
                        This tag is marked constant in the supplied audit.
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mb-3 text-xs text-muted">
                    No sensor tags were returned by the API.
                  </p>
                )}
                <Suspense
                  fallback={
                    <div className="grid h-[340px] place-items-center rounded-xl border border-line bg-panel text-sm text-muted">
                      Loading chart…
                    </div>
                  }
                >
                  <ParameterChart
                    latestTimestamp={overview?.latest_timestamp}
                    refreshRevision={refreshRevision}
                    tagId={activeSelectedTag}
                  />
                </Suspense>
              </div>

              <AnomalySummary
                error={anomalyError}
                items={anomalies}
                loading={initialLoading}
                total={anomalyTotal ?? overview?.anomaly_candidate_count}
              />
            </section>

            {overviewError && (
              <div className="mt-5 rounded-lg border border-line bg-panel px-4 py-3 text-xs text-muted">
                Values shown may be from the last successful request. No fallback or sample
                readings are generated.
              </div>
            )}
            <footer className="mt-8 flex flex-col gap-2 border-t border-line py-5 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between">
              <span>HGU Monitoring · Historical refinery replay</span>
              <span>Statistical candidates require engineer review; this is not a live alarm system.</span>
            </footer>
          </div>
        </main>
      </div>
    </div>
  );
}
