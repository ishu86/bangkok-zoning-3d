import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import polygonClipping from 'polygon-clipping';
import { Protocol } from 'pmtiles';
import { capsule, ringArea, toLocal, toLonLat, union } from '../engine/geo';
import type { MultiPoly, Vec2 } from '../engine/types';
import { arabicDigits } from '../ui/format';
import { MAP_CENTRE } from './demo';
import { ordinancesTouching, shapesOf, type OrdinanceShape } from './ordinance-hits';
import { BASEMAP, ORDINANCE_COLOUR, PICK_EDGE_COLOUR, PICK_EDGE_HOVER_COLOUR, ROAD_EDGE_COLOUR, SIDE_EDGE_COLOUR, SUN } from './palette';
import { ThreeLayer } from './three-layer';
import { loadCollection, ORDINANCES_FILE, ZONES_FILE, type DataCollection } from './zones';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const OSM_ATTRIBUTION = '© OpenStreetMap contributors';
const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: OSM_ATTRIBUTION },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};
const STYLE_FETCH_ATTEMPTS = 2;
const BUILDING_LAYER_IDS = ['building', 'building-3d'];
const HIDE_MARGIN_M = 12;
const OVERTURE_DEFAULT_HEIGHT_M = 12;
const OVERTURE_URL = 'pmtiles://https://tiles.overturemaps.org/2026-11-18.0/buildings.pmtiles';
const OVERTURE_LAYER_ID = 'overture-3d';
const OVERTURE_METRES_PER_FLOOR = 3.2;
const OVERTURE_SOURCE_LAYER = 'building';
const GOOGLE_HEIGHT_STATE = 'googleHeight';
const GOOGLE_HEIGHT_ATTRIBUTION = 'Building heights: Google Open Buildings 2.5D Temporal (2023), CC BY 4.0; contains Copernicus Sentinel-2 data';
const OVERTURE_ATTRIBUTION = `© Overture Maps Foundation | ${GOOGLE_HEIGHT_ATTRIBUTION}`;
const OVERTURE_HEIGHT_EXPRESSION: maplibregl.ExpressionSpecification = [
  'coalesce',
  ['feature-state', GOOGLE_HEIGHT_STATE],
  ['case', ['has', 'height'], ['get', 'height'], ['has', 'num_floors'], ['*', ['get', 'num_floors'], OVERTURE_METRES_PER_FLOOR], OVERTURE_DEFAULT_HEIGHT_M],
];
const COLOUR_PAINT_PROPERTIES: Record<string, readonly string[]> = {
  background: ['background-color'],
  fill: ['fill-color'],
  line: ['line-color'],
  'fill-extrusion': ['fill-extrusion-color'],
  symbol: ['text-color', 'text-halo-color'],
};
const EMPTY_COLLECTION: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const ROAD_BAND_COLOUR = '#8e95a3';
const ROAD_BAND_EDGE_COLOUR = '#5d6475';
const ROAD_GLOW_COLOUR = '#f97316';
const PULSE_MS = 1500;
const PULSE_REPEATS = 2;
const PULSE_MIN_WIDTH = 8;
const PULSE_MAX_WIDTH = 36;
const EDGE_LAYER_IDS = ['road-edge-glow', 'road-edge-casing', 'road-edge', 'plot-edges-hover', 'road-edge-pulse'];
const EDGE_HOVER_CLASS = 'edge-hover';
const SHIFT_DRAG_DEGREES_PER_PIXEL = 0.4;
const PITCH_LIMIT_DEGREES = 80;
const IDLE_TIMEOUT_MS = 1500;

const whenIdle = () =>
  new Promise<void>((resolve) => {
    if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    else setTimeout(resolve, 0);
  });

const VEIL_COLOUR = '#3f4756';
const VEIL_OPACITY = 0.2;
const ZONE_FILL_COLOUR = '#a5692f';
const ZONE_FILL_OPACITY: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 0.42, 17, 0.16, 18.5, 0.05];
const ZONE_OUTLINE_COLOUR = '#6b3f17';
const ZONE_OUTLINE_WIDTH: maplibregl.ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 10, 1.5, 15, 2.5, 18, 3];
const ZONE_LABEL_COLOUR = '#5a3210';
const ZONE_LABEL_MIN_ZOOM = 11.5;
const WORLD_RING: [number, number][] = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];

