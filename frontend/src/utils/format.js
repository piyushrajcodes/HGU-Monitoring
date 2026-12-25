const valueFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

export function formatValue(value) {
  return Number.isFinite(value) ? valueFormatter.format(value) : '—';
}

export function formatTimestamp(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

export function formatPercent(value) {
  return Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : '—';
}

export function dateOnly(value) {
  return typeof value === 'string' ? value.slice(0, 10) : '';
}

export function shiftDate(date, days) {
  const [year, month, day] = dateOnly(date).split('-').map(Number);
  if (!year || !month || !day) return '';
  const shifted = new Date(Date.UTC(year, month - 1, day));
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

export function errorMessage(error) {
  return (
    error.response?.data?.error?.message ||
    error.message ||
    'The request could not be completed.'
  );
}
