import { useState } from 'react';
import { Activity, ArrowRight, KeyRound } from 'lucide-react';
import { login, register } from '../services/dashboard-service';
import { errorMessage } from '../utils/format';
import { saveAccessToken } from '../services/api';

export default function LoginScreen({ onAuthenticated, initialError = '' }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(initialError);
  const [submitting, setSubmitting] = useState(false);
  const isRegistering = mode === 'register';

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const result = await (isRegistering ? register : login)({ email, password });
      if (typeof result.access_token !== 'string' || !result.user) {
        throw new Error('The authentication service returned an incomplete session.');
      }
      saveAccessToken(result.access_token);
      onAuthenticated(result.user);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  return (
    <main className="grid min-h-screen bg-ink px-4 py-10 text-slate-100 lg:grid-cols-[1.05fr_0.95fr] lg:px-12">
      <section className="mx-auto flex w-full max-w-xl flex-col justify-center py-8 lg:mx-0 lg:py-16">
        <div className="mb-10 flex items-center gap-3">
          <span className="grid h-12 w-12 place-items-center rounded-xl border border-teal/20 bg-teal/10 text-teal">
            <Activity className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-wide text-slate-100">
              HGU MONITORING
            </p>
            <p className="text-xs text-muted">Historical process monitoring</p>
          </div>
        </div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-teal">
          Hydrogen Generation Unit
        </p>
        <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight text-white md:text-5xl">
          Process data,
          <br />
          clearly monitored.
        </h1>
        <p className="mt-5 max-w-lg text-sm leading-7 text-muted">
          Review supplied refinery sensor history, observed trends, and statistical anomaly
          candidates. This dashboard is a historical replay, not a live control system.
        </p>
        <div className="mt-8 flex flex-wrap gap-2 text-xs text-slate-300">
          <span className="rounded-full border border-line bg-panel px-3 py-1.5">
            Historical dataset
          </span>
          <span className="rounded-full border border-line bg-panel px-3 py-1.5">
            Read-only monitoring
          </span>
          <span className="rounded-full border border-line bg-panel px-3 py-1.5">
            No unverified units or limits
          </span>
        </div>
      </section>

      <section className="mx-auto flex w-full max-w-md items-center py-8 lg:py-16">
        <div className="w-full rounded-2xl border border-line bg-panel p-6 shadow-panel sm:p-8">
          <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-panelRaised text-teal">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-semibold text-slate-100">
            {isRegistering ? 'Create a Viewer account' : 'Sign in to monitoring'}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {isRegistering
              ? 'Registration creates a read-only Viewer account.'
              : 'Use your HGU portal account to continue.'}
          </p>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <label className="block text-sm text-slate-300">
              Email address
              <input
                autoComplete="email"
                className="mt-2 h-11 w-full rounded-lg border border-line bg-ink px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-teal/60 focus:ring-2 focus:ring-teal/10"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                required
                type="email"
                value={email}
              />
            </label>
            <label className="block text-sm text-slate-300">
              Password
              <input
                autoComplete={isRegistering ? 'new-password' : 'current-password'}
                className="mt-2 h-11 w-full rounded-lg border border-line bg-ink px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-teal/60 focus:ring-2 focus:ring-teal/10"
                minLength={isRegistering ? 10 : undefined}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isRegistering ? 'At least 10 characters' : 'Enter your password'}
                required
                type="password"
                value={password}
              />
            </label>

            {error && (
              <p
                className="rounded-lg border border-rose-300/20 bg-rose-400/5 p-3 text-sm text-rose-200"
                role="alert"
              >
                {error}
              </p>
            )}

            <button
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal px-4 text-sm font-semibold text-ink transition hover:bg-teal/90 disabled:cursor-wait disabled:opacity-60"
              disabled={submitting}
              type="submit"
            >
              {submitting
                ? 'Connecting…'
                : isRegistering
                  ? 'Create Viewer account'
                  : 'Sign in'}
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </form>

          <div className="mt-5 border-t border-line pt-4 text-center text-xs text-muted">
            {isRegistering ? 'Already have an account?' : 'New to the portal?'}{' '}
            <button
              className="font-medium text-teal hover:text-teal/80"
              onClick={() => switchMode(isRegistering ? 'login' : 'register')}
              type="button"
            >
              {isRegistering ? 'Sign in' : 'Create a Viewer account'}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
