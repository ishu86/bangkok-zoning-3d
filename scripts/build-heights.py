"""Build public/data/y8-heights.json: Google Open Buildings 2.5D Temporal (2023) heights per Overture building.

Run: uv run --with rasterio --with shapely --with pyproj --with duckdb --with numpy python scripts/build-heights.py [work_dir]

Reads the zone window by HTTP range requests from the public GCS bucket (2 m overview, no full tile download).
Per footprint: p90 of building_height over pixels with building_presence >= 0.5, all pixels if fewer than 4, rounded to 0.5 m.
"""
import gzip
import json
import sys
from collections import defaultdict
from pathlib import Path

import duckdb
import numpy as np
import rasterio
import shapely
from pyproj import Transformer
from rasterio.features import rasterize
from rasterio.windows import Window
from shapely import wkb
from shapely.geometry import shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
WORK = Path(sys.argv[1] if len(sys.argv) > 1 else "/private/tmp/claude-501/obt/work")
WORK.mkdir(parents=True, exist_ok=True)
OVERTURE_RELEASE = "2026-11-18.0"
OVERTURE_PARQUET = f"s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=buildings/type=building/*"
BUCKET = "https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/30e2c_2023_06_30/"
TILES = ["tile_e8vOJWI2QUE.tif", "tile_wHHmRWWfT5c.tif"]
BUFFER_M = 300
CELL_M = 2000
MARGIN_M = 100
DOWNSAMPLE = 4
MIN_PRESENCE = 0.5
MIN_PRESENCE_PIXELS = 4
HEIGHT_STEP_M = 0.5
BAND_HEIGHT, BAND_PRESENCE = 2, 3

to_utm = Transformer.from_crs("epsg:4326", "epsg:32647", always_xy=True).transform

zones = json.load(open(ROOT / "public/data/y8-zones-2556.geojson"))
area = shapely.transform(unary_union([shape(f["geometry"]) for f in zones["features"]]), lambda c: np.column_stack(to_utm(c[:, 0], c[:, 1])))
area = area.buffer(BUFFER_M)
to_lonlat = Transformer.from_crs("epsg:32647", "epsg:4326", always_xy=True).transform
minx, miny, maxx, maxy = shapely.transform(shapely.box(*area.bounds), lambda c: np.column_stack(to_lonlat(c[:, 0], c[:, 1]))).bounds

cache = WORK / "overture.parquet"
if not cache.exists():
    con = duckdb.connect()
    con.execute("install httpfs; load httpfs; install spatial; load spatial; set s3_region='us-west-2'")
    con.execute(
        f"""copy (select id, ST_AsWKB(geometry) as geom from read_parquet('{OVERTURE_PARQUET}', hive_partitioning=1)
        where bbox.xmin > {minx} and bbox.xmax < {maxx} and bbox.ymin > {miny} and bbox.ymax < {maxy}
        and coalesce(is_underground, false) = false) to '{cache}' (format parquet)"""
    )
rows = duckdb.connect().execute(f"select id, geom from read_parquet('{cache}')").fetchall()
ids = [r[0] for r in rows]
geoms = shapely.transform(np.array([wkb.loads(bytes(r[1])) for r in rows], dtype=object), lambda c: np.column_stack(to_utm(c[:, 0], c[:, 1])))
shapely.prepare(area)
inside = shapely.intersects(area, geoms)
ids = [i for i, keep in zip(ids, inside) if keep]
geoms = geoms[inside]
print("overture footprints in area:", len(ids))

centroids = shapely.centroid(geoms)
cx, cy = shapely.get_x(centroids), shapely.get_y(centroids)

