import { describe, expect, it } from 'vitest';
import { analyse } from './analyse';
import { multiPolyArea } from './geo';
import { hotelParkingCars, maxGfaForUse, useGate } from './rules';
import type { Analysis, RegimeEnvelope, Ring, SiteInput } from './types';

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

const envelope = (a: Analysis, regime: 'standard' | 'highrise'): RegimeEnvelope => a.envelopes.find((e) => e.regime === regime)!;
const setbackOf = (e: RegimeEnvelope, edge: number) => e.setbacks.find((s) => s.edge === edge)!.distanceM;

describe('rectangle with a 12 m road', () => {
  const a = analyse(site());
  const standard = envelope(a, 'standard');
  const highrise = envelope(a, 'highrise');

  it('is valid and has the right limits', () => {
    expect(a.ok).toBe(true);
    expect(a.plotAreaM2).toBe(2400);
    expect(a.farLimit).toBe(6);
    expect(a.maxGfaM2).toBe(14400);
    expect(standard.maxGfaM2).toBe(9999);
    expect(highrise.maxGfaM2).toBe(14400);
    expect(standard.maxHeightM).toBe(23);
  });

  it('applies setbacks per regime', () => {
    expect(setbackOf(standard, 0)).toBeCloseTo(2);
    expect(setbackOf(standard, 1)).toBe(3);
    expect(setbackOf(highrise, 0)).toBe(6);
    expect(setbackOf(highrise, 2)).toBe(6);
  });

  it('computes base areas', () => {
    expect(standard.baseAreaM2).toBeCloseTo(34 * 55, 3);
    expect(highrise.baseAreaM2).toBeCloseTo(28 * 48, 3);
    expect(multiPolyArea(standard.base)).toBeCloseTo(standard.baseAreaM2, 6);
  });

  it('heightAt follows 2 x (distance + road width)', () => {
    expect(highrise.heightAt([20, 6.001])).toBeCloseTo(2 * (6 + 12), 1);
    expect(highrise.heightAt([20, 30])).toBeCloseTo(2 * (30 + 12), 5);
    expect(standard.heightAt([20, 30])).toBe(23);
    expect(standard.heightAt([1, 1])).toBe(0);
  });

  it('highrise is allowed', () => {
    expect(highrise.allowed).toBe(true);
    expect(a.gates.find((g) => g.id === 'highrise-access')!.pass).toBe(true);
  });
});

describe('road widths', () => {
  it('road 8 m: setback is 6 - 4 = 2 m from the edge', () => {
    const e = envelope(analyse(site({ roads: [{ edge: 0, widthM: 8 }] })), 'standard');
    expect(setbackOf(e, 0)).toBeCloseTo(2);
  });

  it('road 5 m: setback 3.5 m beats the 2 m clear space', () => {
    const e = envelope(analyse(site({ roads: [{ edge: 0, widthM: 5 }] })), 'standard');
    expect(setbackOf(e, 0)).toBeCloseTo(3.5);
    expect(e.setbacks[0].ruleId).toBe('front-setback');
  });

  it('road 25 m: 2 m standard, 6 m highrise', () => {
    const a = analyse(site({ roads: [{ edge: 0, widthM: 25 }] }));
    expect(setbackOf(envelope(a, 'standard'), 0)).toBe(2);
    expect(setbackOf(envelope(a, 'highrise'), 0)).toBe(6);
  });
});

describe('sectionAt', () => {
  it('shrinks as z rises and is empty from 23 m for standard', () => {
    const e = envelope(analyse(site({ roads: [{ edge: 0, widthM: 4 }] })), 'standard');
    const areas = [0, 10, 16, 20, 22].map((z) => multiPolyArea(e.sectionAt(z)));
    for (let i = 1; i < areas.length; i++) expect(areas[i]).toBeLessThanOrEqual(areas[i - 1] + 1e-6);
    expect(areas[4]).toBeLessThan(areas[0] - 1);
    expect(e.sectionAt(23)).toEqual([]);
    expect(e.sectionAt(40)).toEqual([]);
  });

  it('highrise section shrinks above the setback line', () => {
    const e = envelope(analyse(site()), 'highrise');
    expect(multiPolyArea(e.sectionAt(20))).toBeCloseTo(e.baseAreaM2, 3);
    expect(multiPolyArea(e.sectionAt(60))).toBeLessThan(e.baseAreaM2 - 1);
  });
});

describe('concave plots', () => {
  it('L-shape highrise base shrinks by 6 m with a rounded reflex corner', () => {
    const l: Ring = [[0, 0], [60, 0], [60, 20], [20, 20], [20, 60], [0, 60]];
    const e = envelope(analyse(site({ plot: l })), 'highrise');
    const expected = 48 * 8 + 8 * 48 - 64 + 36 * (1 - Math.PI / 4);
    expect(e.base.length).toBe(1);
    expect(Math.abs(e.baseAreaM2 - expected)).toBeLessThan(0.5);
  });

  it('dumbbell highrise base splits in two while standard stays connected', () => {
    const dumbbell: Ring = [[0, 0], [30, 0], [30, 10], [40, 10], [40, 0], [70, 0], [70, 30], [40, 30], [40, 20], [30, 20], [30, 30], [0, 30]];
    const a = analyse(site({ plot: dumbbell }));
    const highrise = envelope(a, 'highrise');
    expect(highrise.base.length).toBe(2);
    const [left, right] = highrise.base.map((p) => multiPolyArea([p]));
    expect(left).toBeCloseTo(right, 1);
    expect(envelope(a, 'standard').base.length).toBe(1);
  });
});

