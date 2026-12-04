import { intersection, multiPolyArea, pointInRing, segmentsIntersect, toLocal, union } from '../engine/geo';
import { READINGS } from '../engine/ordinance-readings';
import type { MultiPoly, OrdinanceAreaHit, Ring, Vec2, ZoneInfo } from '../engine/types';

type LonLatPolygon = Vec2[][];

interface Region {
  polygons: LonLatPolygon[];
  bbox: [number, number, number, number];
}

export type DataCollection = GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>;

export const ZONES_FILE = 'y8-zones-2556.geojson';
export const ORDINANCES_FILE = 'y8-ordinances.geojson';

const collections = new Map<string, Promise<DataCollection>>();

export function loadCollection(name: string): Promise<DataCollection> {
  const cached = collections.get(name);
  if (cached) return cached;
  const promise = fetch(dataUrl(name)).then((response) => response.json());
  collections.set(name, promise);
  return promise;
}

interface Patch extends Region {
  zone: ZoneInfo;
}

interface Ordinance extends Region {
  name: string;
  code: string;
  site: string;
  urls: string[];
}

export interface ZoneData {
  patches: Patch[];
  ordinances: Ordinance[];
}

export interface OrdinanceHit {
  name: string;
  url: string | null;
  code: string;
}

export type ZoneLookup =
  | { kind: 'ok'; zone: ZoneInfo; ordinanceHits: OrdinanceHit[] }
  | { kind: 'outside' }
  | { kind: 'split'; subzone: string };

export interface RawFeature {
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
  properties: Record<string, string | number | null>;
}

const dataUrl = (name: string) => `${import.meta.env.BASE_URL}data/${name}`;

function toRegion(geometry: RawFeature['geometry']): Region {
  const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as LonLatPolygon[];
  const outer = polygons.flatMap((polygon) => polygon[0]);
  const lons = outer.map((p) => p[0]);
  const lats = outer.map((p) => p[1]);
  return { polygons, bbox: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] };
}

async function loadFeatures(name: string): Promise<RawFeature[]> {
  return (await loadCollection(name)).features as unknown as RawFeature[];
}

export async function loadZoneData(): Promise<ZoneData> {
  const [zoneFeatures, ordinanceFeatures] = await Promise.all([
    loadFeatures(ZONES_FILE),
    loadFeatures(ORDINANCES_FILE),
  ]);
  return zoneDataFromFeatures(zoneFeatures, ordinanceFeatures);
}

export function zoneDataFromFeatures(zoneFeatures: RawFeature[], ordinanceFeatures: RawFeature[]): ZoneData {
  const patches = zoneFeatures.map((feature): Patch => {
    const p = feature.properties;
    return {
      ...toRegion(feature.geometry),
      zone: {
        code: String(p.LUP_ZONE),
        subzone: String(p.LUP_SUBZON),
        far: Number(p.LUP_FAR),
        osrPct: Number(p.LUP_OSR),
        ordinances: [],
      },
    };
  });
  const ordinances = ordinanceFeatures.map((feature): Ordinance => {
    const p = feature.properties;
    const code = String(p.BD_CODE);
    const urls = [p.BD_URL1, p.BD_URL2, p.BD_URL3].filter((u): u is string => typeof u === 'string' && u.trim() !== '').map((u) => u.trim());
    return { ...toRegion(feature.geometry), name: READINGS[code]?.name ?? String(p.BD_SHORTNAME).trim(), code, site: p.BD_SITE === null ? '' : String(p.BD_SITE).trim(), urls };
  });
  return { patches, ordinances };
}

function inPolygon(point: Vec2, polygon: LonLatPolygon): boolean {
  const [outer, ...holes] = polygon;
  return pointInRing(point, outer) && !holes.some((hole) => pointInRing(point, hole));
}

const inBox = (point: Vec2, [minLon, minLat, maxLon, maxLat]: Region['bbox']) => point[0] >= minLon && point[0] <= maxLon && point[1] >= minLat && point[1] <= maxLat;

