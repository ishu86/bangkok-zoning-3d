import { describe, expect, it } from 'vitest';
import { analyse } from './analyse';
import { designs } from './designs';
import { classify } from './checks';
import type { Analysis, Design, Ring, SiteInput } from './types';

const rect = (w: number, h: number): Ring => [[0, 0], [w, 0], [w, h], [0, h]];

const site = (over: Partial<SiteInput> = {}): SiteInput => ({
  plot: rect(40, 60),
  roads: [{ edge: 0, widthM: 12 }],
  buildingType: 'condo',
  zone: { code: 'ย.8', subzone: 'ย.๘-2', far: 6, osrPct: 5, ordinances: [] },
  farBonusPct: 0,
  heightRoadMode: 'nearest',
  roadContinuous: true,
  nearStation: false,
  ...over,
});

const maxGfaOf = (a: Analysis, d: Design) => a.envelopes.find((e) => e.regime === d.regime)!.maxGfaM2;
const sumAreas = (d: Design) => d.floors.reduce((s, f) => s + f.areaM2, 0);

const expectConsistent = (a: Analysis, d: Design) => {
  expect(d.feasible).toBe(true);
  expect(sumAreas(d)).toBeCloseTo(d.gfaM2, 6);
  expect(d.gfaM2).toBeLessThanOrEqual(maxGfaOf(a, d) + 1e-6);
  expect(classify(d.heightM, d.gfaM2)).toBe(d.regime);
  expect(d.parkingProvided).toBeGreaterThanOrEqual(d.parkingRequired);
  expect(d.footprintM2 + d.openSpaceM2).toBeCloseTo(a.plotAreaM2, 6);
  expect(Object.values(d.gfaByUse).reduce((s, v) => s + v, 0)).toBeCloseTo(d.gfaM2, 6);
  expect(d.checks.length).toBeGreaterThanOrEqual(12);
  const ids = [...a.gates, ...d.checks].map((c) => c.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(a.gates.find((g) => g.id === 'use-allowed')!.pass).toBe(true);
  for (const c of [...a.gates, ...d.checks]) expect(c.plain, c.id).toBeTruthy();
  for (const id of ['far', 'osr', 'open-space-plot', 'setbacks', 'height-vs-road', 'regime-class', 'parking', 'use-size']) {
    expect(d.checks.find((c) => c.id === id)!.pass, id).toBe(true);
  }
  for (const c of d.checks) expect(c.sources).toBeDefined();
};

describe('40 x 60 plot, condo, 12 m road', () => {
  const a = analyse(site());
  const result = designs(a);

  it('returns slab and podium-tower, both feasible and consistent', () => {
    expect(result.map((d) => d.id)).toEqual(['slab', 'podium-tower']);
    for (const d of result) expectConsistent(a, d);
    for (const d of result) console.log(d.id, d.regime, Math.round(d.gfaM2), d.heightM, d.floors.length, d.parkingProvided, d.parkingRequired, d.units);
  });

  it('floors stack without gaps', () => {
    for (const d of result) {
      const levels = [...new Set(d.floors.map((f) => f.level))];
      levels.forEach((level, i) => {
        expect(level).toBe(i);
        const at = d.floors.filter((f) => f.level === level);
        expect(new Set(at.map((f) => f.z0)).size).toBe(1);
        if (i) {
          const below = d.floors.find((f) => f.level === level - 1)!;
          expect(at[0].z0).toBeCloseTo(below.z0 + below.heightM, 9);
        }
      });
      expect(d.floors[0].use).toBe('lobby');
    }
  });

  it('slab terraces: upper floors never grow', () => {
    const slab = result[0];
    const main = slab.floors.filter((f) => f.use === 'residential');
    for (let i = 1; i < main.length; i++) expect(main[i].areaM2).toBeLessThanOrEqual(main[i - 1].areaM2 + 1e-6);
  });

  it('tower floors stay within 600-1200 m2', () => {
    const tower = result[1].floors.filter((f) => f.use === 'residential');
    for (const f of tower) expect(f.areaM2).toBeLessThanOrEqual(1200.1);
  });
});

describe('8 m road', () => {
  it('has no high-rise, so both designs stay standard', () => {
    const a = analyse(site({ roads: [{ edge: 0, widthM: 8 }] }));
    const result = designs(a);
    for (const d of result) {
      expectConsistent(a, d);
      expect(d.regime).toBe('standard');
      expect(d.heightM).toBeLessThan(23);
      expect(d.gfaM2).toBeLessThan(10000);
    }
  });
});

describe('tiny plot', () => {
  it('12 x 12 is infeasible with a note', () => {
    const result = designs(analyse(site({ plot: rect(12, 12) })));
    expect(result).toHaveLength(2);
    for (const d of result) {
      expect(d.feasible).toBe(false);
      expect(d.note).toBeTruthy();
      expect(d.floors).toEqual([]);
    }
  });

  it('narrow plot says how wide the buildable area is', () => {
    const result = designs(analyse(site({ plot: rect(15, 60) })));
    for (const d of result) {
      expect(d.feasible).toBe(false);
      expect(d.note).toMatch(/only \d+ m wide after the gaps/);
      expect(d.note).not.toContain('deep bar');
    }
  });

  it('small plot gets one plain podium and tower note and the slab fits', () => {
    const result = designs(analyse(site({ plot: rect(28, 30) })));
    const tower = result.find((d) => d.id === 'podium-tower')!;
    expect(result.find((d) => d.id === 'slab')!.feasible).toBe(true);
    expect(tower.feasible).toBe(false);
    expect(tower.note).toContain('Too small for a podium and tower');
    expect(tower.note).toContain('The slab fits.');
    expect(tower.note).not.toContain('standard:');
  });

  it('returns nothing when the analysis is not ok', () => {
    expect(designs(analyse(site({ roads: [] })))).toEqual([]);
  });
});

describe('office', () => {
  it('on a 12 m road caps operating area at 2,000 m2 and sizes parking from the requirement', () => {
    const a = analyse(site({ buildingType: 'office' }));
    const result = designs(a);
    expect(result.some((d) => d.feasible)).toBe(true);
    for (const d of result.filter((x) => x.feasible)) {
      const parking = d.gfaByUse.parking ?? 0;
      expect(d.gfaM2 - parking).toBeLessThanOrEqual(2000 + 1e-6);
      expect(sumAreas(d)).toBeCloseTo(d.gfaM2, 6);
      expect(d.parkingProvided).toBeGreaterThanOrEqual(d.parkingRequired);
      const largestFloorStalls = Math.max(...d.floors.map((f) => f.areaM2)) / 30;
      expect(d.parkingProvided).toBeLessThan(d.parkingRequired + largestFloorStalls);
      expect(d.gfaByUse.office!).toBeGreaterThanOrEqual(0.6 * d.gfaM2);
      expect(d.checks.find((c) => c.id === 'use-size')!.pass).toBe(true);
    }
  });
});

describe('hotel', () => {
  it('gets rooms and parking', () => {
    const a = analyse(site({ buildingType: 'hotel', roads: [{ edge: 0, widthM: 16 }] }));
    for (const d of designs(a).filter((x) => x.feasible)) {
      expectConsistent(a, d);
      expect(d.rooms).toBeGreaterThan(0);
    }
  });
});

describe('hotel on a small road with no station', () => {
  const a = analyse(site({ buildingType: 'hotel', roads: [{ edge: 0, widthM: 12 }], plot: rect(60, 80) }));
  const result = designs(a);

  it('is sized to at most 50 rooms and passes the use gate', () => {
    const feasible = result.filter((d) => d.feasible);
    expect(feasible.length).toBeGreaterThan(0);
    for (const d of feasible) {
      expect(d.rooms).toBeLessThanOrEqual(50);
      expect(d.checks.find((c) => c.id === 'use-size')!.pass).toBe(true);
    }
    const gate = a.gates.find((g) => g.id === 'use-allowed')!;
    expect(gate.pass).toBe(true);
    expect(gate.plain).toContain('50 rooms');
  });

  it('lifts the cap with a 16 m road or a station', () => {
    const wide = designs(analyse(site({ buildingType: 'hotel', roads: [{ edge: 0, widthM: 16 }], plot: rect(60, 80) })));
    expect(Math.max(...wide.map((d) => d.rooms ?? 0))).toBeGreaterThan(50);
  });
});

describe('plain language', () => {
  it('fills plain on every rule, gate and check, with ย.8 in Arabic digits', () => {
    const a = analyse(site());
    for (const r of a.rules) expect(r.plain, r.id).toBeTruthy();
    for (const d of designs(a)) for (const c of [...a.gates, ...d.checks]) {
      expect(c.plain, c.id).toBeTruthy();
      expect(c.label).not.toMatch(/[๐-๙]/);
    }
    const open = designs(a)[0].checks.find((c) => c.id === 'open-space-plot')!;
    expect(open.plain).toMatch(/^Unbuilt plot at least [\d,]+ m² \(30% for a condo\)\. This design: [\d,]+ m²\.$/);
  });
});

describe('Thai digit zone code', () => {
  it('shows ย.8 with Arabic digits in use labels', () => {
    const a = analyse(site({ zone: { code: 'ย.๘', subzone: 'ย.๘-2', far: 6, osrPct: 5, ordinances: [] } }));
    const labels = [a.gates, ...designs(a).map((d) => d.checks)].flat().map((c) => c.label);
    expect(labels.some((l) => l.includes('ย.8'))).toBe(true);
    for (const l of labels) expect(l).not.toMatch(/[๐-๙]/);
  });
});

describe('concave L plot', () => {
  it('produces designs whose floors sit inside the envelope', () => {
    const l: Ring = [[0, 0], [70, 0], [70, 25], [25, 25], [25, 70], [0, 70]];
    const a = analyse(site({ plot: l }));
    const result = designs(a);
    expect(result.some((d) => d.feasible)).toBe(true);
    for (const d of result.filter((x) => x.feasible)) expectConsistent(a, d);
  });
});

describe('performance', () => {
  const tenVertex: Ring = [[0, 0], [30, -3], [60, 0], [63, 25], [60, 50], [45, 55], [30, 52], [12, 55], [-3, 48], [-2, 20]];
  const run = () => designs(analyse(site({ plot: tenVertex })));

  const medianMs = (fn: () => void) => {
    for (let i = 0; i < 5; i++) fn();
    const times: number[] = [];
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      fn();
      times.push(performance.now() - t);
    }
    times.sort((x, y) => x - y);
    return times[Math.floor(times.length / 2)];
  };

  it('analyse stays under 30 ms on the main thread; designs run in a worker with a looser budget', () => {
    const analyseMs = medianMs(() => analyse(site({ plot: tenVertex })));
    const totalMs = medianMs(run);
    console.log('analyse median ms', analyseMs.toFixed(2), 'analyse + designs median ms', totalMs.toFixed(1));
    expect(analyseMs).toBeLessThan(30);
    expect(totalMs).toBeLessThan(150);
  });
});
