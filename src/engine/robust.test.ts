import { describe, expect, it } from 'vitest';
import { analyse } from './analyse';
import { designs } from './designs';
import { toLocal } from './geo';
import { DEMO_PLOT_LONLAT, DEMO_ROAD_EDGE } from '../map/demo';
import type { BuildingType, Ring, SiteInput } from './types';

const FUZZ_TIMEOUT_MS = 120000;

const zone = { code: 'ย.8', subzone: 'ย.๘-2', far: 6, osrPct: 5, ordinances: [] };

const siteOf = (plot: Ring, edge: number, widthM: number, buildingType: BuildingType, roadContinuous = true): SiteInput => ({
  plot,
  roads: [{ edge, widthM }],
  buildingType,
  zone,
  farBonusPct: 0,
  heightRoadMode: 'nearest',
  roadContinuous,
  nearStation: false,
});

const demoPlot = (): Ring => {
  const [lon, lat] = DEMO_PLOT_LONLAT[0];
  return toLocal(DEMO_PLOT_LONLAT, { lon, lat });
};

describe('demo plot', () => {
  it.each([
    [12, 'condo', true],
    [8, 'condo', true],
    [8, 'condo', false],
    [12, 'hotel', true],
    [8, 'office', true],
    [8, 'hotel', true],
  ] as const)('road %s m, %s, continuous %s does not throw', (width, type, continuous) => {
    expect(() => designs(analyse(siteOf(demoPlot(), DEMO_ROAD_EDGE, width, type, continuous)))).not.toThrow();
  });
});

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

function randomPlot(rand: () => number): Ring {
  const n = 4 + Math.floor(rand() * 7);
  const centre = 20 + rand() * 30;
  const angles = Array.from({ length: n }, () => rand() * Math.PI * 2).sort((x, y) => x - y);
  return angles.map((t) => {
    const radius = centre * (0.5 + rand() * 0.5);
    return [Math.cos(t) * radius * (1 + rand() * 0.5), Math.sin(t) * radius] as [number, number];
  });
}

describe('fuzz', () => {
  it('never throws on 200 random plots', () => {
    const rand = seeded(42);
    const types: BuildingType[] = ['condo', 'office', 'hotel'];
    for (let i = 0; i < 200; i++) {
      const plot = randomPlot(rand);
      const edge = Math.floor(rand() * plot.length);
      for (const width of [6, 8, 12, 25]) {
        for (const type of types) {
          expect(() => designs(analyse(siteOf(plot, edge, width, type))), `plot ${i} width ${width} ${type}`).not.toThrow();
        }
      }
    }
  }, FUZZ_TIMEOUT_MS);
});