const heightsUrl = `${import.meta.env.BASE_URL}data/y8-heights.json`;

export const ZONE_LAYER_IDS = ['y8-veil', 'y8-fill', 'y8-outline', 'y8-label'];
export const ORDINANCE_LAYER_IDS = ['ordinance-fill', 'ordinance-outline', 'ordinance-hit-fill', 'ordinance-hit-outline'];
const NO_ORDINANCE: maplibregl.FilterSpecification = ['==', ['get', 'index'], -1];
let ordinanceShapes: OrdinanceShape[] = [];
const UNMODELLED_ORDINANCE_CODE = '7.1';
let ordinanceHitKey = '';

const originalFilters = new Map<string, maplibregl.FilterSpecification | undefined>();
const overtureBaseFilter: maplibregl.FilterSpecification = ['!=', ['get', 'is_underground'], true];

interface HiddenArea {
  plot: Vec2[];
  geometry: GeoJSON.MultiPolygon;
}

let hiddenArea: HiddenArea | null = null;
let overtureReady = false;
let overtureFailed = false;
let appliedOvertureIds = '';
let googleHeights: Record<string, number> | null = null;
let googleKeyLength = 0;
let heightsRequested = false;
const heightsApplied = new Set<string>();

function applyGoogleHeights(map: maplibregl.Map, features = map.querySourceFeatures('overture', { sourceLayer: OVERTURE_SOURCE_LAYER })) {
  if (!googleHeights || overtureFailed) return;
  for (const feature of features) {
    const id = feature.properties.id;
    if (typeof id !== 'string' || heightsApplied.has(id)) continue;
    heightsApplied.add(id);
    const height = googleHeights[id.replaceAll('-', '').slice(0, googleKeyLength)];
    if (height === undefined) continue;
    map.setFeatureState({ source: 'overture', sourceLayer: OVERTURE_SOURCE_LAYER, id }, { [GOOGLE_HEIGHT_STATE]: height });
  }
}

async function loadGoogleHeights(map: maplibregl.Map) {
  heightsRequested = true;
  try {
    const response = await fetch(heightsUrl);
    if (!response.ok) return;
    googleHeights = (await response.json()) as Record<string, number>;
    googleKeyLength = Object.keys(googleHeights)[0]?.length ?? 0;
    applyGoogleHeights(map);
  } catch {}
}

