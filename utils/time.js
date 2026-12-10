// Nigeria (Africa/Lagos, WAT) is permanently UTC+01:00 with no daylight saving time.
const WAT_OFFSET_MS = 60 * 60 * 1000;
const POS_TIMEZONE = 'Africa/Lagos';

function toWatShifted(date = new Date()) {
  return new Date(new Date(date).getTime() + WAT_OFFSET_MS);
}

function formatWatDayKey(date = new Date()) {
  const d = toWatShifted(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getWatHour(date = new Date()) {
  return toWatShifted(date).getUTCHours();
}

function getWatYear(date = new Date()) {
  return toWatShifted(date).getUTCFullYear();
}

function parseWatDateBoundary(input, endOfDay = false) {
  const suffix = endOfDay ? 'T23:59:59.999+01:00' : 'T00:00:00.000+01:00';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return new Date(`${input.trim()}${suffix}`);
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return new Date(NaN);
  return new Date(`${formatWatDayKey(parsed)}${suffix}`);
}

function watStartOfDay(input = new Date()) {
  return parseWatDateBoundary(input, false);
}

function watEndOfDay(input = new Date()) {
  return parseWatDateBoundary(input, true);
}

function addWatDays(date, deltaDays) {
  return new Date(date.getTime() + deltaDays * 24 * 60 * 60 * 1000);
}

function formatWatDateTime(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-NG', {
    timeZone: POS_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

module.exports = {
  POS_TIMEZONE,
  formatWatDayKey,
  getWatHour,
  getWatYear,
  watStartOfDay,
  watEndOfDay,
  addWatDays,
  formatWatDateTime,
};
