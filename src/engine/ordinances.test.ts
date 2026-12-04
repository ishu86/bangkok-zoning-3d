import { describe, expect, it } from 'vitest';
import ordinanceGeojson from '../../public/data/y8-ordinances.geojson?raw';
import zoneGeojson from '../../public/data/y8-zones-2556.geojson?raw';
import { ordinanceAreasFor, zoneDataFromFeatures } from '../map/zones';
import { analyse } from './analyse';
import { designs } from './designs';
import { intersection, multiPolyArea, toLocal } from './geo';
import { buildOrdinanceRules } from './ordinance-rules';
import { riverBandAreas } from './river';
import type { BuildingType, MultiPoly, OrdinanceAreaHit, OrdinanceRule, Ring, SiteInput, Vec2 } from './types';

const zoneData = zoneDataFromFeatures(JSON.parse(zoneGeojson).features, JSON.parse(ordinanceGeojson).features);

const METRES_PER_DEG_LAT = 110574;
const METRES_PER_DEG_LON = Math.cos((13.76 * Math.PI) / 180) * 111320;

const lonLatSquare = (lon: number, lat: number, sizeM: number): Vec2[] => {
  const dLon = sizeM / METRES_PER_DEG_LON;
  const dLat = sizeM / METRES_PER_DEG_LAT;
  return [[lon, lat], [lon + dLon, lat], [lon + dLon, lat + dLat], [lon, lat + dLat]];
};

const ZONE = { code: 'ย.8', subzone: 'ย.๘-2', far: 6, osrPct: 5, ordinances: [] };

const siteInput = (plot: Ring, ordinances: OrdinanceRule[], buildingType: BuildingType): SiteInput => ({
  plot,
  roads: [{ edge: 0, widthM: 16 }],
  buildingType,
  zone: ZONE,
  farBonusPct: 0,
  heightRoadMode: 'nearest',
  roadContinuous: true,
  nearStation: false,
  ordinances,
});

function realPlot(lon: number, lat: number, sizeM: number) {
  const lonLat = lonLatSquare(lon, lat, sizeM);
  const origin = { lon: lonLat[0][0], lat: lonLat[0][1] };
  const local = toLocal(lonLat, origin);
  const hits = ordinanceAreasFor(zoneData, lonLat, origin);
  return { local, hits, analyse: (type: BuildingType) => analyse(siteInput(local, buildOrdinanceRules(hits, type, null), type)) };
}

const gate = (a: ReturnType<typeof analyse>, id: string) => a.gates.find((g) => g.id === id)!;
const standardEnvelope = (a: ReturnType<typeof analyse>) => a.envelopes.find((e) => e.regime === 'standard')!;
const TYPES: BuildingType[] = ['condo', 'office', 'hotel'];

