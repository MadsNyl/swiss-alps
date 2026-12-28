# swiss-alps

Cartoon 3D map of Switzerland (three.js + Vite) for planning ski and hiking
day trips **from Zürich HB**, with SBB travel times and **GA travelcard** prices.
Deployed at https://alps.madsnylund.no via `../infra` (`src/projects/swiss-alps.ts`).

Visual style is modelled on oslobarcrawl.no: warm vintage poster map: cream land,
olive greens, deep-teal water, gold/orange/brick routes, Barlow Condensed
wordmarks, painterly sunset clouds, grain, numbered teardrop pins, red marquee.

## Run

```sh
bun install
bun run dev        # http://localhost:5173
bun run build      # tsc + vite build → dist/
```

Deep link a spot: `/#ski-zermatt`, `/#hike-rigi` (ids are `<mode>-<id>` from the data files).

## Layout

- `src/data/ski.json`, `src/data/hike.json` — researched spots (see below).
- `src/data/geo.json` — simplified border + lakes; `src/data/peaks.json` — ~2,100 real
  summits from OpenStreetMap. Regenerate both with `scripts/build-geo.py`.
- `src/spots.ts` — normalises both data files into one `Spot` model (prices, facts, season).
- `src/geo.ts` — projection (1 unit = 1 km, Zürich HB at origin), altitude scale.
- `src/scene/` — `map.ts` (slab, lakes, summits, forests), `peak.ts` (spot massif),
  `routes.ts` (arcs + train), `zurich.ts`, `toon.ts` (palette + cel shading).
- `src/sbb.ts` — live connections from transport.opendata.ch (CORS-open, SBB data) + SBB deep link.
- `src/ui.ts` — sidebar list (a bottom drawer at ≤ 960px, closed by default), detail card. `src/main.ts` — scene, camera, input, label LOD.

## Data notes

- Researched Dec 2026. Travel times = fastest Saturday-morning connection from
  Zürich HB. Prices/dates marked `approx` are estimates: refresh before each season.
- GA rules: train always free; mountain transport is free / 50% / special price per
  operator (field `gaNote`). Ski passes have **no** GA discount; SBB Snow'n'Rail is the
  only rail-linked discount.
- `sbbStation` overrides the stop name sent to the timetable API when `station` is descriptive.
