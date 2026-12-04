# Build spec (Phase A: ย.8-2, ย.8-3, ย.8-7)

Read PLAN.md, RESEARCH.md (sections 1, 2, 8) and TERMS.md section 10 for the law. This file fixes how the app is built so parallel agents fit together.

## Ground rules for every agent
- Vite + TypeScript, strict. No code comments (names explain the code; the why goes in this file or the README). Tool directives are fine.
- Don't add dependencies beyond package.json without saying why in your report.
- Engine code (src/engine/) is pure: no DOM, no map, no three.js. Local metres in, plain data out.
- Shared types live in src/engine/types.ts. Don't change them without saying so in your report; additive fields are fine.
- Every rule value in the UI cites its clause (Source.label like "BMA 2544 ข้อ 50", url to the PDF/reprint from RESEARCH.md).

## Layout
| Path | Owner | What |
|---|---|---|
| src/engine/types.ts | orchestrator | Shared types |
| src/engine/geo.ts | engine | lon/lat ↔ local metres, area, ring orientation, self-intersection, capsule buffers, polygon-clipping wrappers |
| src/engine/rules.ts | engine | Rule data per building type, with sources |
| src/engine/analyse.ts | engine | analyse(input): Analysis |
| src/engine/designs.ts, checks.ts | designs agent (wave 2) | designs(analysis): Design[] |
| src/map/*, src/ui/*, src/main.ts, index.html | map/UI agent | Map, drawing, three.js layer, panels |
| public/data/ | map agent | ย.8 zones GeoJSON, ordinance polygons overlapping ย.8 |

## Coordinates
- Local frame: origin at the plot's first vertex or centroid, x east, y north, metres. Equirectangular: x = (lon−lon0)·cos(lat0)·111320, y = (lat−lat0)·110574. Good to ~0.1% at plot scale.
- Plot ring: CCW, no repeated closing vertex. Edge i runs plot[i] → plot[(i+1) % n].
- MultiPoly is the polygon-clipping format: Polygon[] where Polygon = [outer, ...holes], rings in local metres.

## Engine model
### Validation (Analysis.errors → ok=false, no envelope)
Fewer than 3 vertices; self-intersecting ring; area < 100 m²; area > 200,000 m²; no road frontage selected; road width ≤ 0 or > 100 m. Warnings (ok stays true): road < 6 m, plot > 30,000 m² (18 m road rule), edges shorter than 1 m.

### Zone (layer 1, plan ข้อ ๑๕)
FAR 6 (×(1+bonus%), bonus 0–20, so cap 7.2), OSR ≥ 5% of GFA, ≥ 50% of open space permeable/planted (flag, assumption). Use gates for office/hotel come from docs/office-hotel.md; condo is not gated in ย.8.

### Two regimes
Every design falls in one; the engine returns both envelopes.
- **standard**: building height < 23 m AND GFA < 10,000 m². Setbacks: road edges max(BMA ข้อ 50 front setback, 2 m clear space BMA ข้อ 55); other edges 3 m (windows, BMA ข้อ 54 / MR 55 ข้อ 50, 8 m threshold, assume building > 15 m and has windows). maxHeightM = 23 (exclusive: designs must stay below). maxGfaM2 = min(FAR cap, 9,999).
- **highrise** (MR 33: ≥ 23 m or ≥ 10,000 m²): road edges max(front setback, 6); other edges 6 (MR 33 ข้อ 4; the 6 m fire lane of ข้อ 3 fits in it). maxGfaM2 = FAR cap. allowed only if some road edge has length ≥ 12 m, width ≥ 10 m and roadContinuous is true (MR 33 ข้อ 2). If GFA could exceed 30,000 m² the road must be ≥ 18 m: the envelope's maxGfaM2 drops to 30,000 when no edge qualifies at 18 m.

### Front setback (BMA ข้อ 50 / MR 55 ข้อ 41), measured from the plot edge (assumed = road boundary)
W < 10: 6 m from centreline → max(0, 6 − W/2). 10 ≤ W ≤ 20: W/10. W > 20: 2 m.

### Footprint
base = plot − ∪ capsule(edge_i, setback_i), capsule = segment buffered by radius r (round ends, ≥ 16 segments per half circle). This is "distance to edge i ≥ setback_i" exactly, and handles concave plots and splits (result can be several polygons).

### Height vs road (BMA ข้อ 49, MR 55 ข้อ 44)
For road edge i with width W_i: h(p) ≤ 2·(dist(p, segment_i) + W_i).
- nearest mode (default, stricter): h(p) = min over all road edges.
- wider mode (MR 55 ข้อ 46, flagged): use only the widest road edge(s).
sectionAt(z) = base − ∪_i capsule(edge_i, z/2 − W_i) for the road edges in play (skip when radius ≤ 0); empty for z ≥ maxHeightM in standard. heightAt(p) = min(regime cap, min_i 2(d_i+W_i)) inside base, 0 outside.

### Rules list
Analysis.rules lists every value that applies, each with sources and status: FAR, bonus, OSR, permeable share, 30% plot open space (BMA ข้อ 52(1), MR 33 ข้อ 6), front setback per road, side setback per regime, clear space, height-vs-road, high-rise threshold and access gate, extra-large threshold, parking ratio, stall size, EIA threshold, large-building definition.

### Gates (Analysis.gates)
Use allowed in zone (by type, size, road, station); high-rise road access; ordinance overlap warning (pass=null).

## Designs (wave 2)
- Slab: double-loaded bar, depth 16–22 m (office up to 25 m), largest rectangle in the envelope section over orientations (each edge direction), floors stacked; floor k footprint = slab rect ∩ sectionAt(top of floor k) so it terraces under the road slope.
- Podium + tower: podium 2–4 floors (lobby + parking) inside base with coverage ≤ 70% of plot; tower floorplate 600–1,200 m² placed where sectionAt is tallest (furthest from the road).
- Floor-to-floor: condo 3.0 m, hotel 3.2 m, office 3.8 m, parking 3.0 m, lobby 4.5 m.
- Parking counts toward GFA (flagged). Condo: assume units ≥ 60 m² exist → 1/unit; large building → max(1/unit, GFA_nonparking/120); round up. Gross area per stall 30 m² (2.4×5 + aisle share, BMA ข้อ 86, 88).
- GFA ≤ maxGfa of the regime; solve parking + residential split so the totals add up exactly: Σ floor areas = GFA.
- Checks computed from geometry: FAR, OSR (open space = plot − ground footprint), 30% plot open space, setbacks (every floor ⊆ sectionAt of its top), height (top ≤ heightAt everywhere), regime and road access, parking provided ≥ required, ≥ 15 stalls needs road ≥ 6 m (BMA ข้อ 90), EIA flag (≥ 80 units or ≥ 4,000 m²), large-building flag.
- If nothing fits: feasible=false with a reason.

## Performance
analyse + designs must run in < 30 ms for a 10-vertex plot so dragging recomputes every frame (throttled to rAF).

## Area ordinances (layer 3)
Readings live in src/engine/ordinance-readings.ts (from docs/ordinances/verified.json); polygons in public/data/y8-ordinances.geojson (regenerate with scripts/build-ordinances.mjs). main.ts clips each polygon to the drawn plot in local metres and passes input.ordinances to analyse() for all three building types.
- Height caps are inclusive and measured from road level: sectionAt and heightAt cut the envelope over the rule area.
- A banned use, or a floor-area cap that binds this use, is a keep-out zone: it is subtracted from the buildable base. If what is left of the plot is under max(100 m², 2% of the plot), the use is not allowed (use-allowed gate fails with a plain reason); a floor-area cap then applies to the whole plot instead of a keep-out.
- Uses with a unresolved or low-confidence reading, and every 6.x strip (read from retyped copies), add a pass-null "Check with the district office" note.
- River bands (2.6): 0-3 m no building, 3-15 m up to 8 m, 15-45 m up to 16 m, measured from the basemap water layer; with no water loaded the whole overlap is the 16 m band plus a check-on-site note.
- 7.1 (retail only) does not limit condo, office or hotel and is not modelled; 7.2 and 3.1 are dropped from the data.
