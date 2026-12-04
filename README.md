# Bangkok zoning 3D

Live: https://ishu86.github.io/bangkok-zoning-3d/

Draw a plot on the map in Bangkok zone ย.8, pick a road and a building type, and see the rules that apply, the space the building may fill, and concept designs with a pass/fail checklist, in 3D among the real buildings around it.

## Run

```sh
npm ci
npm run dev
npm test
npm run build
```

`.github/workflows/pages.yml` tests, builds and deploys `dist/` to GitHub Pages on every push to `main`.

## Layout

| Path | What it is |
|---|---|
| `src/engine` | Rules, allowed envelope, designs and checks. No DOM. |
| `src/map`, `src/line`, `src/ui` | Map, 3D layer, drawing and panels |
| `public/data` | The zone, ordinance and height data the app loads |
| `scripts` | Builds `public/data` from the raw sources |
| `docs/RESEARCH.md` | Every rule with its clause, source and status. Start here. |
| `docs/TERMS.md` | Glossary, and how the rules stack |
| `docs/SPEC.md` | What the tool does and how |
| `docs/SOURCES.md` | Link to every law PDF and dataset |
| `docs/ordinances/` | One reading per area ordinance, each checked by a second reader |
| `docs/pass-2/` | Second research pass: the prompt and the raw report |

## Data and sources

The raw data and law PDFs are not in the repo. `docs/SOURCES.md` links every one. Get them from there and put them in `data/` and `sources/` to rebuild.

| Data | Source | Used for |
|---|---|---|
| ย.8 zone polygons | BMA City Planning ArcGIS MapServer, layer 1 (2013 land-use plan) | `data/y8-zones-2556.geojson` → `public/data/y8-zones-2556.geojson` |
| Area ordinances | Same MapServer, layer 2 (building restriction zones) | `data/bma-building-restriction-zones.geojson` → `scripts/build-ordinances.mjs` → `public/data/y8-ordinances.geojson` |
| Building heights | Google Open Buildings 2.5D Temporal (2023), CC BY 4.0 | `scripts/build-heights.py` → `public/data/y8-heights.json` |
| Building footprints | Overture Maps buildings (PMTiles, release 2026-11-18.0) | Loaded live |
| Base map, roads | OpenFreeMap, © OpenStreetMap contributors | Loaded live |
| Law (links in `docs/SOURCES.md`) | Bangkok Comprehensive Plan 2013 (Royal Gazette 130/41ก), BMA Building Control Ordinance 2001, Ministerial Regulations 33 and 55 with amendments, parking MR 7/41, EIA notices, Town Planning Acts, Council of State opinions | See `docs/RESEARCH.md` section 0 for each document and where it was read (mostly ASA reprints at download.asa.or.th) |

Code: MIT, see `LICENSE`. Data keeps its own licence.

Not legal advice. The ordinance readings may be wrong; check `docs/RESEARCH.md` for what is verified and what is still open.