const inRegion = (point: Vec2, region: Region) => inBox(point, region.bbox) && region.polygons.some((polygon) => inPolygon(point, polygon));

const DEGENERATE_TWICE_AREA_DEG2 = 1e-14;

function centroid(ring: Vec2[]): Vec2 {
  const [originX, originY] = ring[0];
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  ring.forEach(([lon1, lat1], i) => {
    const [lon2, lat2] = ring[(i + 1) % ring.length];
    const [x1, y1, x2, y2] = [lon1 - originX, lat1 - originY, lon2 - originX, lat2 - originY];
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  });
  if (Math.abs(twiceArea) < DEGENERATE_TWICE_AREA_DEG2) {
    return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  }
  return [originX + cx / (3 * twiceArea), originY + cy / (3 * twiceArea)];
}

function ringsTouchPlot(polygon: LonLatPolygon, plot: Vec2[], box: Region['bbox']): boolean {
  const [minLon, minLat, maxLon, maxLat] = box;
  for (const ring of polygon) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (Math.max(a[0], b[0]) < minLon || Math.min(a[0], b[0]) > maxLon || Math.max(a[1], b[1]) < minLat || Math.min(a[1], b[1]) > maxLat) continue;
      if (pointInRing(a, plot)) return true;
      if (plot.some((corner, k) => segmentsIntersect(a, b, corner, plot[(k + 1) % plot.length]))) return true;
    }
  }
  return false;
}

function overlapsPlot(ordinance: Ordinance, plot: Vec2[]): boolean {
  const lons = plot.map((p) => p[0]);
  const lats = plot.map((p) => p[1]);
  const box: Region['bbox'] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const [minLon, minLat, maxLon, maxLat] = ordinance.bbox;
  if (minLon > box[2] || maxLon < box[0] || minLat > box[3] || maxLat < box[1]) return false;
  return ordinance.polygons.some((polygon) => plot.some((corner) => inPolygon(corner, polygon)) || ringsTouchPlot(polygon, plot, box));
}

export const insideZone = (data: ZoneData, point: Vec2) => data.patches.some((patch) => inRegion(point, patch));

export function lookupZone(data: ZoneData, plot: Vec2[]): ZoneLookup {
  const middle = centroid(plot);
  const patch = data.patches.find((candidate) => inRegion(middle, candidate));
  if (!patch) return { kind: 'outside' };
  if (!plot.every((vertex) => inRegion(vertex, patch))) return { kind: 'split', subzone: patch.zone.subzone };
  const seen = new Set<string>();
  const ordinanceHits = data.ordinances
    .filter((ordinance) => ordinance.code in READINGS && overlapsPlot(ordinance, plot))
    .filter((ordinance) => !seen.has(ordinance.name) && seen.add(ordinance.name))
    .map(({ name, urls, code }): OrdinanceHit => ({ name, url: urls[0] ?? null, code }));
  return { kind: 'ok', zone: { ...patch.zone, ordinances: ordinanceHits.map((hit) => hit.name) }, ordinanceHits };
}

const CROP_MARGIN_M = 1;

function cropRingToBox(ring: Ring, box: [number, number, number, number]): Ring {
  const [minX, minY, maxX, maxY] = box;
  const edges: { inside: (p: Vec2) => boolean; cut: (a: Vec2, b: Vec2) => Vec2 }[] = [
    { inside: (p) => p[0] >= minX, cut: (a, b) => [minX, a[1] + ((b[1] - a[1]) * (minX - a[0])) / (b[0] - a[0])] },
    { inside: (p) => p[0] <= maxX, cut: (a, b) => [maxX, a[1] + ((b[1] - a[1]) * (maxX - a[0])) / (b[0] - a[0])] },
    { inside: (p) => p[1] >= minY, cut: (a, b) => [a[0] + ((b[0] - a[0]) * (minY - a[1])) / (b[1] - a[1]), minY] },
    { inside: (p) => p[1] <= maxY, cut: (a, b) => [a[0] + ((b[0] - a[0]) * (maxY - a[1])) / (b[1] - a[1]), maxY] },
  ];
  return edges.reduce((current, { inside, cut }) => {
    const next: Ring = [];
    current.forEach((b, i) => {
      const a = current[(i + current.length - 1) % current.length];
      if (inside(b)) {
        if (!inside(a)) next.push(cut(a, b));
        next.push(b);
      } else if (inside(a)) next.push(cut(a, b));
    });
    return next;
  }, ring);
}