heights = {}
env = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", CPL_VSIL_CURL_ALLOWED_EXTENSIONS=".tif", GDAL_HTTP_MULTIPLEX="YES")
with rasterio.Env(**env):
    for name in TILES:
        with rasterio.open("/vsicurl/" + BUCKET + name) as ds:
            left, bottom, right, top = ds.bounds
            in_tile = (cx >= left) & (cx < right) & (cy >= bottom) & (cy < top)
            cells = defaultdict(list)
            for i in np.flatnonzero(in_tile):
                cells[(int(cx[i] // CELL_M), int(cy[i] // CELL_M))].append(i)
            for n, ((gx, gy), members) in enumerate(sorted(cells.items())):
                x0, x1 = max(gx * CELL_M - MARGIN_M, left), min((gx + 1) * CELL_M + MARGIN_M, right)
                y0, y1 = max(gy * CELL_M - MARGIN_M, bottom), min((gy + 1) * CELL_M + MARGIN_M, top)
                col0 = int((x0 - left) // (0.5 * DOWNSAMPLE)) * DOWNSAMPLE
                row0 = int((top - y1) // (0.5 * DOWNSAMPLE)) * DOWNSAMPLE
                col1 = min(ds.width, -(-int((x1 - left) / 0.5) // DOWNSAMPLE) * DOWNSAMPLE)
                row1 = min(ds.height, -(-int((top - y0) / 0.5) // DOWNSAMPLE) * DOWNSAMPLE)
                window = Window(col0, row0, col1 - col0, row1 - row0)
                data = ds.read([BAND_HEIGHT, BAND_PRESENCE], window=window, out_shape=(2, (row1 - row0) // DOWNSAMPLE, (col1 - col0) // DOWNSAMPLE))
                height, presence = data
                transform = ds.window_transform(window) * rasterio.Affine.scale(DOWNSAMPLE)
                valid = np.isfinite(height) & (height > 0) & np.isfinite(presence)
                for i in members:
                    bx0, by0, bx1, by1 = geoms[i].bounds
                    c0 = max(int((bx0 - transform.c) / transform.a) - 1, 0)
                    c1 = min(int((bx1 - transform.c) / transform.a) + 2, height.shape[1])
                    r0 = max(int((by1 - transform.f) / transform.e) - 1, 0)
                    r1 = min(int((by0 - transform.f) / transform.e) + 2, height.shape[0])
                    if c1 <= c0 or r1 <= r0:
                        continue
                    local = transform * rasterio.Affine.translation(c0, r0)
                    mask = rasterize([(geoms[i], 1)], out_shape=(r1 - r0, c1 - c0), transform=local, all_touched=True).astype(bool)
                    mask &= valid[r0:r1, c0:c1]
                    strong = mask & (presence[r0:r1, c0:c1] >= MIN_PRESENCE)
                    picked = strong if strong.sum() >= MIN_PRESENCE_PIXELS else mask
                    if not picked.any():
                        continue
                    p90 = np.percentile(height[r0:r1, c0:c1][picked], 90)
                    heights[ids[i]] = round(p90 / HEIGHT_STEP_M) * HEIGHT_STEP_M
                print(name, n + 1, "/", len(cells), len(heights), flush=True)

print("footprints without data or outside tiles:", len(ids) - len(heights))

compact = lambda i: i.replace("-", "")
for length in range(6, 33):
    prefixes = {compact(i)[:length] for i in ids}
    if len(prefixes) == len(set(compact(i) for i in ids)):
        break
print("key length:", length)
TALL_MIN_M = 15
out = {compact(i)[:length]: (int(h) if h == int(h) else h) for i, h in heights.items() if h >= TALL_MIN_M}
path = ROOT / "public/data/y8-heights.json"
path.write_text(json.dumps(out, separators=(",", ":")))
raw = path.read_bytes()
values = np.array(list(heights.values()))
print("covered:", len(heights), "of", len(ids), f"({len(heights) / len(ids):.1%})")
print("height percentiles p10/25/50/75/90/99:", np.percentile(values, [10, 25, 50, 75, 90, 99]).round(1).tolist())
print("share >= 24 m:", round(float((values >= 24).mean()), 3), "max:", values.max())
print("file bytes:", len(raw), "gzip bytes:", len(gzip.compress(raw)))
