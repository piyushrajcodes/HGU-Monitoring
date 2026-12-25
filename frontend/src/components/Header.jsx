import { useEffect, useState } from 'react';
import { Activity, LogOut, RefreshCw } from 'lucide-react';
import ConnectionStatus from './ConnectionStatus';

export default function Header({
  user,
  connectionStatus,
  refreshing,
  onRefresh,
  onLogout,
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <header className="flex flex-col gap-5 border-b border-line pb-6 md:flex-row md:items-center md:justify-between">
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-teal">
          <Activity className="h-4 w-4" aria-hidden="true" />
          Process monitoring
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-100 md:text-3xl">
          HGU Monitoring Dashboard
        </h1>
        <p className="mt-1 text-sm text-muted">
          Hydrogen Generation Unit — Process Monitoring
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ConnectionStatus status={connectionStatus} />
        <div className="w-full text-left sm:w-auto sm:text-right">
          <p className="text-xs text-muted">Local time</p>
          <time className="text-sm font-medium text-slate-200">
            {now.toLocaleString()}
          </time>
        </div>
        <button
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm text-slate-200 transition hover:border-slate-500 hover:bg-panelRaised disabled:cursor-wait disabled:opacity-60"
          disabled={refreshing}
          onClick={onRefresh}
          type="button"
        >
          <RefreshCw
            aria-hidden="true"
            className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
          />
          Refresh
        </button>
        <div className="hidden border-l border-line pl-3 lg:block">
          <p className="max-w-40 truncate text-sm font-medium text-slate-200">
            {user.email}
          </p>
          <p className="text-xs capitalize text-muted">{user.role}</p>
        </div>
        <button
          aria-label="Log out"
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm text-slate-300 transition hover:border-rose-300/40 hover:text-rose-200"
          onClick={onLogout}
          type="button"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span className="lg:hidden">Log out</span>
        </button>
      </div>
    </header>
  );
}