export function ordinanceAreasFor(data: ZoneData, plot: Vec2[], origin: { lon: number; lat: number }): OrdinanceAreaHit[] {
  const lons = plot.map((p) => p[0]);
  const lats = plot.map((p) => p[1]);
  const box: Region['bbox'] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  const local = toLocal(plot, origin);
  const xs = local.map((p) => p[0]);
  const ys = local.map((p) => p[1]);
  const localBox: [number, number, number, number] = [Math.min(...xs) - CROP_MARGIN_M, Math.min(...ys) - CROP_MARGIN_M, Math.max(...xs) + CROP_MARGIN_M, Math.max(...ys) + CROP_MARGIN_M];
  const plotArea: MultiPoly = [[local]];
  const merged = new Map<string, OrdinanceAreaHit>();
  for (const ordinance of data.ordinances) {
    if (!(ordinance.code in READINGS)) continue;
    const [minLon, minLat, maxLon, maxLat] = ordinance.bbox;
    if (minLon > box[2] || maxLon < box[0] || minLat > box[3] || maxLat < box[1]) continue;
    const cropped: MultiPoly = ordinance.polygons
      .map((polygon) => polygon.map((ring) => cropRingToBox(toLocal(ring, origin), localBox)))
      .filter((polygon) => polygon[0].length >= 3);
    const area = intersection(plotArea, cropped.map((polygon) => polygon.filter((ring) => ring.length >= 3)));
    if (multiPolyArea(area) <= 0) continue;
    const key = ordinance.code + '|' + ordinance.site;
    const existing = merged.get(key);
    merged.set(key, existing ? { ...existing, area: union(existing.area, area) } : { code: ordinance.code, site: ordinance.site, urls: ordinance.urls, area });
  }
  return [...merged.values()];
}

const WATER_WINDOW_PAD_M = 60;
const METRES_PER_DEG_LAT = 110574;

export function waterAreaNear(geometries: RawFeature['geometry'][], plot: Vec2[], origin: { lon: number; lat: number }): MultiPoly {
  const local = toLocal(plot, origin);
  const xs = local.map((p) => p[0]);
  const ys = local.map((p) => p[1]);
  const window: [number, number, number, number] = [Math.min(...xs) - WATER_WINDOW_PAD_M, Math.min(...ys) - WATER_WINDOW_PAD_M, Math.max(...xs) + WATER_WINDOW_PAD_M, Math.max(...ys) + WATER_WINDOW_PAD_M];
  const lons = plot.map((p) => p[0]);
  const lats = plot.map((p) => p[1]);
  const padDeg = WATER_WINDOW_PAD_M / METRES_PER_DEG_LAT;
  const pieces: MultiPoly[] = [];
  for (const geometry of geometries) {
    const [minLon, minLat, maxLon, maxLat] = toRegion(geometry).bbox;
    if (minLon > Math.max(...lons) + padDeg || maxLon < Math.min(...lons) - padDeg || minLat > Math.max(...lats) + padDeg || maxLat < Math.min(...lats) - padDeg) continue;
    const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as LonLatPolygon[];
    const cropped = polygons
      .map((polygon) => polygon.map((ring) => cropRingToBox(toLocal(ring, origin), window)).filter((ring) => ring.length >= 3))
      .filter((polygon) => polygon.length > 0);
    if (cropped.length) pieces.push(cropped);
  }
  return pieces.length ? union(pieces[0], ...pieces.slice(1)) : [];
}
