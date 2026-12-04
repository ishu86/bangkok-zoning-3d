import { describe, expect, it } from 'vitest';
import { analyse } from './analyse';
import { multiPolyArea } from './geo';
import { stepCaption, stepChoices } from './steps';
import type { OrdinanceRule, Ring, SiteInput } from './types';

const rect = (w: number, h: number): Ring => [[0, 0], [w, 0], [w, h], [0, h]];

const capRule = (area: Ring, maxHeightM: number | null): OrdinanceRule => ({
  id: 'test',
  name: 'Test ordinance',
  site: 'sub-area 1',
  year: 'B.E. 2500',
  area: [[area]],
  maxHeightM,
  bannedUses: [],
  maxGfaM2: null,
  clauses: {},
  notes: [],
  sources: [],
  status: 'law',
});

const site = (ordinances: OrdinanceRule[] = [], roadWidthM = 12): SiteInput => ({
  plot: rect(40, 60),
  roads: [{ edge: 0, widthM: roadWidthM }],
  buildingType: 'condo',
  zone: { code: 'ย.8', subzone: 'ย.๘-2', far: 6, osrPct: 5, ordinances: [] },
  farBonusPct: 0,
  heightRoadMode: 'nearest',
  roadContinuous: true,
  nearStation: false,
  ordinances,
});

const standard = (input: SiteInput) => {
  const a = analyse(input);
  return { a, e: a.envelopes.find((e) => e.regime === 'standard')! };
};

describe('rule steps', () => {
  const { a, e } = standard(site());

  it('plot step is the whole plot', () => {
    expect(e.stage('plot').baseAreaM2).toBeCloseTo(a.plotAreaM2, 6);
  });

  it('gap area is the plot minus the base left by the setbacks', () => {
    expect(e.stage('gaps').baseAreaM2).toBeCloseTo(e.baseAreaM2, 6);
    expect(a.plotAreaM2 - e.stage('gaps').baseAreaM2).toBeCloseTo(2400 - 34 * 55, 6);
  });

  it('without an ordinance the last step equals the final envelope and there is no special step', () => {
    expect(e.stage('special').baseAreaM2).toBe(e.baseAreaM2);
    expect(stepChoices(a)).toEqual(['plot', 'gaps', 'height', 'design']);
  });

  it('height step keeps the footprint but cuts height by the road slope', () => {
    const height = e.stage('height');
    expect(height.baseAreaM2).toBeCloseTo(e.stage('gaps').baseAreaM2, 6);
    expect(height.maxHeightM).toBe(23);
    expect(height.heightAt([20, 30])).toBe(23);
    expect(standard(site([], 6)).e.stage('height').heightAt([20, 5])).toBeCloseTo(2 * (5 + 6), 6);
  });

  it('names the gaps with a number', () => {
    expect(stepCaption(a, e, 'gaps')).toBe('Gaps: 530 m² kept clear (2 m road, 3 m neighbours)');
  });
});

describe('rule steps with an ordinance', () => {
  const capped = standard(site([capRule([[0, 0], [40, 0], [40, 30], [0, 30]], 16)]));
  const keptOut = standard(site([{ ...capRule([[0, 0], [40, 0], [40, 30], [0, 30]], null), bannedUses: ['condo'] }]));

  it('adds the special step and caps height only in it', () => {
    expect(stepChoices(capped.a)).toContain('special');
    expect(capped.e.stage('height').heightAt([20, 15])).toBeGreaterThan(16);
    expect(capped.e.stage('special').heightAt([20, 15])).toBe(16);
    expect(stepCaption(capped.a, capped.e, 'special')).toContain('Test ordinance, sub-area 1 caps height at 16 m');
  });

  it('a keep-out shrinks the special step below the height step', () => {
    expect(keptOut.e.stage('special').baseAreaM2).toBeLessThan(keptOut.e.stage('height').baseAreaM2 - 1);
    expect(multiPolyArea(keptOut.a.ordinanceKeepOut)).toBeGreaterThan(0);
  });
});