function addOvertureBuildings(map: maplibregl.Map) {
  map.addSource('overture', { type: 'vector', url: OVERTURE_URL, promoteId: { [OVERTURE_SOURCE_LAYER]: 'id' }, attribution: OVERTURE_ATTRIBUTION });
  map.addLayer(
    {
      id: OVERTURE_LAYER_ID,
      type: 'fill-extrusion',
      source: 'overture',
      'source-layer': OVERTURE_SOURCE_LAYER,
      minzoom: 13,
      filter: overtureBaseFilter,
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], OVERTURE_HEIGHT_EXPRESSION, 0, BASEMAP.neighbourLow, 60, BASEMAP.neighbourHigh],
        'fill-extrusion-opacity': BASEMAP.neighbourOpacity,
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-base': ['case', ['has', 'min_height'], ['get', 'min_height'], 0],
        'fill-extrusion-height': OVERTURE_HEIGHT_EXPRESSION,
      },
    },
    'plot-edges-casing',
  );
  map.on('error', (event) => {
    if ((event as { sourceId?: string }).sourceId !== 'overture' || overtureFailed) return;
    overtureFailed = true;
    overtureReady = false;
    for (const id of BUILDING_LAYER_IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible');
    if (map.getLayer(OVERTURE_LAYER_ID)) map.removeLayer(OVERTURE_LAYER_ID);
  });
  map.on('idle', () => {
    if (overtureFailed) return;
    const features = map.querySourceFeatures('overture', { sourceLayer: OVERTURE_SOURCE_LAYER });
    if (!overtureReady && features.length > 0) {
      overtureReady = true;
      for (const id of BUILDING_LAYER_IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    }
    if (overtureReady) applyOvertureHiding(map, features);
    if (overtureReady && !heightsRequested) void loadGoogleHeights(map);
    applyGoogleHeights(map, features);
  });
}

const bboxOf = (points: [number, number][]): [number, number, number, number] => {
  const lons = points.map((point) => point[0]);
  const lats = points.map((point) => point[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
};

const boxesOverlap = (a: [number, number, number, number], b: [number, number, number, number]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function applyOvertureHiding(map: maplibregl.Map, features = map.querySourceFeatures('overture', { sourceLayer: OVERTURE_SOURCE_LAYER })) {
  const ids = new Set<string>();
  if (hiddenArea) {
    const plotPolygon = [[...hiddenArea.plot, hiddenArea.plot[0]]];
    const plotBox = bboxOf(hiddenArea.plot as [number, number][]);
    for (const feature of features) {
      const geometry = feature.geometry;
      if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') continue;
      const polygons = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as [number, number][][][];
      if (!boxesOverlap(bboxOf(polygons.flatMap((polygon) => polygon[0] ?? [])), plotBox)) continue;
      const overlaps = polygonClipping.intersection(plotPolygon as [number, number][][], polygons).length > 0;
      if (overlaps && feature.properties.id) ids.add(String(feature.properties.id));
    }
  }
  const key = [...ids].sort().join(',');
  if (key === appliedOvertureIds) return;
  appliedOvertureIds = key;
  const hidden: maplibregl.FilterSpecification = ['!', ['in', ['get', 'id'], ['literal', [...ids]]]];
  map.setFilter(OVERTURE_LAYER_ID, ['all', overtureBaseFilter, hidden] as maplibregl.FilterSpecification);
}

const colourContext = document.createElement('canvas').getContext('2d')!;

function muted(colour: string): string {
  colourContext.fillStyle = '#000000';
  colourContext.fillStyle = colour;
  const parsed = colourContext.fillStyle;
  const channels = parsed.startsWith('#')
    ? [1, 3, 5].map((i) => parseInt(parsed.slice(i, i + 2), 16)).concat(1)
    : (parsed.match(/[\d.]+/g) ?? []).map(Number);
  const [r, g, b] = channels.map((v, i) => (i < 3 ? v / 255 : v));
  const alpha = channels[3] ?? 1;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  const lifted = lightness + (1 - lightness) * BASEMAP.lightnessLift;
  return `hsla(${Math.round(hue * 60 + 360) % 360}, ${(saturation * BASEMAP.saturation * 100).toFixed(1)}%, ${(lifted * 100).toFixed(1)}%, ${alpha})`;
}

function mutedExpression(value: unknown): unknown {
  if (typeof value === 'string') return /^(#|rgb|hsl)/.test(value) ? muted(value) : value;
  if (Array.isArray(value)) return value.map(mutedExpression);
  return value;
}

function calmBasemap(map: maplibregl.Map) {
  for (const layer of map.getStyle().layers) {
    const { id, type } = layer;
    if (type === 'raster') {
      map.setPaintProperty(id, 'raster-saturation', -0.8);
      continue;
    }
    if (BASEMAP.hiddenLayerPattern.test(id)) {
      map.setLayoutProperty(id, 'visibility', 'none');
      continue;
    }
    for (const property of COLOUR_PAINT_PROPERTIES[type] ?? []) {
      const value = map.getPaintProperty(id, property as 'fill-color');
      if (value !== undefined) map.setPaintProperty(id, property as 'fill-color', mutedExpression(value) as never);
    }
    if (type === 'symbol') map.setPaintProperty(id, 'text-opacity', BASEMAP.labelOpacity);
    if (type === 'background') map.setPaintProperty(id, 'background-color', BASEMAP.background);
  }
  map.setLight({ anchor: 'map', color: SUN.colour, intensity: 0.3, position: [1.6, SUN.azimuthDeg, SUN.polarDeg] });
}

function addDataLayers(map: maplibregl.Map) {
  map.addSource('y8', { type: 'geojson', data: EMPTY_COLLECTION });
  map.addSource('y8-veil', { type: 'geojson', data: EMPTY_COLLECTION });
  map.addSource('ordinances', { type: 'geojson', data: EMPTY_COLLECTION });
  loadZones(map);
  loadOrdinances(map);
  map.addLayer({ id: 'y8-veil', type: 'fill', source: 'y8-veil', paint: { 'fill-color': VEIL_COLOUR, 'fill-opacity': VEIL_OPACITY } });
  map.addLayer({ id: 'y8-fill', type: 'fill', source: 'y8', paint: { 'fill-color': ZONE_FILL_COLOUR, 'fill-opacity': ZONE_FILL_OPACITY } });
  map.addLayer({
    id: 'y8-outline',
    type: 'line',
    source: 'y8',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ZONE_OUTLINE_COLOUR, 'line-width': ZONE_OUTLINE_WIDTH, 'line-opacity': 0.95 },
  });
  map.addLayer({ id: 'ordinance-fill', type: 'fill', source: 'ordinances', paint: { 'fill-color': ORDINANCE_COLOUR, 'fill-opacity': 0.18 } });
  map.addLayer({ id: 'ordinance-outline', type: 'line', source: 'ordinances', paint: { 'line-color': ORDINANCE_COLOUR, 'line-width': 2, 'line-opacity': 0.95, 'line-dasharray': [3, 2] } });
  map.addLayer({ id: 'ordinance-hit-fill', type: 'fill', source: 'ordinances', filter: NO_ORDINANCE, paint: { 'fill-color': ORDINANCE_COLOUR, 'fill-opacity': 0.14 } });
  map.addLayer({ id: 'ordinance-hit-outline', type: 'line', source: 'ordinances', filter: NO_ORDINANCE, paint: { 'line-color': ORDINANCE_COLOUR, 'line-width': 3, 'line-opacity': 1 } });
  if (map.getStyle().glyphs) {
    map.addLayer({
      id: 'y8-label',
      type: 'symbol',
      source: 'y8',
      minzoom: ZONE_LABEL_MIN_ZOOM,
      layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 16, 14], 'text-max-width': 8 },
      paint: {
        'text-color': ZONE_LABEL_COLOUR,
        'text-halo-color': 'rgba(255, 255, 255, 0.9)',
        'text-halo-width': 1.6,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 16.5, 1, 18, 0],
      },
    });
  }
  map.addSource('plot-edges', { type: 'geojson', data: EMPTY_COLLECTION });
  map.addSource('road-bands', { type: 'geojson', data: EMPTY_COLLECTION });
  map.addLayer({
    id: 'road-band',
    type: 'fill',
    source: 'road-bands',
    paint: { 'fill-color': ROAD_BAND_COLOUR, 'fill-opacity': 0.55 },
  });
  map.addLayer({
    id: 'road-band-edge',
    type: 'line',
    source: 'road-bands',
    paint: { 'line-color': ROAD_BAND_EDGE_COLOUR, 'line-width': 1, 'line-opacity': 0.6 },
  });
  map.addLayer({
    id: 'plot-edges-casing',
    type: 'line',
    source: 'plot-edges',
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#ffffff', 'line-opacity': 0.9, 'line-width': ['case', ['==', ['get', 'road'], 1], 6, 7] },
  });
  map.addLayer({
    id: 'plot-edges',
    type: 'line',
    source: 'plot-edges',
    layout: { 'line-cap': 'round' },
    paint: {
      'line-color': ['case', ['==', ['get', 'road'], 1], ROAD_EDGE_COLOUR, SIDE_EDGE_COLOUR],
      'line-width': ['case', ['==', ['get', 'road'], 1], 3.5, 2],
    },
  });
  map.addLayer({
    id: 'plot-edges-pick',
    type: 'line',
    source: 'plot-edges',
    filter: ['==', ['get', 'pick'], 1],
    paint: { 'line-color': PICK_EDGE_COLOUR, 'line-width': 5, 'line-dasharray': [2, 1.5] },
  });
}

function addTopLayers(map: maplibregl.Map) {
  const roadOnly: maplibregl.FilterSpecification = ['==', ['get', 'road'], 1];
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  map.addLayer({
    id: 'road-edge-glow',
    type: 'line',
    source: 'plot-edges',
    filter: roadOnly,
    layout: round,
    paint: { 'line-color': ROAD_GLOW_COLOUR, 'line-width': 26, 'line-blur': 10, 'line-opacity': 0.5 },
  });
  map.addLayer({
    id: 'road-edge-casing',
    type: 'line',
    source: 'plot-edges',
    filter: roadOnly,
    layout: round,
    paint: { 'line-color': '#ffffff', 'line-width': 14, 'line-opacity': 0.95 },
  });
  map.addLayer({
    id: 'road-edge',
    type: 'line',
    source: 'plot-edges',
    filter: roadOnly,
    layout: round,
    paint: { 'line-color': ROAD_EDGE_COLOUR, 'line-width': 8 },
  });
  map.addLayer({
    id: 'plot-edges-hover',
    type: 'line',
    source: 'plot-edges',
    filter: HOVER_NONE,
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: { 'line-color': PICK_EDGE_HOVER_COLOUR, 'line-width': 6, 'line-opacity': 0.8, 'line-dasharray': [1.2, 1] },
  });
  map.addLayer({
    id: 'road-edge-pulse',
    type: 'line',
    source: 'plot-edges',
    filter: HOVER_NONE,
    layout: round,
    paint: { 'line-color': ROAD_GLOW_COLOUR, 'line-width': PULSE_MIN_WIDTH, 'line-opacity': 0 },
  });
}

export function raiseEdgeLayers(map: maplibregl.Map) {
  for (const id of EDGE_LAYER_IDS) map.moveLayer(id, 'td-point');
}

export function setHoverEdge(map: maplibregl.Map, edge: number | null) {
  map.setFilter('plot-edges-hover', edge === null ? HOVER_NONE : ['==', ['get', 'edge'], edge]);
  map.getContainer().classList.toggle(EDGE_HOVER_CLASS, edge !== null);
}

let pulseFrame = 0;

export function pulseEdge(map: maplibregl.Map, edge: number) {
  cancelAnimationFrame(pulseFrame);
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  map.setFilter('road-edge-pulse', ['==', ['get', 'edge'], edge]);
  const startedAt = performance.now();
  const step = (now: number) => {
    const elapsed = (now - startedAt) / PULSE_MS;
    if (elapsed >= PULSE_REPEATS) {
      map.setFilter('road-edge-pulse', HOVER_NONE);
      map.setPaintProperty('road-edge-pulse', 'line-opacity', 0);
      return;
    }
    const phase = elapsed % 1;
    map.setPaintProperty('road-edge-pulse', 'line-width', PULSE_MIN_WIDTH + (PULSE_MAX_WIDTH - PULSE_MIN_WIDTH) * phase);
    map.setPaintProperty('road-edge-pulse', 'line-opacity', 0.8 * (1 - phase));
    pulseFrame = requestAnimationFrame(step);
  };
  pulseFrame = requestAnimationFrame(step);
}

let roadBandsKey = '';

export function setRoadBands(map: maplibregl.Map, plot: Vec2[] | null, roadWidths: Record<number, number>) {
  const features = plot
    ? Object.entries(roadWidths)
        .filter(([edge]) => Number(edge) < plot.length)
        .map(([edge, widthM]) => roadBandFeature(plot, Number(edge), widthM))
    : [];
  const key = JSON.stringify(features);
  if (key === roadBandsKey) return;
  roadBandsKey = key;
  (map.getSource('road-bands') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features });
}

