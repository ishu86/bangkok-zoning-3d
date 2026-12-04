import { describe, expect, it } from 'vitest';
import { capsule, distToSegment, ensureCCW, isSelfIntersecting, multiPolyArea, ringArea, toLocal, toLonLat } from './geo';
import type { Ring } from './types';

const square: Ring = [[0, 0], [10, 0], [10, 10], [0, 10]];

describe('geo', () => {
  it('round-trips lon/lat through local metres', () => {
    const origin = { lon: 100.5, lat: 13.75 };
    const lonlat: [number, number][] = [[100.5004, 13.7503], [100.501, 13.751]];
    const back = toLonLat(toLocal(lonlat, origin), origin);
    back.forEach(([lon, lat], i) => {
      expect(lon).toBeCloseTo(lonlat[i][0], 9);
      expect(lat).toBeCloseTo(lonlat[i][1], 9);
    });
    const [x, y] = toLocal([[100.501, 13.751]], origin)[0];
    expect(x).toBeCloseTo(0.001 * Math.cos((13.75 * Math.PI) / 180) * 111320, 6);
    expect(y).toBeCloseTo(0.001 * 110574, 6);
  });

  it('computes signed area and orientation', () => {
    expect(ringArea(square)).toBe(100);
    expect(ringArea([...square].reverse())).toBe(-100);
    expect(ringArea(ensureCCW([...square].reverse()))).toBe(100);
  });

  it('detects self-intersection', () => {
    expect(isSelfIntersecting(square)).toBe(false);
    expect(isSelfIntersecting([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(true);
  });

  it('measures distance to a segment', () => {
    expect(distToSegment([5, 3], [0, 0], [10, 0])).toBe(3);
    expect(distToSegment([13, 4], [0, 0], [10, 0])).toBe(5);
  });

  it('builds a CCW capsule with the expected area', () => {
    const ring = capsule([0, 0], [10, 0], 2);
    expect(ringArea(ring)).toBeGreaterThan(0);
    expect(ringArea(ring)).toBeCloseTo(40 + Math.PI * 4, 0);
  });

  it('subtracts holes in multiPolyArea', () => {
    expect(multiPolyArea([[square, [[2, 2], [2, 4], [4, 4], [4, 2]]]])).toBe(96);
  });
});
