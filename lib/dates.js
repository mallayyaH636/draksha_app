// Dates are stored as plain "YYYY-MM-DD" strings in the farm's time zone,
// so a spray planned for 12 Dec stays on 12 Dec for every device.
const TZ = process.env.TZ_NAME || 'Asia/Kolkata';

function todayStr(d = new Date()) {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function isDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(s + 'T00:00:00Z');
  return !isNaN(t) && t.toISOString().slice(0, 10) === s;
}

module.exports = { TZ, todayStr, addDays, isDateStr };