function roadBandFeature(plot: Vec2[], edge: number, widthM: number): GeoJSON.Feature {
  const origin = { lon: plot[0][0], lat: plot[0][1] };
  const local = toLocal(plot, origin);
  const a = local[edge];
  const b = local[(edge + 1) % local.length];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const outward = ringArea(local) >= 0 ? -1 : 1;
  const nx = (-(b[1] - a[1]) / length) * widthM * outward;
  const ny = ((b[0] - a[0]) / length) * widthM * outward;
  const corners: Vec2[] = [a, b, [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]];
  return {
    type: 'Feature',
    properties: { edge, widthM },
    geometry: { type: 'Polygon', coordinates: [closed(toLonLat(corners, origin))] },
  };
}

function enableShiftDragRotate(map: maplibregl.Map) {
  const container = map.getCanvasContainer();
  let last: { x: number; y: number } | null = null;
  const stop = () => {
    last = null;
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', stop);
  };
  const move = (event: MouseEvent) => {
    if (!last) return;
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    last = { x: event.clientX, y: event.clientY };
    map.jumpTo({
      bearing: map.getBearing() - dx * SHIFT_DRAG_DEGREES_PER_PIXEL,
      pitch: Math.max(0, Math.min(PITCH_LIMIT_DEGREES, map.getPitch() - dy * SHIFT_DRAG_DEGREES_PER_PIXEL)),
    });
  };
  let swallowNextClick = false;
  let shiftDragging = false;
  container.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.shiftKey || event.button !== 0) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      swallowNextClick = true;
      shiftDragging = true;
    },
    { capture: true },
  );
  container.addEventListener(
    'pointermove',
    (event) => {
      if (shiftDragging) event.stopImmediatePropagation();
    },
    { capture: true },
  );
  container.addEventListener(
    'pointerup',
    (event) => {
      if (!shiftDragging) return;
      shiftDragging = false;
      event.stopImmediatePropagation();
    },
    { capture: true },
  );
  window.addEventListener('pointerup', () => {
    shiftDragging = false;
  });
  container.addEventListener(
    'click',
    (event) => {
      if (!swallowNextClick) return;
      swallowNextClick = false;
      event.stopImmediatePropagation();
    },
    { capture: true },
  );
  container.addEventListener(
    'mousedown',
    (event) => {
      if (!event.shiftKey || event.button !== 0) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      last = { x: event.clientX, y: event.clientY };
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', stop);
    },
    { capture: true },
  );
}

