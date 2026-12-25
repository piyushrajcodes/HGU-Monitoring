import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react';

const styles = {
  connected: {
    className: 'border-teal/20 bg-teal/10 text-teal',
    label: 'Gateway connected',
    Icon: CheckCircle2,
  },
  offline: {
    className: 'border-rose-400/20 bg-rose-400/10 text-rose-200',
    label: 'Gateway unavailable',
    Icon: CircleAlert,
  },
  loading: {
    className: 'border-slate-600 bg-slate-800/60 text-slate-300',
    label: 'Checking gateway',
    Icon: LoaderCircle,
  },
};

export default function ConnectionStatus({ status }) {
  const current = styles[status] || styles.loading;
  const { Icon } = current;

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${current.className}`}
      role="status"
    >
      <Icon
        aria-hidden="true"
        className={`h-3.5 w-3.5 ${status === 'loading' ? 'animate-spin' : ''}`}
      />
      {current.label}
    </span>
  );
}
