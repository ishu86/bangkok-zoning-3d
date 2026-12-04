import { describe, expect, it } from 'vitest';
import type { Vec2 } from '../engine/types';
import { lookupZone, type ZoneData } from './zones';

const square = (x: number, y: number, size: number): Vec2[] => [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];

const region = (rings: Vec2[][]) => ({ polygons: [rings], bbox: [100, 13, 100.1, 13.1] as [number, number, number, number] });

const data: ZoneData = {
  patches: [{ ...region([square(100, 13, 0.1)]), zone: { code: 'ย.8', subzone: 'test', far: 6, osrPct: 5, ordinances: [] } }],
  ordinances: [
    { ...region([square(100.02, 13.02, 0.02), square(100.025, 13.025, 0.01)]), bbox: [100.02, 13.02, 100.04, 13.04], name: 'ring', code: '1.4', site: '', urls: [] },
  ],
};

describe('lookupZone', () => {
  it('treats a bow-tie plot as inside the patch instead of outside', () => {
    const bowTie: Vec2[] = [[100.05, 13.05], [100.0501, 13.0501], [100.0501, 13.05], [100.05, 13.0501]];
    expect(lookupZone(data, bowTie).kind).toBe('ok');
  });

  it('finds an ordinance crossed only by plot edges', () => {
    const crossing = square(100.019, 13.029, 0.003);
    const hit = lookupZone(data, crossing);
    expect(hit.kind === 'ok' && hit.ordinanceHits.map((h) => h.name)).toEqual(['ring']);
  });

  it('finds an ordinance fully enclosed by the plot', () => {
    const enclosing = square(100.015, 13.015, 0.03);
    const hit = lookupZone(data, enclosing);
    expect(hit.kind === 'ok' && hit.ordinanceHits).toHaveLength(1);
  });

  it('ignores a plot sitting inside the ordinance hole', () => {
    const inHole = square(100.027, 13.027, 0.003);
    const hit = lookupZone(data, inHole);
    expect(hit.kind === 'ok' && hit.ordinanceHits).toHaveLength(0);
  });

  it('ignores a plot away from every ordinance', () => {
    const far = square(100.07, 13.07, 0.003);
    const hit = lookupZone(data, far);
    expect(hit.kind === 'ok' && hit.ordinanceHits).toHaveLength(0);
  });
});