async function resolveStyle(): Promise<maplibregl.StyleSpecification> {
  for (let attempt = 0; attempt < STYLE_FETCH_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(STYLE_URL);
      if (response.ok) return (await response.json()) as maplibregl.StyleSpecification;
    } catch {}
  }
  return FALLBACK_STYLE;
}

export async function createMap(container: HTMLElement): Promise<{ map: maplibregl.Map; threeLayer: ThreeLayer }> {
  maplibregl.addProtocol('pmtiles', new Protocol().tile);
  const style = await resolveStyle();
  const map = new maplibregl.Map({
    container,
    style,
    center: MAP_CENTRE,
    zoom: 16,
    pitch: 55,
    bearing: -15,
    maxPitch: PITCH_LIMIT_DEGREES,
    boxZoom: false,
    attributionControl: { compact: true },
    canvasContextAttributes: { antialias: true },
  });
  return new Promise((resolve) => {
    map.once('style.load', () => {
      for (const id of BUILDING_LAYER_IDS) {
        if (!map.getLayer(id)) continue;
        originalFilters.set(id, map.getFilter(id) as maplibregl.FilterSpecification | undefined);
      }
      calmBasemap(map);
      addDataLayers(map);
      addOvertureBuildings(map);
      const threeLayer = new ThreeLayer();
      map.addLayer(threeLayer);
      addTopLayers(map);
      enableShiftDragRotate(map);
      collapseAttribution(map);
      resolve({ map, threeLayer });
    });
  });
}

