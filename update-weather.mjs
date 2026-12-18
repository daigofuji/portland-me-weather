// Fetches the NWS forecast for Portland, Maine and writes data/portland-me-weather.json.
// Run daily by .github/workflows/update-weather.yml. Node 26+, no dependencies.

import { writeFile, mkdir } from 'node:fs/promises';

const LAT = 43.6621;
const LON = -70.256;
const TIME_ZONE = 'America/New_York';
const OUTPUT = 'data/portland-me-weather.json';
const DAYS = 7;

// NWS asks every client to identify itself with a User-Agent that includes contact info.
const HEADERS = {
  'User-Agent': '(portland-me-weather, github.com/daigofuji/portland-me-weather)',
  Accept: 'application/geo+json',
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// api.weather.gov returns occasional 500s, so retry with backoff before giving up.
async function fetchJson(url, attempts = 4) {
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, { headers: HEADERS });
      if (res.ok) return await res.json();
      console.warn(`Attempt ${i}: ${res.status} ${url}`);
    } catch (err) {
      console.warn(`Attempt ${i}: ${err.message} ${url}`);
    }
    if (i < attempts) await sleep(5000 * 3 ** (i - 1));
  }
  throw new Error(`Failed after ${attempts} attempts: ${url}`);
}

// "2026-12-18" for an ISO timestamp, in Portland's local time.
function localDate(iso) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

// "Fri" for a "2026-12-18" date string.
function weekday(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

// Names of alerts whose active span touches the given local date.
function hazardsOn(date, alerts) {
  const names = alerts
    .filter((a) => localDate(a.starts) <= date && date <= localDate(a.ends))
    .map((a) => a.event);
  return [...new Set(names)];
}

// One entry per local date: daytime period for conditions and high, that evening's night for the low.
function buildDays(periods, alerts) {
  const dates = [...new Set(periods.map((p) => localDate(p.startTime)))].slice(0, DAYS);

  return dates.map((date) => {
    const day = periods.find((p) => p.isDaytime && localDate(p.startTime) === date);
    // findLast: before 6am NWS lists an "Overnight" period dated today; we want "Tonight".
    const night = periods.findLast((p) => !p.isDaytime && localDate(p.startTime) === date);
    return {
      date,
      weekday: weekday(date),
      conditions: (day ?? night)?.shortForecast.toLowerCase() ?? null,
      high: day?.temperature ?? null,
      low: night?.temperature ?? null,
      tonight_only: !day,
      hazards: hazardsOn(date, alerts),
    };
  });
}

// "Week ahead: Fri sunny 39/29 · Sat partly sunny 37/26 · ..."
function buildLine(days) {
  const parts = days.map((d) => {
    const label = d.tonight_only ? `${d.weekday} tonight` : d.weekday;
    const temps = [d.high, d.low].filter((t) => t != null).join('/');
    const hazards = d.hazards.length ? ` (${d.hazards.join(', ')})` : '';
    return `${label} ${d.conditions} ${temps}${hazards}`;
  });
  return `Week ahead: ${parts.join(' · ')}`;
}

async function main() {
  const point = await fetchJson(`https://api.weather.gov/points/${LAT},${LON}`);
  const forecastUrl = point.properties?.forecast;
  if (!forecastUrl) throw new Error('points response has no forecast URL');

  const forecast = await fetchJson(forecastUrl);
  const periods = forecast.properties.periods;
  if (!periods?.length) throw new Error('Forecast has no periods');

  const alertData = await fetchJson(`https://api.weather.gov/alerts/active?point=${LAT},${LON}`);
  const alerts = alertData.features.map(({ properties: a }) => ({
    event: a.event,
    starts: a.onset ?? a.effective,
    ends: a.ends ?? a.expires,
  }));

  const days = buildDays(periods, alerts);
  // No run timestamps here: the file only changes, and commits, when NWS updates the forecast.
  const output = {
    nws_update_time: forecast.properties.updateTime,
    week_ahead_line: buildLine(days),
    days,
    periods: periods.map((p) => ({
      name: p.name,
      startTime: p.startTime,
      isDaytime: p.isDaytime,
      temperature: p.temperature,
      shortForecast: p.shortForecast,
    })),
  };

  await mkdir('data', { recursive: true });
  await writeFile(OUTPUT, `${JSON.stringify(output, null, 2)}\n`);
  console.log(output.week_ahead_line);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1); // Leaves yesterday's file in place and fails the workflow run.
});