describe('corner plot', () => {
  const corner = (mode: 'nearest' | 'wider') =>
    envelope(
      analyse(site({ roads: [{ edge: 0, widthM: 10 }, { edge: 1, widthM: 24 }], heightRoadMode: mode })),
      'highrise',
    );

  it('nearest takes the min over roads, wider uses the widest only', () => {
    const p: [number, number] = [20, 10];
    expect(corner('nearest').heightAt(p)).toBeCloseTo(2 * (10 + 10), 5);
    expect(corner('wider').heightAt(p)).toBeCloseTo(2 * (20 + 24), 5);
  });

  it('nearest gives a smaller section at height', () => {
    const nearest = multiPolyArea(corner('nearest').sectionAt(50));
    const wider = multiPolyArea(corner('wider').sectionAt(50));
    expect(nearest).toBeLessThan(wider);
  });
});

describe('validation', () => {
  it('rejects a self-intersecting plot', () => {
    const a = analyse(site({ plot: [[0, 0], [40, 40], [40, 0], [0, 40]] }));
    expect(a.ok).toBe(false);
    expect(a.errors.length).toBeGreaterThan(0);
    expect(a.envelopes).toEqual([]);
  });

  it('rejects missing roads, tiny plots and bad widths', () => {
    expect(analyse(site({ roads: [] })).ok).toBe(false);
    expect(analyse(site({ plot: rect(5, 5) })).ok).toBe(false);
    expect(analyse(site({ roads: [{ edge: 0, widthM: 0 }] })).ok).toBe(false);
    expect(analyse(site({ roads: [{ edge: 0, widthM: 101 }] })).ok).toBe(false);
    expect(analyse(site({ plot: [[0, 0], [10, 0]] })).ok).toBe(false);
  });

  it('warns without failing', () => {
    const a = analyse(site({ roads: [{ edge: 0, widthM: 4 }] }));
    expect(a.ok).toBe(true);
    expect(a.warnings.length).toBe(1);
    expect(a.gates.find((g) => g.id === 'ordinance-overlap')!.plain).toBe('No special area here.');
  });
});

describe('highrise gate', () => {
  it('is blocked when the road is under 10 m', () => {
    expect(envelope(analyse(site({ roads: [{ edge: 0, widthM: 8 }] })), 'highrise').allowed).toBe(false);
  });

  it('is blocked when the frontage is under 12 m', () => {
    const narrow = analyse(site({ plot: rect(10, 60) }));
    expect(envelope(narrow, 'highrise').allowed).toBe(false);
    expect(envelope(narrow, 'standard').allowed).toBe(true);
  });

  it('is blocked when the road is not continuous', () => {
    const e = envelope(analyse(site({ roadContinuous: false })), 'highrise');
    expect(e.allowed).toBe(false);
    expect(e.reason).toBeTruthy();
  });

  it('caps GFA at 30,000 m² unless a road edge is >= 18 m', () => {
    const big = (w: number) => envelope(analyse(site({ plot: rect(100, 100), roads: [{ edge: 0, widthM: w }] })), 'highrise');
    expect(big(12).maxGfaM2).toBe(30000);
    expect(big(20).maxGfaM2).toBe(60000);
  });
});

describe('FAR bonus and building types', () => {
  it('applies the bonus and clamps it at 20%', () => {
    expect(analyse(site({ farBonusPct: 20 })).farLimit).toBeCloseTo(7.2);
    expect(analyse(site({ farBonusPct: 50 })).farLimit).toBeCloseTo(7.2);
  });

  it('caps office GFA by road width and station', () => {
    expect(envelope(analyse(site({ buildingType: 'office' })), 'highrise').useCapM2).toBe(2000);
    expect(envelope(analyse(site({ buildingType: 'office', nearStation: true })), 'standard').maxGfaM2).toBe(9999);
    expect(envelope(analyse(site({ buildingType: 'office', roads: [{ edge: 0, widthM: 16 }] })), 'standard').useCapM2).toBe(5000);
    expect(maxGfaForUse('office', 8, false)).toBe(1000);
  });

  it('gates hotel by rooms and road', () => {
    expect(useGate('hotel', null, 80, 12, false).pass).toBe(false);
    expect(useGate('hotel', null, 50, 12, false).pass).toBe(true);
    expect(useGate('hotel', null, 80, 16, false).pass).toBe(true);
    expect(useGate('hotel', null, 80, 8, true).pass).toBe(true);
    expect(useGate('office', 2500, null, 12, false).pass).toBe(false);
    expect(hotelParkingCars(30)).toBe(10);
    expect(hotelParkingCars(100)).toBe(24);
    expect(hotelParkingCars(120)).toBe(26);
  });
});

const RUNNING_ON_CI = Boolean((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CI);
const SPEED_LIMIT_MS = RUNNING_ON_CI ? 100 : 30;

describe('performance', () => {
  it('analyse plus 40 sectionAt calls on a 10-vertex plot is fast (30 ms locally, 100 ms on CI)', () => {
    const plot: Ring = Array.from({ length: 10 }, (_, i) => {
      const t = (2 * Math.PI * i) / 10;
      return [50 + 40 * Math.cos(t), 50 + 40 * Math.sin(t)];
    });
    const run = () => {
      const a = analyse(site({ plot, roads: [{ edge: 0, widthM: 12 }] }));
      const e = envelope(a, 'highrise');
      for (let i = 0; i < 40; i++) e.sectionAt(10 + i * 1.5);
    };
    run();
    const start = performance.now();
    run();
    expect(performance.now() - start).toBeLessThan(SPEED_LIMIT_MS);
  });
});