function collapseAttribution(map: maplibregl.Map) {
  const collapse = () => map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  collapse();
  map.once('idle', collapse);
}

export function setLayersVisible(map: maplibregl.Map, ids: string[], visible: boolean) {
  for (const id of ids.filter((layerId) => map.getLayer(layerId))) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
}

const polygonsOf = (geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon) => geometry.coordinates as [number, number][][];

function clipToZones(collection: GeoJSON.FeatureCollection, zones: DataCollection): GeoJSON.FeatureCollection {
  const [first, ...rest] = zones.features.map((feature) => polygonsOf(feature.geometry));
  const zoneArea = polygonClipping.union(first, ...rest);
  const features = collection.features.flatMap((feature) => {
    const clipped = polygonClipping.intersection(polygonsOf(feature.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon), zoneArea);
    return clipped.length ? [{ ...feature, geometry: { type: 'MultiPolygon' as const, coordinates: clipped } }] : [];
  });
  return { ...collection, features };
}

async function loadZones(map: maplibregl.Map) {
  const collection = await loadCollection(ZONES_FILE);
  for (const feature of collection.features) {
    feature.properties = { ...feature.properties, label: arabicDigits(String(feature.properties?.LUP_SUBZON)).replace('ย.๘', 'ย.8') };
  }
  (map.getSource('y8') as maplibregl.GeoJSONSource).setData(collection);
  await whenIdle();
  const outside = polygonClipping.difference([WORLD_RING], ...collection.features.map((feature) => feature.geometry.coordinates as [number, number][][]));
  (map.getSource('y8-veil') as maplibregl.GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: outside } });
}

