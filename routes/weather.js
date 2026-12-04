const router = require('express').Router();
const { HttpError, str } = require('../lib/util');

// Open-Meteo: free, no API key. Responses are cached for 15 minutes.
const cache = new Map();
const TTL = 15 * 60 * 1000;

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new HttpError(502, 'Weather service is not responding');
  return r.json();
}

function category(code) {
  if (code === 0) return 'clear';
  if (code <= 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'storm';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  return 'cloud';
}

// Plain codes; the app turns them into Kannada / English sentences.
function advice(cur, daily) {
  const rainToday = daily.precipitation_probability_max?.[0] ?? 0;
  const rainSoon = Math.max(daily.precipitation_probability_max?.[1] ?? 0, daily.precipitation_probability_max?.[2] ?? 0);
  const codes = [];
  if (rainToday >= 60) codes.push('rain');
  else if (rainSoon >= 60) codes.push('rainSoon');
  if (cur.relative_humidity_2m >= 85) codes.push('humid');
  if (cur.wind_speed_10m >= 20) codes.push('wind');
  if ((daily.temperature_2m_max?.[0] ?? 0) >= 36) codes.push('hot');
  return codes.length ? codes : ['good'];
}

router.get('/geocode', async (req, res) => {
  const q = str(req.query.q, 80);
  if (q.length < 2) throw new HttpError(400, 'Type at least 2 letters');
  const data = await getJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`,
  );
  res.json({
    results: (data.results || []).map((r) => ({
      name: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
      lat: r.latitude, lon: r.longitude,
    })),
  });
});

router.get('/', async (req, res) => {
  const loc = req.user.location;
  if (!loc || typeof loc.lat !== 'number') throw new HttpError(404, 'Set your location first');
  const key = `${loc.lat.toFixed(2)},${loc.lon.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return res.json(hit.body);

  const data = await getJson(
    'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${loc.lat}&longitude=${loc.lon}`
    + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + '&timezone=auto&forecast_days=5',
  );
  const d = data.daily;
  const body = {
    place: loc.name,
    current: {
      temp: Math.round(data.current.temperature_2m),
      humidity: Math.round(data.current.relative_humidity_2m),
      wind: Math.round(data.current.wind_speed_10m),
      kind: category(data.current.weather_code),
      rainChance: d.precipitation_probability_max?.[0] ?? null,
    },
    days: d.time.map((date, i) => ({
      date, kind: category(d.weather_code[i]),
      max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]),
      rainChance: d.precipitation_probability_max?.[i] ?? null,
    })),
    advice: advice(data.current, d),
  };
  cache.set(key, { at: Date.now(), body });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  res.json(body);
});

module.exports = router;
