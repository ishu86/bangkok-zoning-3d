import { capsule, intersection, union, difference } from './geo';
import type { MultiPoly, Ring, Vec2 } from './types';
import { RIVER_BANDS } from './ordinance-readings';

const WINDOW_PAD_M = 50;
const MIN_SEGMENT_M = 0.5;

type Box = [number, number, number, number];

const boxOf = (ring: Ring): Box => {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

const gapBetween = (a: Box, b: Box) => Math.hypot(Math.max(a[0] - b[2], b[0] - a[2], 0), Math.max(a[1] - b[3], b[1] - a[3], 0));

const segmentBox = (a: Vec2, b: Vec2): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];

export function riverBandAreas(water: MultiPoly, plot: Ring): MultiPoly[] | null {
  const plotBox = boxOf(plot);
  const window: Ring = [
    [plotBox[0] - WINDOW_PAD_M, plotBox[1] - WINDOW_PAD_M],
    [plotBox[2] + WINDOW_PAD_M, plotBox[1] - WINDOW_PAD_M],
    [plotBox[2] + WINDOW_PAD_M, plotBox[3] + WINDOW_PAD_M],
    [plotBox[0] - WINDOW_PAD_M, plotBox[3] + WINDOW_PAD_M],
  ];
  const nearWater = intersection(water, [[window]]);
  if (nearWater.length === 0) return null;
  const segments: [Vec2, Vec2][] = [];
  for (const polygon of nearWater) {
    for (const ring of polygon) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= MIN_SEGMENT_M) segments.push([a, b]);
      });
    }
  }
  const within = (distanceM: number): MultiPoly => {
    const reach = segments.filter(([a, b]) => gapBetween(segmentBox(a, b), plotBox) <= distanceM);
    return union(nearWater, ...reach.map(([a, b]) => [[capsule(a, b, distanceM)]] as MultiPoly));
  };
  const reaches = RIVER_BANDS.map((band) => within(band.toM));
  const plotArea: MultiPoly = [[plot]];
  return RIVER_BANDS.map((_, i) => intersection(plotArea, i === 0 ? reaches[0] : difference(reaches[i], reaches[i - 1])));
}
