# Haulcast

A weather-aware truck trip planner built with React, TypeScript, MapLibre GL and Django. Enter two places, a departure time, cargo weight and checkpoint spacing to compare truck routes by their forecast exposure.

**[Open the hosted planner](https://haulcast-route-planner.vercel.app)** · [Walkthrough notes](docs/walkthrough.md)

The first screen shows a reproducible Chicago–Indianapolis example. Its three truck routes come from Valhalla and OpenStreetMap. Its December 5 weather is an illustrative moving-weather scenario. **Plan a trip** runs the live TomTom and Open-Meteo pipeline. Click a checkpoint for its arrival forecast, or scrub the map timeline to inspect the corridor at a single instant.

![Chicago to Indianapolis route options, checkpoint risks and forecast timeline](docs/planner.png)

## Run locally

Use Python 3.13 and Node 22.12 or newer. The frontend and all example data run without credentials. Live geocoding and truck routing require a server-side `TOMTOM_API_KEY` with access to Geocoding and Routing.

```sh
python3.13 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
# If using a local .env, export its values in this backend shell.
set -a
. ./.env
set +a
python backend/manage.py runserver
```

Skip the three environment-loading lines for an example-only session. In a second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open the URL printed by Vite. It proxies `/api` to Django on port 8000. Production uses one Vercel Hobby project with a static frontend and a Python WSGI function. Configure the server key in the project's production environment and redeploy. The app has no database or user accounts.

## From a route to a recommendation

1. **Find truck options.** Ask TomTom for its primary truck route and two alternatives. Keep distinct returned geometries. Some locations have fewer viable options. The cargo input belongs to the assessment’s weather rules. Gross vehicle weight would require the truck’s tare weight.
2. **Put time on the road.** Sample at the selected 10, 25 or 50 miles and include the exact destination. Interpolate along road geometry between the provider’s cumulative distance/time anchors. If an intermediate anchor is absent, interpolate between its neighboring anchors. Local departure times resolve to UTC before arithmetic. Display times carry the selected zone.
3. **Match each ETA to weather.** Batch and deduplicate location requests. Interpolate sustained 10 m wind between hourly readings. Liquid rain is rain plus showers, and snow is snowfall depth. The precipitation bucket ends at the next whole hour, or at the ETA itself on an exact hour. Rates use inches per hour. [Open-Meteo variables](https://open-meteo.com/en/docs)
4. **Calculate exposure.** Each segment inherits the worse of its endpoint ratings. Accumulate actual segment length, including the shorter final stretch. Unknown readings make the route ineligible. A known No Travel condition takes precedence even if another reading is missing.
5. **Recommend.** Among eligible routes, compare Severe miles, High miles, distance-weighted average severity (Low = 0 through No Travel = 4), then drive time, in that order. The explanation names the deciding factor. Exact ties retain provider order. When all options are blocked or incomplete, the planner shows the routes and withholds a recommendation.

### Risk thresholds

| Condition | Low | Moderate | High | Severe | No Travel |
| --- | --- | --- | --- | --- | --- |
| Sustained wind, mph | <25 | 25 to <35 | 35 to <45 | 45 to <55 | ≥55 |
| Liquid rain, in/hr | <0.10 | 0.10 to <0.25 | 0.25 to <0.50 | 0.50 to 1.00 | >1.00 |
| Snow, in/hr | <0.5 | 0.5 to <1.0 | 1.0 to <2.0 | 2.0 to 3.0 | >3.0 |

At a shared precipitation cutoff, the higher band applies. The explicit strict No Travel boundaries take precedence at exactly 1.00 and 3.0. For wind of 45 to <55 mph, cargo **over** 30,000 lb blocks travel. For wind of 35 to <45 mph, cargo **over** 40,000 lb raises risk to Severe. Classification uses the original reading before display rounding.

## Architecture and API

The Django domain module owns checkpoint geometry, exposure, thresholds and ranking. Provider adapters translate external responses into those inputs. Django views validate incoming trips and return JSON errors. React renders server decisions and owns only inspection state. The same domain code generates the bundled example.

| Endpoint | Contract |
| --- | --- |
| `GET /api/health` | Returns service readiness without spending provider quota. |
| `GET /api/places?q=Chicago` | Returns up to five place labels, longitude/latitude pairs and a time zone when available. |
| `POST /api/trips/plan` | Accepts the trip below. Returns routes, geometry, timed checkpoint readings, miles by severity, recommendation and 49 corridor frames. |

```json
{
  "origin": {"label":"Chicago, IL","point":[-87.6298,41.8781]},
  "destination": {"label":"Indianapolis, IN","point":[-86.1581,39.7684]},
  "zone": "America/Chicago",
  "departure": "2026-12-05T08:00",
  "load": 32000,
  "spacing": 25
}
```

Choose a future departure within five days when sending this example. The demo accepts routes up to 1,200 miles. These bounds keep live requests within the forecast horizon and the cost of fetching three routes predictable. In-memory caches and request limits apply per backend process. Forecast data lasts 30 minutes and full plans last 10 minutes.

The corridor map uses a bounded grid of up to 72 points around all route geometries. Each frame colors that grid for a single hour after departure. MapLibre blends neighboring samples for display. Checkpoint ratings use their own locations and ETAs. Scrubbing updates a small canvas texture in place with zero additional weather requests.

## Verification

```sh
python backend/manage.py check
python backend/manage.py test tests
cd frontend
npm run build
npx playwright install chromium
npm test
```

The Django suite covers threshold boundaries, strict weight overrides, missing readings, provider normalization, route ranking and the HTTP contract. Browser tests exercise geocoding ambiguity, mobile layout, selecting checkpoints, changing routes, all 49 slider positions and keeping results visible during a failed request. GitHub Actions runs both suites on pushes and pull requests.

## Data and attribution

- Live truck routing and geocoding use [TomTom](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route). Live forecasts use [Open-Meteo](https://open-meteo.com/), with weather data offered under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Map and example road data are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Regional tiles are supplied by [OpenFreeMap](https://openfreemap.org/) using the [OpenMapTiles schema](https://openmaptiles.org/). The saved truck paths came from the [FOSSGIS Valhalla demo](https://valhalla.openstreetmap.de/).
- The first load includes a small regional tile set and Noto Sans map glyphs. Live trips use the global tile service. See [asset licenses](docs/licenses/) and the refresh scripts in `scripts/`.
