import { readFileSync, writeFileSync } from 'node:fs';
import polygonClipping from 'polygon-clipping';

const MIN_OVERLAP_M2 = 5;
const DROPPED_CODES = new Set(['7.2', '3.1']);
const ORIGIN = { lon: 100.5, lat: 13.76 };
const KEPT_PROPERTIES = ['BD_CODE', 'BD_SITE', 'BD_SHORTNAME', 'BD_URL1', 'BD_URL2', 'BD_URL3', 'OBJECTID'];

const COORDINATE_DECIMALS = 7;
const roundCoordinates = (coordinates) => (typeof coordinates[0] === 'number' ? coordinates.map((v) => Number(v.toFixed(COORDINATE_DECIMALS))) : coordinates.map(roundCoordinates));

const y8 = JSON.parse(readFileSync('data/y8-zones-2556.geojson', 'utf8')).features;
const bma = JSON.parse(readFileSync('data/bma-building-restriction-zones.geojson', 'utf8')).features;

const scaleX = Math.cos((ORIGIN.lat * Math.PI) / 180) * 111320;
const scaleY = 110574;
const toMetres = ([lon, lat]) => [(lon - ORIGIN.lon) * scaleX, (lat - ORIGIN.lat) * scaleY];
const asMulti = (geometry) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
const inMetres = (multi) => multi.map((polygon) => polygon.map((ring) => ring.map(toMetres)));

const ringArea = (ring) => ring.reduce((sum, [x1, y1], i) => {
  const [x2, y2] = ring[(i + 1) % ring.length];
  return sum + (x1 * y2 - x2 * y1);
}, 0) / 2;
const multiArea = (multi) => multi.reduce((sum, [outer, ...holes]) => sum + Math.abs(ringArea(outer)) - holes.reduce((s, h) => s + Math.abs(ringArea(h)), 0), 0);

const y8Metres = polygonClipping.union(...y8.map((f) => inMetres(asMulti(f.geometry))));

const kept = [];
for (const feature of bma) {
  const code = feature.properties.BD_CODE;
  if (DROPPED_CODES.has(code)) continue;
  const overlap = multiArea(polygonClipping.intersection(inMetres(asMulti(feature.geometry)), y8Metres));
  if (overlap < MIN_OVERLAP_M2) continue;
  const properties = Object.fromEntries(KEPT_PROPERTIES.map((key) => [key, typeof feature.properties[key] === 'string' ? feature.properties[key].trim() : feature.properties[key]]));
  kept.push({ type: 'Feature', properties: { ...properties, overlapM2: Math.round(overlap) }, geometry: { type: feature.geometry.type, coordinates: roundCoordinates(feature.geometry.coordinates) } });
}

writeFileSync('public/data/y8-ordinances.geojson', JSON.stringify({ type: 'FeatureCollection', features: kept }));
console.log(kept.map((f) => [f.properties.BD_CODE, f.properties.BD_SITE, f.properties.OBJECTID, f.properties.overlapM2].join(' | ')).join('\n'));