describe('Chitralada (2.2 sub-area 1): only houses, schools, hospitals and temples', () => {
  const plot = realPlot(100.5042, 13.769395, 40);

  it('hits only the Chitralada ordinance, sub-area 1', () => {
    expect(plot.hits.filter((h) => h.code === '2.2').map((h) => h.site)).toEqual(['บริเวณที่ 1']);
  });

  it.each(TYPES)('does not allow a %s, with a plain reason', (type) => {
    const a = plot.analyse(type);
    const use = gate(a, 'use-allowed');
    expect(use.pass).toBe(false);
    expect(use.plain).toMatch(/^(Condos|Offices|Hotels) are not allowed here: Suan Chitralada Palace area ordinance, sub-area 1 \(B\.E\. 2526/);
    expect(use.plain).toContain('ข้อ ๔');
    expect(a.envelopes.every((e) => !e.allowed)).toBe(true);
    for (const d of designs(a)) expect(d.feasible).toBe(false);
  });
});

describe('Wat Arun (1.4 sub-area 1): 16 m cap', () => {
  const plot = realPlot(100.481439, 13.745474, 40);

  it.each(TYPES)('caps a %s at 16 m and the designs fit under it', (type) => {
    const a = plot.analyse(type);
    expect(standardEnvelope(a).maxHeightM).toBeCloseTo(16, 6);
    expect(gate(a, 'use-allowed').pass).toBe(true);
    const feasible = designs(a).filter((d) => d.feasible);
    expect(feasible.length).toBeGreaterThan(0);
    for (const d of feasible) {
      expect(d.heightM).toBeLessThanOrEqual(16 + 1e-6);
      expect(d.checks.find((c) => c.id === 'ordinance-height')!.pass).toBe(true);
    }
  });

  it('says what applies in plain words, once per rule', () => {
    const lines = plot.analyse('condo').gates.filter((g) => g.id.startsWith('ordinance-rule-'));
    expect(lines).toHaveLength(plot.hits.length);
    expect(lines[0].plain).toContain('Wat Arun area ordinance, sub-area 1: max 16 m tall');
    expect(lines[0].sources[0].url).toContain('ratchakitcha');
    expect(lines[0].sources[0].label).toContain('ข้อ ๔(๑)');
  });
});

describe('Wat Arun sub-area 4 (70 m, medium confidence)', () => {
  it('applies 70 m and asks to check with the district office', () => {
    const a = realPlot(100.471696, 13.751606, 40).analyse('condo');
    const note = a.gates.find((g) => g.id.startsWith('ordinance-note-1.4-4'))!;
    expect(note.pass).toBeNull();
    expect(note.plain).toContain('Check with the district office');
  });
});

describe('Rama VIII Bridge (1.6 sub-area 1): hotels banned, 16 m', () => {
  const plot = realPlot(100.482383, 13.761938, 40);

  it('refuses a hotel and allows a condo', () => {
    expect(gate(plot.analyse('hotel'), 'use-allowed').plain).toBe(
      'Hotels are not allowed here: Rama VIII Bridge area ordinance, sub-area 1 (B.E. 2547, ข้อ ๔(๕))',
    );
    expect(gate(plot.analyse('condo'), 'use-allowed').pass).toBe(true);
  });
});

describe('Rama III road-side strip (6.2): plot half inside', () => {
  const plot = realPlot(100.513916, 13.687992, 60);
  const strip = plot.hits.find((h) => h.code === '6.2')!;

  it('overlaps about half the plot', () => {
    expect(multiPolyArea(strip.area) / 3600).toBeGreaterThan(0.4);
    expect(multiPolyArea(strip.area) / 3600).toBeLessThan(0.6);
  });

  it('keeps the hotel out of the strip and still finds a design', () => {
    const a = plot.analyse('hotel');
    expect(gate(a, 'use-allowed').pass).toBe(true);
    expect(multiPolyArea(intersection(standardEnvelope(a).base, strip.area))).toBeLessThan(0.01);
    expect(multiPolyArea(a.ordinanceKeepOut)).toBeGreaterThan(1500);
    const feasible = designs(a).filter((d) => d.feasible);
    expect(feasible.length).toBeGreaterThan(0);
    for (const d of feasible) {
      for (const f of d.floors) expect(multiPolyArea(intersection(f.footprint, strip.area))).toBeLessThan(0.1);
      expect(d.checks.find((c) => c.id === 'ordinance-keepout')!.pass).toBe(true);
    }
  });

  it('keeps a condo out of the strip too, because of the 2,000 m² per-building cap', () => {
    const a = plot.analyse('condo');
    expect(a.ordinanceGfaCapM2).toBe(Infinity);
    expect(multiPolyArea(intersection(standardEnvelope(a).base, strip.area))).toBeLessThan(0.01);
  });
});

describe('road-side strip covering the whole plot', () => {
  const strip = (area: MultiPoly): OrdinanceAreaHit => ({ code: '6.2', site: '', urls: ['https://example.test/gazette.pdf'], area });
  const plotRing: Ring = [[0, 0], [60, 0], [60, 80], [0, 80]];
  const inside = strip([[[[-5, -5], [65, -5], [65, 85], [-5, 85]]]]);

  it('caps the floor area at 2,000 m² for a condo and fails the gate for a hotel', () => {
    const condo = analyse(siteInput(plotRing, buildOrdinanceRules([inside], 'condo', null), 'condo'));
    expect(condo.ordinanceGfaCapM2).toBe(2000);
    for (const e of condo.envelopes) expect(e.maxGfaM2).toBe(2000);
    const hotel = analyse(siteInput(plotRing, buildOrdinanceRules([inside], 'hotel', null), 'hotel'));
    expect(gate(hotel, 'use-allowed').plain).toContain('Hotels are not allowed here: Rama III road-side ordinance');
  });

  it('drops the size cap for a banned use', () => {
    const hotel = analyse(siteInput(plotRing, buildOrdinanceRules([inside], 'hotel', null), 'hotel'));
    const hotelLine = gate(hotel, 'ordinance-rule-6.2-all');
    expect(hotelLine.plain).toContain('hotels not allowed');
    expect(hotelLine.plain).not.toContain('is limited to');
    expect(hotelLine.limit).toBe('≤ 15 m, no hotel');
    const officeLine = gate(analyse(siteInput(plotRing, buildOrdinanceRules([inside], 'office', null), 'office')), 'ordinance-rule-6.2-all');
    expect(officeLine.plain).toContain('office max 2,000 m² of floor area');
    const condoLine = gate(analyse(siteInput(plotRing, buildOrdinanceRules([inside], 'condo', null), 'condo')), 'ordinance-rule-6.2-all');
    expect(condoLine.plain).toContain('condo max 2,000 m² of floor area');
  });
});

describe('source links name the amendment that holds the clause', () => {
  it('links the 6.2 clauses to the 2545 amendment and labels the extra links', () => {
    const line = gate(realPlot(100.513916, 13.687992, 60).analyse('condo'), 'ordinance-rule-6.2-all');
    const clauseLinks = line.sources.filter((s) => s.label.includes('ข้อ ๓'));
    expect(clauseLinks).toHaveLength(3);
    expect(clauseLinks[0].label).toContain('ข้อ ๓(๑๐)');
    expect(clauseLinks[1].label).toContain('ข้อ ๓(๔)');
    expect(clauseLinks[2].label).toContain('ข้อ ๓(๑๑)');
    for (const link of clauseLinks) expect(link.url).toContain('bb45.pdf');
    const extras = line.sources.filter((s) => !s.label.includes('ข้อ ๓'));
    expect(extras.length).toBeGreaterThan(0);
    for (const extra of extras) expect(extra.label).toContain('B.E. 2545 amendment');
  });

  it('links 2.2 sub-area 2 to the consolidated text that holds the amended ข้อ ๕', () => {
    const line = gate(realPlot(100.500252, 13.771079, 40).analyse('condo'), 'ordinance-rule-2.2-2');
    expect(line.sources[0].label).toContain('ข้อ ๕');
    expect(line.sources[0].url).toContain('bb26-upd');
    expect(line.sources.some((s) => s.url?.includes('108.pdf'))).toBe(true);
  });

  it('keeps the Gazette link when no clause URL is known', () => {
    const line = gate(realPlot(100.481439, 13.745474, 40).analyse('condo'), 'ordinance-rule-1.4-1');
    expect(line.sources[0].url).toContain('ratchakitcha');
  });
});

describe('Suan Chitralada sub-area 2: office, hotel and condo get a reading', () => {
  const gatesFor = (type: BuildingType) => realPlot(100.500252, 13.771079, 40).analyse(type).gates.filter((g) => g.id.startsWith('ordinance-note-2.2-2'));

  it('reads offices and hotels as likely allowed, and asks to confirm', () => {
    for (const type of ['office', 'hotel'] as BuildingType[]) {
      const notes = gatesFor(type).map((g) => g.plain).join(' ');
      expect(notes).toContain('likely allowed up to 20 m');
      expect(notes).toContain('อาคารพาณิชย์ซึ่งมิใช่ห้องแถวหรือตึกแถว');
      expect(notes).toContain('Confirm with the district office');
    }
  });

  it('warns a condo that only a registered condominium is on the list', () => {
    const notes = gatesFor('condo').map((g) => g.plain);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain('Only a registered condominium');
    expect(notes[0]).toContain('อาคารอยู่อาศัยรวม');
    expect(gatesFor('condo').some((g) => (g.plain ?? '').includes('likely allowed up to 20 m'))).toBe(false);
  });
});

describe('1.3 sub-area 3: private office up to 300 m²', () => {
  const plot = realPlot(100.482997, 13.755625, 12);

  it('caps an office at 300 m² and leaves a condo alone', () => {
    expect(plot.hits.map((h) => h.code + '/' + h.site)).toContain('1.3/บริเวณที่ 3');
    const office = plot.analyse('office');
    expect(office.ordinanceGfaCapM2).toBe(300);
    for (const e of office.envelopes) expect(e.maxGfaM2).toBeLessThanOrEqual(300);
    expect(plot.analyse('condo').ordinanceGfaCapM2).toBe(Infinity);
  });
});

describe('Chao Phraya river bands with a synthetic water polygon', () => {
  const plotRing: Ring = [[0, 0], [40, 0], [40, 40], [0, 40]];
  const river: MultiPoly = [[[[-500, -500], [10, -500], [10, 500], [-500, 500]]]];
  const bands = riverBandAreas(river, plotRing)!;
  const hit: OrdinanceAreaHit = { code: '2.6', site: '', urls: ['https://example.test/gazette.pdf'], area: [[[[-10, -10], [60, -10], [60, 60], [-10, 60]]]] };

  it('splits the plot into 0-13, 13-25 and 25-40 m from the west edge', () => {
    expect(multiPolyArea(bands[0])).toBeCloseTo(13 * 40, -1);
    expect(multiPolyArea(bands[1])).toBeCloseTo(12 * 40, -1);
    expect(multiPolyArea(bands[2])).toBeCloseTo(15 * 40, -1);
  });

  it('bans building in the first 3 m, 8 m up to 15 m, 16 m up to 45 m', () => {
    const rules = buildOrdinanceRules([hit], 'condo', bands);
    expect(rules.map((r) => [r.maxHeightM, r.bannedUses.length])).toEqual([[null, 3], [8, 0], [16, 0]]);
    const envelope = standardEnvelope(analyse({ ...siteInput(plotRing, rules, 'condo'), roads: [{ edge: 1, widthM: 30 }] }));
    expect(envelope.heightAt([5, 20])).toBe(0);
    expect(envelope.heightAt([20, 20])).toBeLessThanOrEqual(8);
    expect(envelope.heightAt([35, 20])).toBeGreaterThan(8);
    expect(envelope.heightAt([35, 20])).toBeLessThanOrEqual(16);
    expect(multiPolyArea(intersection(envelope.base, bands[0]))).toBeLessThan(0.01);
  });

  it('treats the whole overlap as the 16 m band when no water is known', () => {
    const rules = buildOrdinanceRules([hit], 'condo', null);
    expect(rules).toHaveLength(1);
    expect(rules[0].maxHeightM).toBe(16);
    expect(rules[0].notes[0]).toContain('Check on site');
  });

  it('asks for a bank line survey in every measured band and states the 3-15 m spacing rule', () => {
    const notes = buildOrdinanceRules([hit], 'condo', bands).map((r) => r.notes.join(' '));
    expect(notes).toHaveLength(3);
    for (const note of notes) expect(note).toContain('estimated from map water outlines');
    expect(notes[0]).not.toContain('row house or shophouse');
    expect(notes[1]).toContain('no row houses or shophouses');
    expect(notes[1]).toContain('2 m from the plot boundary, 4 m from other buildings');
    expect(notes[1]).toContain('ข้อ 4(2)');
    expect(notes[2]).not.toContain('row house or shophouse');
  });

  it('finds no bands when no water is near', () => {
    expect(riverBandAreas([[[[1000, 1000], [1100, 1000], [1100, 1100], [1000, 1100]]]], plotRing)).toBeNull();
  });
});

describe('no ordinance', () => {
  it('says no special area rules apply', () => {
    const a = analyse(siteInput([[0, 0], [60, 0], [60, 80], [0, 80]], [], 'condo'));
    const check = gate(a, 'ordinance-overlap');
    expect(check.pass).toBe(true);
    expect(check.plain).toBe('No special area here.');
  });
});

describe('check ids', () => {
  it('stay unique across gates and designs', () => {
    const a = realPlot(100.481439, 13.745474, 40).analyse('condo');
    for (const d of designs(a)) {
      const ids = [...a.gates, ...d.checks].map((c) => c.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});
