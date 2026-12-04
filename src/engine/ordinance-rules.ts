import { intersection, multiPolyArea } from './geo';
import { ALL_USES, READINGS, RIVER_BANDS, type OrdinanceReading, type SiteReading } from './ordinance-readings';
import type { BuildingType, MultiPoly, OrdinanceAreaHit, OrdinanceRule, Source, SourceStatus } from './types';

const MIN_RULE_AREA_M2 = 0.5;

const SITE_LABELS: Record<string, string> = {
  'อุทยานเฉลิมพระเกียรติ': 'the park itself',
};

function siteLabel(site: string, kind: string): string {
  const number = site.match(/\d+/)?.[0];
  if (number) return `sub-area ${number}`;
  if (SITE_LABELS[site]) return SITE_LABELS[site];
  return kind === 'road-strip' ? 'strip within 15 m of the road' : 'whole area';
}

const statusOf = (confidence: SiteReading['confidence']): SourceStatus => (confidence === 'high' ? 'law' : 'inference');

function sourcesFor(reading: OrdinanceReading, clauses: SiteReading['clauses'], urls: string[], clauseUrls?: Record<string, string>): Source[] {
  const { name, year } = reading;
  const distinct = [...new Set(Object.values(clauses))];
  const clauseSources: Source[] = (distinct.length ? distinct : [null]).map((clause) => ({
    label: clause ? `${name}, ${year} ${clause}` : `${name}, ${year}`,
    url: (clause && clauseUrls?.[clause]) ?? urls[0],
  }));
  const used = new Set(clauseSources.map((source) => source.url));
  const extraUrls = urls.slice(1).map((url, i): Source => ({ label: `${name}, ${reading.amendmentLabels?.[i] ?? `${year} amendment`}`, url }));
  const extras = [...extraUrls, ...(reading.extraSources ?? [])]
    .filter((source) => !used.has(source.url))
    .filter((source, i, list) => list.findIndex((other) => other.url === source.url) === i);
  return [...clauseSources, ...extras];
}

const notesFor = (reading: SiteReading, type: BuildingType) => (reading.notes ?? []).filter((n) => !n.uses || n.uses.includes(type)).map((n) => n.text);

const RIVER_FALLBACK_NOTE =
  'Bank distance could not be measured, so the whole area is treated as 15 to 45 m from the bank (16 m limit). Within 3 m of the bank: no building. Within 15 m: 8 m high at most. Check on site.';

const RIVER_BANK_NOTE = 'Bank line is estimated from map water outlines. Confirm by survey.';

const RIVER_BAND_3_15_NOTE =
  'In the 3 to 15 m band: no row houses or shophouses, 2 m from the plot boundary, 4 m from other buildings (ข้อ 4(2)).';

export function buildOrdinanceRules(hits: OrdinanceAreaHit[], type: BuildingType, riverBands: MultiPoly[] | null): OrdinanceRule[] {
  const rules: OrdinanceRule[] = [];
  for (const hit of hits) {
    const reading = READINGS[hit.code];
    const site = reading?.sites[hit.site];
    if (!reading || !site) continue;
    const common = { name: reading.name, year: reading.year, notes: notesFor(site, type), status: statusOf(site.confidence) };
    if (reading.kind === 'river') {
      if (riverBands) {
        RIVER_BANDS.forEach((band, i) => {
          const area = intersection(hit.area, riverBands[i]);
          if (multiPolyArea(area) < MIN_RULE_AREA_M2) return;
          const clauses = band.bansAll ? { ban: band.clause } : { height: band.clause };
          const bandNotes = i === 1 ? [RIVER_BANK_NOTE, RIVER_BAND_3_15_NOTE] : [RIVER_BANK_NOTE];
          rules.push({
            ...common,
            id: `${hit.code}-band-${i}`,
            site: band.label,
            area,
            maxHeightM: band.maxHeightM,
            bannedUses: band.bansAll ? ALL_USES : [],
            maxGfaM2: null,
            clauses,
            notes: [...common.notes, ...bandNotes],
            sources: sourcesFor(reading, clauses, hit.urls, site.clauseUrls),
          });
        });
      } else {
        rules.push({
          ...common,
          id: `${hit.code}-fallback`,
          site: 'within 45 m of the river bank',
          area: hit.area,
          maxHeightM: site.maxHeightM ?? null,
          bannedUses: [],
          maxGfaM2: null,
          clauses: site.clauses,
          notes: [RIVER_FALLBACK_NOTE],
          sources: sourcesFor(reading, site.clauses, hit.urls, site.clauseUrls),
        });
      }
      continue;
    }
    rules.push({
      ...common,
      id: `${hit.code}-${hit.site.match(/\d+/)?.[0] ?? (hit.site ? 'park' : 'all')}`,
      site: siteLabel(hit.site, reading.kind),
      area: hit.area,
      maxHeightM: site.maxHeightM ?? null,
      bannedUses: site.bannedUses ?? [],
      maxGfaM2: site.maxGfaM2 ?? null,
      maxGfaByUse: site.maxGfaByUse,
      clauses: site.clauses,
      sources: sourcesFor(reading, site.clauses, hit.urls, site.clauseUrls),
    });
  }
  return rules;
}
