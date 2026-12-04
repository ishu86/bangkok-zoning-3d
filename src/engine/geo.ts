import polygonClipping from 'polygon-clipping';
import type { MultiPoly, Ring, Vec2 } from './types';

const METRES_PER_DEG_LAT = 110574;
const METRES_PER_DEG_LON_AT_EQUATOR = 111320;
const CAPSULE_SEGMENTS_PER_HALF_CIRCLE = 16;
const COORDINATE_SNAP = 1e6;

const snap = (v: number) => Math.round(v * COORDINATE_SNAP) / COORDINATE_SNAP;

interface Origin {
  lon: number;
  lat: number;
}

const lonScale = (origin: Origin) => Math.cos((origin.lat * Math.PI) / 180) * METRES_PER_DEG_LON_AT_EQUATOR;

export function toLocal(lonlat: Vec2[], origin: Origin): Vec2[] {
  const scale = lonScale(origin);
  return lonlat.map(([lon, lat]) => [(lon - origin.lon) * scale, (lat - origin.lat) * METRES_PER_DEG_LAT]);
}

export function toLonLat(local: Vec2[], origin: Origin): Vec2[] {
  const scale = lonScale(origin);
  return local.map(([x, y]) => [origin.lon + x / scale, origin.lat + y / METRES_PER_DEG_LAT]);
}

export function ringArea(ring: Ring): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    twice += x1 * y2 - x2 * y1;
  }
  return twice / 2;
}

export function ensureCCW(ring: Ring): Ring {
  return ringArea(ring) < 0 ? [...ring].reverse() : ring;
}

export function multiPolyArea(multi: MultiPoly): number {
  let total = 0;
  for (const [outer, ...holes] of multi) {
    total += Math.abs(ringArea(outer));
    for (const hole of holes) total -= Math.abs(ringArea(hole));
  }
  return total;
}

const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

const onSegment = (a: Vec2, b: Vec2, p: Vec2) =>
  Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);

export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return (
    (d1 === 0 && onSegment(a, b, c)) ||
    (d2 === 0 && onSegment(a, b, d)) ||
    (d3 === 0 && onSegment(c, d, a)) ||
    (d4 === 0 && onSegment(c, d, b))
  );
}

export function isSelfIntersecting(ring: Ring): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      if (adjacent) continue;
      if (segmentsIntersect(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return true;
    }
  }
  return false;
}

export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function capsule(a: Vec2, b: Vec2, r: number): Ring {
  const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const ring: Ring = [];
  const circumradius = r / Math.cos(Math.PI / (2 * CAPSULE_SEGMENTS_PER_HALF_CIRCLE));
  const cap = (centre: Vec2, startAngle: number) => {
    for (let k = 0; k < CAPSULE_SEGMENTS_PER_HALF_CIRCLE; k++) {
      const angle = startAngle + (Math.PI * (k + 0.5)) / CAPSULE_SEGMENTS_PER_HALF_CIRCLE;
      ring.push([snap(centre[0] + circumradius * Math.cos(angle)), snap(centre[1] + circumradius * Math.sin(angle))]);
    }
  };
  cap(b, heading - Math.PI / 2);
  cap(a, heading + Math.PI / 2);
  return ring;
}

export function pointInRing(p: Vec2, ring: Ring): boolean {
  let inside = false;
  const [px, py] = p;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

export function pointInMultiPoly(p: Vec2, multi: MultiPoly): boolean {
  return multi.some(([outer, ...holes]) => pointInRing(p, outer) && !holes.some((hole) => pointInRing(p, hole)));
}

const CLIP_SNAP = 1e3;
const MIN_RING_AREA_M2 = 1e-4;
const RETRY_PERTURBATION_M = 2e-3;

const snapClip = (v: number) => Math.round(v * CLIP_SNAP) / CLIP_SNAP;

function cleanRing(ring: Ring): Ring | null {
  const out: Ring = [];
  for (const [x, y] of ring) {
    const p: Vec2 = [snapClip(x), snapClip(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  while (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out.length >= 3 && Math.abs(ringArea(out)) >= MIN_RING_AREA_M2 ? out : null;
}

function cleanMulti(multi: MultiPoly): MultiPoly {
  const result: MultiPoly = [];
  for (const [outer, ...holes] of multi) {
    const cleanOuter = cleanRing(outer);
    if (!cleanOuter) continue;
    result.push([cleanOuter, ...holes.map(cleanRing).filter((h): h is Ring => h !== null)]);
  }
  return result;
}

export const shifted = (multi: MultiPoly, dx: number, dy: number): MultiPoly =>
  multi.map((polygon) => polygon.map((ring) => ring.map(([x, y]) => [x + dx, y + dy] as Vec2)));

type ClipOp = (first: MultiPoly, ...rest: MultiPoly[]) => MultiPoly;

function clipSafely(op: ClipOp, first: MultiPoly, rest: MultiPoly[]): MultiPoly {
  const subject = cleanMulti(first);
  const clips = rest.map(cleanMulti);
  try {
    return cleanMulti(withoutClosingVertex(op(subject, ...clips)));
  } catch {
    const retryClips = clips.map((c, k) => shifted(c, RETRY_PERTURBATION_M * (k + 1), -RETRY_PERTURBATION_M * (k + 1) * 0.5));
    return cleanMulti(withoutClosingVertex(op(subject, ...retryClips)));
  }
}

const withoutClosingVertex = (multi: MultiPoly): MultiPoly =>
  multi.map((polygon) => polygon.map((ring) => ring.slice(0, -1) as Ring));

export function union(first: MultiPoly, ...rest: MultiPoly[]): MultiPoly {
  return clipSafely(polygonClipping.union as ClipOp, first, rest);
}

export function intersection(first: MultiPoly, ...rest: MultiPoly[]): MultiPoly {
  if (first.length === 0) return [];
  return clipSafely(polygonClipping.intersection as ClipOp, first, rest);
}

export function difference(subject: MultiPoly, ...clips: MultiPoly[]): MultiPoly {
  if (subject.length === 0) return [];
  return clipSafely(polygonClipping.difference as ClipOp, subject, clips);
}
