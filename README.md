# portland-me-weather

Daily NWS forecast for Portland, Maine (not Oregon), saved as JSON.

- Source: [api.weather.gov](https://www.weather.gov/documentation/services-web-api), the official NWS API behind forecast.weather.gov
- Schedule: GitHub Actions, 22:23, 00:23, 03:23 and 06:23 UTC daily (GitHub often starts these hours late), plus a manual "Run workflow" button
- Output: [`data/portland-me-weather.json`](data/portland-me-weather.json)

Read it from:

```
https://raw.githubusercontent.com/daigofuji/portland-me-weather/main/data/portland-me-weather.json
```

## Fields

| Field | Meaning |
|---|---|
| `nws_update_time` | When NWS last updated the forecast. Treat the file as stale if this is more than 24 hours old |
| `week_ahead_line` | Ready-to-paste line, e.g. `Week ahead: Fri sunny 39/29 · Sat partly sunny 37/26` |
| `days[]` | Per local date: `conditions`, `high`, `low`, `hazards` (active NWS alert names that day). Slice it for fewer days |
| `periods[]` | The raw NWS periods, trimmed. For checking `days` when the line looks wrong |

The file only changes, and the workflow only commits, when NWS updates the forecast.

If NWS fails after four tries, the run fails and the previous file stays as is.

## Run locally

```
node update-weather.mjs
```

Node 26+ (see `.nvmrc`), no dependencies.
