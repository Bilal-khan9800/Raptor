export function normalizeDeparture(value) {
  if (!value) return '';
  const parts = String(value).trim().split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1] || '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return String(value).trim();
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeToSeconds(t) {
  if (!t) return 0;
  const [h, m, s] = t.split(':').map(Number);
  return h * 3600 + m * 60 + (s || 0);
}

export function formatCaliforniaClock(date = new Date()) {
  const califDate = new Date(date.toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(califDate.getHours())}:${pad(califDate.getMinutes())}:${pad(califDate.getSeconds())}`;
}