async function loadOrdinances(map: maplibregl.Map) {
  const [ordinances, zones] = await Promise.all([loadCollection(ORDINANCES_FILE), loadCollection(ZONES_FILE)]);
  await whenIdle();
  const collection = clipToZones(ordinances, zones);
  collection.features = collection.features.filter((feature) => feature.properties?.BD_CODE !== UNMODELLED_ORDINANCE_CODE);
  collection.features.forEach((feature, index) => (feature.properties = { ...feature.properties, index }));
  (map.getSource('ordinances') as maplibregl.GeoJSONSource).setData(collection);
  ordinanceShapes = shapesOf(collection);
  ordinanceHitKey = '';
  markOrdinancesAtPlot(map, lastPlot);
}

let lastPlot: Vec2[] | null = null;

function markOrdinancesAtPlot(map: maplibregl.Map, plot: Vec2[] | null) {
  lastPlot = plot;
  const hits = ordinancesTouching(ordinanceShapes, plot);
  const key = hits.join(',');
  if (key === ordinanceHitKey) return;
  ordinanceHitKey = key;
  const filter: maplibregl.FilterSpecification = hits.length ? ['in', ['get', 'index'], ['literal', hits]] : NO_ORDINANCE;
  for (const id of ['ordinance-hit-fill', 'ordinance-hit-outline']) map.setFilter(id, filter);
}

export function setPlotEdges(map: maplibregl.Map, plot: Vec2[] | null, roadEdges: Set<number>) {
  markOrdinancesAtPlot(map, plot);
  const source = map.getSource('plot-edges') as maplibregl.GeoJSONSource;
  const features = (plot ?? []).map((start, i) => ({
    type: 'Feature' as const,
    properties: { edge: i, road: roadEdges.has(i) ? 1 : 0, pick: roadEdges.size === 0 ? 1 : 0 },
    geometry: { type: 'LineString' as const, coordinates: [start, plot![(i + 1) % plot!.length]] },
  }));
  source.setData({ type: 'FeatureCollection', features });
}

const HOVER_NONE: maplibregl.FilterSpecification = ['==', ['get', 'edge'], -1];

function closed(ring: Vec2[]): Vec2[] {
  return ring.length > 0 ? [...ring, ring[0]] : ring;
}

export function hideBuildingsNear(
  map: maplibregl.Map,
  region: { local: Vec2[]; toLonLat: (ring: Vec2[]) => Vec2[] } | null,
) {
  let hideGeometry: GeoJSON.MultiPolygon | null = null;
  hiddenArea = null;
  if (region) {
    const { local } = region;
    const plot: MultiPoly = [[local]];
    const margins = local.map((a, i) => [[capsule(a, local[(i + 1) % local.length], HIDE_MARGIN_M)]] as MultiPoly);
    const merged = union(plot, ...margins);
    hideGeometry = {
      type: 'MultiPolygon',
      coordinates: merged.map((polygon) => polygon.map((ring) => closed(region.toLonLat(ring)))),
    };
    hiddenArea = { plot: region.toLonLat(local), geometry: hideGeometry };
  }
  for (const id of BUILDING_LAYER_IDS) {
    if (!map.getLayer(id)) continue;
    const original = originalFilters.get(id);
    const hidden = hideGeometry ? ['!', ['within', hideGeometry]] : null;
    const filter = hidden ? (original ? ['all', original, hidden] : hidden) : original;
    map.setFilter(id, (filter ?? null) as maplibregl.FilterSpecification | null);
  }
  if (overtureReady) applyOvertureHiding(map);
}
