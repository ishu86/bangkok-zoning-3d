# ย.๘ demo site and building-height data

Measured 2026-12-03. Zone polygons: data/y8-zones-2556.geojson.

## 1. Demo site
- Road: ถนนเทอดดำริ (Thoet Damri Rd), OSM way 175807254, highway=tertiary. No lanes or width tag.
- Point: 13.7867809, 100.5325867, on the road, inside ย.๘-๗ (point-in-polygon checked).
- Within 500 m: OSM 20-level tower at 13.7888696, 100.5318475 (about 250 m north); 8-level at 13.7882479, 100.529585; several 5-level.
- Gap: road reserve width is not in OSM, so the 10 m+ check is unverified. Measure it on aerial imagery or in BMA/DOH road data before use.
- Rejected: ถนนพระรามที่ 5 (way 156420657, secondary, 4 lanes) is wider, but its nodes never enter ย.๘-๗.
- ย.๘-๒ and ย.๘-๓ have few tall OSM buildings: 5 and 43 buildings within 500 m of centroid.

## 2. Height coverage, 500 m radius
| Site | OSM buildings | OSM with levels | OSM with height | Overture buildings | Overture with height | Overture with num_floors | Overture est. >= 24 m |
|---|---|---|---|---|---|---|---|
| Demo point (ย.๘-๗) | 655 | 74 (11.3%) | 0 | 981 | 0 | 64 (6.5%) | 3 |
| ย.๘-๗ centroid | 798 | 100 (12.5%) | 0 | 1021 | 0 | 98 (9.6%) | 2 |
| ย.๘-๒ centroid | 5 | 1 (20%) | 0 | 2246 | 0 | 0 | 0 |
| ย.๘-๓ centroid | 43 | 0 | 0 | 1790 | 0 | 0 | 0 |

Overture counts came from DuckDB on GeoParquet, release 2026-11-18.0 (latest per STAC). Height is 0 everywhere, so the fallback rule decides most heights.

## 3. Overture PMTiles check
- PMTiles URL: https://tiles.overturemaps.org/2026-11-18.0/buildings.pmtiles (from the STAC buildings catalog).
- GET with Origin plus Range bytes=0-16383: HTTP 206, ACAO *, Content-Range exposed. File is about 181 GB.
- OPTIONS preflight with Range header: HTTP 403. A browser fetch from another origin may fail. Test in a browser before relying on it.
- Overture docs say PMTiles are for inspection only ("Don't use these tiles in production"), and layers can change without notice.
- Not measured: height share inside the PMTiles. The GeoParquet numbers above are the proxy.

## 4. OpenFreeMap
- TileJSON at https://tiles.openfreemap.org/planet, layer `building`: fields render_height, render_min_height, colour, hide_3d.
- Not verified: how render_height is filled for untagged buildings.

## 5. Recommendation
1. Use OpenFreeMap's building layer for display. Overture PMTiles are not for production and the preflight returned 403.
2. Height for envelope math, first match wins:
   a. `height` tag in metres
   b. `building:levels` x 3 m (OSM) or `num_floors` x 3 m (Overture)
   c. default 12 m (4 storeys). This is an assumption, not sourced.
3. Expect about 88-94% of buildings in these areas to use the default. The default matters more than the source.
4. Next: measure the Thoet Damri road width, then check how OpenFreeMap sets render_height.
