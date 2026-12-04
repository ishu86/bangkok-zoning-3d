import type * as maplibregl from 'maplibre-gl';
import { distToSegment, pointInRing, toLocal } from '../engine/geo';
import type { Ring, Vec2 } from '../engine/types';

const DRIVABLE_ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor'];
const METRES_PER_DEGREE = 111320;
const REFRESH_DEBOUNCE_MS = 400;
const CROSSING_SAMPLE_STEP_M = 1;
const CROSSING_MAX_SAMPLES = 600;
const CROSSING_MIN_DEPTH_M = 1;
const NAME_MATCH_MAX_M = 15;

export interface LocalRoadSegment {
  a: Vec2;
  b: Vec2;
  name: string | null;
}

interface LonLatSegment {
  a: Vec2;
  b: Vec2;
  name: string | null;
  box: [number, number, number, number];
}

export interface RoadIndex {
  near(plot: Vec2[], origin: { lon: number; lat: number }, padM: number): LocalRoadSegment[];
  nameAt(point: Vec2, origin: { lon: number; lat: number }, maxDistanceM?: number): string | null;
}

function toSegments(features: ReturnType<maplibregl.Map['querySourceFeatures']>): LonLatSegment[] {
  const segments: LonLatSegment[] = [];
  for (const { geometry, properties } of features) {
    const name = (properties?.['name:latin'] ?? properties?.name_en ?? properties?.name ?? null) as string | null;
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
    for (const line of lines) {
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i] as Vec2;
        const b = line[i + 1] as Vec2;
        segments.push({ a, b, name, box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] });
      }
    }
  }
  return segments;
}

export function createRoadIndex(map: maplibregl.Map, onChange: () => void): RoadIndex {
  let segments: LonLatSegment[] = [];
  let named: LonLatSegment[] = [];
  let loaded = false;
  let timer = 0;

  const refresh = () => {
    timer = 0;
    if (!map.getSource('openmaptiles')) return;
    const features = map.querySourceFeatures('openmaptiles', {
      sourceLayer: 'transportation',
      filter: ['in', ['get', 'class'], ['literal', DRIVABLE_ROAD_CLASSES]],
    });
    const previousCount = segments.length;
    const previousNamedCount = named.length;
    segments = toSegments(features);
    named = toSegments(map.querySourceFeatures('openmaptiles', { sourceLayer: 'transportation_name' })).filter((segment) => segment.name);
    const changed = loaded && (segments.length !== previousCount || named.length !== previousNamedCount);
    loaded = true;
    if (changed) onChange();
  };

  const refreshSoon = () => {
    if (!timer) timer = window.setTimeout(refresh, REFRESH_DEBOUNCE_MS);
  };
  map.on('idle', refreshSoon);
  map.on('moveend', refreshSoon);

  return {
    nameAt(point, origin, maxDistanceM = NAME_MATCH_MAX_M) {
      if (!loaded) refresh();
      let best: { name: string | null; distance: number } = { name: null, distance: maxDistanceM };
      for (const { a, b, name } of named) {
        const [localA, localB] = toLocal([a, b], origin);
        const distance = distToSegment(point, localA, localB);
        if (distance < best.distance) best = { name, distance };
      }
      return best.name;
    },
    near(plot, origin, padM) {
      if (!loaded) refresh();
      const padLat = padM / METRES_PER_DEGREE;
      const padLon = padLat / Math.cos((origin.lat * Math.PI) / 180);
      const minLon = Math.min(...plot.map((p) => p[0])) - padLon;
      const maxLon = Math.max(...plot.map((p) => p[0])) + padLon;
      const minLat = Math.min(...plot.map((p) => p[1])) - padLat;
      const maxLat = Math.max(...plot.map((p) => p[1])) + padLat;
      return segments
        .filter(({ box }) => box[0] <= maxLon && box[2] >= minLon && box[1] <= maxLat && box[3] >= minLat)
        .map(({ a, b, name }) => {
          const [localA, localB] = toLocal([a, b], origin);
          return { a: localA, b: localB, name };
        });
    },
  };
}

export function roadCrossingPlot(roads: LocalRoadSegment[], plot: Ring): { point: Vec2 } | null {
  const edges = plot.map((a, i) => [a, plot[(i + 1) % plot.length]] as [Vec2, Vec2]);
  for (const { a, b } of roads) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const samples = Math.min(CROSSING_MAX_SAMPLES, Math.max(1, Math.ceil(length / CROSSING_SAMPLE_STEP_M)));
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const point: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (!pointInRing(point, plot)) continue;
      if (edges.every(([c, d]) => distToSegment(point, c, d) >= CROSSING_MIN_DEPTH_M)) return { point };
    }
  }
  return null;
}
