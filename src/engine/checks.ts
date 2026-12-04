import type { Analysis, BuildingType, Check, Design, FloorUse, MultiPoly, Regime, RegimeEnvelope, Ring, SiteInput, Source, Vec2 } from './types';
import { difference, distToSegment, intersection, multiPolyArea } from './geo';
import { asciiDigits,
  BUILDING_RULES,
  CONDO_AVG_UNIT_M2,
  CONDO_HAS_UNIT_AT_LEAST_60_M2,
  CONDO_PARKING_GFA_M2_PER_STALL,
  CONDO_SALEABLE_SHARE,
  EXTRA_LARGE_GFA_M2,
  HIGHRISE_MIN_HEIGHT_M,
  HOTEL_ROOM_M2,
  HOTEL_ROOM_SHARE,
  PARKING_MIN_ROAD_M,
  PARKING_NEEDS_ROAD_STALLS,
  SOURCES,
  STALL_GROSS_AREA_M2,
  fmtN,
  hotelParkingCars,
  rulesSources,
  useGate,
} from './rules';

export type DesignDraft = Omit<Design, 'checks'>;

export const MAIN_USE: Record<BuildingType, FloorUse> = { condo: 'residential', office: 'office', hotel: 'hotel' };

const LARGE_BUILDING_STALL_M2 = 120;
const LARGE_BUILDING_MIN_GFA_M2 = 2000;
const LARGE_BUILDING_TALL_M = 15;
const LARGE_BUILDING_TALL_MIN_GFA_M2 = 1000;
const OFFICE_PARKING_STALL_M2 = 60;
const OFFICE_PARKING_FROM_M2 = 300;
const EIA_UNITS = 80;
const EIA_GFA_M2 = 4000;
const EIA_PLAIN: Record<BuildingType, string> = {
  condo: '80 units or 4,000 m²',
  hotel: '80 rooms or 4,000 m²',
  office: '23 m tall or 10,000 m²',
};
const SETBACK_TOLERANCE_M2 = 0.05;
const HEIGHT_TOLERANCE_M = 0.05;
const FRONTAGE_DEPTH_M = 20;
const FRONTAGE_MIN_SHARE = 1 / 8;

const bmaFrontage: Source = { label: `${SOURCES.bma.label} ข้อ 53`, url: SOURCES.bma.url };

const fmt = (n: number, digits = 1) => String(Number(n.toFixed(digits)));

export const unitsFor = (residentialGfaM2: number) => Math.floor((residentialGfaM2 * CONDO_SALEABLE_SHARE) / CONDO_AVG_UNIT_M2);

export const roomsFor = (hotelGfaM2: number) => Math.floor((hotelGfaM2 * HOTEL_ROOM_SHARE) / HOTEL_ROOM_M2);

export const parkingStalls = (parkingGfaM2: number) => Math.floor(parkingGfaM2 / STALL_GROSS_AREA_M2);

export const classify = (heightM: number, gfaM2: number): Regime =>
  heightM >= HIGHRISE_MIN_HEIGHT_M || gfaM2 >= EXTRA_LARGE_GFA_M2 ? 'highrise' : 'standard';

export function isLargeBuilding(gfaM2: number, heightM: number, maxFloorM2: number): boolean {
  return (
    gfaM2 > LARGE_BUILDING_MIN_GFA_M2 ||
    maxFloorM2 > LARGE_BUILDING_MIN_GFA_M2 ||
    (heightM >= LARGE_BUILDING_TALL_M && gfaM2 > LARGE_BUILDING_TALL_MIN_GFA_M2)
  );
}

export function parkingRequirement(type: BuildingType, mainGfaM2: number, nonParkingGfaM2: number, large: boolean): number {
  const largeRule = large ? Math.ceil(nonParkingGfaM2 / LARGE_BUILDING_STALL_M2) : 0;
  if (type === 'condo') {
    const perGfa = Math.ceil(nonParkingGfaM2 / CONDO_PARKING_GFA_M2_PER_STALL);
    return CONDO_HAS_UNIT_AT_LEAST_60_M2 ? Math.max(unitsFor(mainGfaM2), perGfa) : perGfa;
  }
  if (type === 'office') {
    const perUse = mainGfaM2 >= OFFICE_PARKING_FROM_M2 ? Math.ceil(mainGfaM2 / OFFICE_PARKING_STALL_M2) : 0;
    return Math.max(perUse, largeRule);
  }
  const rooms = roomsFor(mainGfaM2);
  return Math.max(rooms > 0 ? hotelParkingCars(rooms) : 0, largeRule);
}

const roadWidthMap = (input: SiteInput) => {
  const widths = new Map<number, number>();
  for (const { edge, widthM } of input.roads) widths.set(edge, Math.max(widths.get(edge) ?? 0, widthM));
  return widths;
};

const roadSegments = (input: SiteInput): [Vec2, Vec2][] =>
  [...roadWidthMap(input).keys()].map((edge) => [input.plot[edge], input.plot[(edge + 1) % input.plot.length]]);

function slopeHeightAt(input: SiteInput, env: RegimeEnvelope, p: Vec2): number {
  const widths = roadWidthMap(input);
  const widest = Math.max(...widths.values());
  let h = env.maxHeightM;
  for (const [edge, w] of widths) {
    if (input.heightRoadMode === 'wider' && w !== widest) continue;
    const a = input.plot[edge];
    const b = input.plot[(edge + 1) % input.plot.length];
    h = Math.min(h, 2 * (distToSegment(p, a, b) + w));
  }
  return h;
}

function roadFacingShare(input: SiteInput, footprint: MultiPoly): number {
  const roads = roadSegments(input);
  let total = 0;
  let near = 0;
  for (const [outer] of footprint) {
    for (let i = 0; i < outer.length; i++) {
      const p = outer[i];
      const q = outer[(i + 1) % outer.length];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const steps = Math.max(1, Math.ceil(length));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const point: Vec2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        total += length / steps;
        if (roads.some(([u, v]) => distToSegment(point, u, v) <= FRONTAGE_DEPTH_M)) near += length / steps;
      }
    }
  }
  return total === 0 ? 0 : near / total;
}

const make = (id: string, label: string, pass: boolean | null, actual: string, limit: string, sources: Source[], plain: string): Check => ({
  id,
  label,
  pass,
  actual,
  limit,
  sources,
  plain,
});

function ordinanceLimitsCheck(input: SiteInput, floors: Design['floors']): Check | null {
  const rules = (input.ordinances ?? []).filter((r) => r.maxHeightM !== null);
  if (!rules.length) return null;
  const offenders: string[] = [];
  for (const rule of rules) {
    const capM = rule.maxHeightM as number;
    const tooHigh = floors.some((f) => f.z0 + f.heightM > capM + HEIGHT_TOLERANCE_M && multiPolyArea(intersection(f.footprint, rule.area)) > SETBACK_TOLERANCE_M2);
    if (tooHigh) offenders.push(`${rule.name} (${rule.site}) ${fmt(capM)} m`);
  }
  const pass = offenders.length === 0;
  return make(
    'ordinance-height',
    'Area height limits',
    pass,
    pass ? 'Every floor is under the area height limits' : `Too tall in: ${offenders.join(', ')}`,
    rules.map((r) => `${r.name}: ≤ ${fmt(r.maxHeightM as number)} m`).join('; '),
    rules.flatMap((r) => r.sources),
    pass
      ? `Under every local height limit: ${rules.map((r) => `${fmt(r.maxHeightM as number)} m in ${r.site}`).join(', ')}.`
      : `Too tall: ${offenders.join(', ')}.`,
  );
}

function ordinanceKeepOutCheck(a: Analysis, floors: Design['floors']): Check | null {
  if (a.ordinanceKeepOut.length === 0) return null;
  const worstM2 = Math.max(0, ...floors.map((f) => multiPolyArea(intersection(f.footprint, a.ordinanceKeepOut))));
  const pass = worstM2 <= SETBACK_TOLERANCE_M2;
  return make(
    'ordinance-keepout',
    'Area ordinance keep-out zones',
    pass,
    pass ? 'No floor enters a keep-out zone' : `${fmt(worstM2, 1)} m² inside a keep-out zone`,
    `≤ ${SETBACK_TOLERANCE_M2} m² inside ${fmtN(multiPolyArea(a.ordinanceKeepOut))} m² of keep-out zones`,
    (a.input.ordinances ?? []).flatMap((r) => r.sources),
    pass
      ? 'Stays off the area where this use is not allowed.'
      : `${fmtN(worstM2)} m² sits where this use is not allowed.`,
  );
}

export function runChecks(
  a: Analysis,
  env: RegimeEnvelope,
  draft: DesignDraft,
  sectionAt: (z: number) => MultiPoly = (z) => env.sectionAt(z),
): Check[] {
  const { input } = a;
  const type = input.buildingType;
  const rules = BUILDING_RULES[type];
  const plotM2 = a.plotAreaM2;
  const gfa = draft.gfaM2;
  const maxRoadM = Math.max(...roadWidthMap(input).values());
  const largestFloorM2 = Math.max(0, ...draft.floors.map((f) => f.areaM2));
  const large = isLargeBuilding(gfa, draft.heightM, largestFloorM2);

  const topByFootprint = new Map<MultiPoly, number>();
  for (const floor of draft.floors) {
    topByFootprint.set(floor.footprint, Math.max(topByFootprint.get(floor.footprint) ?? 0, floor.z0 + floor.heightM));
  }

  let worstExcessM2 = 0;
  let worstHeightDeficitM = 0;
  let heightLimitUsed = 0;
  for (const [footprint, top] of topByFootprint) {
    const section = sectionAt(top);
    worstExcessM2 = Math.max(worstExcessM2, multiPolyArea(section.length ? difference(footprint, section) : footprint));
    const tolerance = HEIGHT_TOLERANCE_M;
    for (const [outer] of footprint) {
      for (const vertex of outer as Ring) {
        const deficit = top - slopeHeightAt(input, env, vertex) - tolerance;
        if (deficit > worstHeightDeficitM) {
          worstHeightDeficitM = deficit;
          heightLimitUsed = top;
        }
      }
    }
  }

  const openM2 = plotM2 - draft.footprintM2;
  const osrRequiredM2 = (input.zone.osrPct / 100) * gfa;
  const plotOpenRequiredM2 = (rules.openSpacePlotPct / 100) * plotM2;
  const regime = classify(draft.heightM, gfa);
  const share = roadFacingShare(input, draft.floors.filter((fl) => fl.level === 0).flatMap((fl) => fl.footprint));
  const eiaTriggered =
    type === 'office'
      ? draft.heightM >= HIGHRISE_MIN_HEIGHT_M || gfa >= EXTRA_LARGE_GFA_M2
      : (type === 'condo' ? (draft.units ?? 0) : (draft.rooms ?? 0)) >= EIA_UNITS || gfa >= EIA_GFA_M2;
  const largeReasons = [
    gfa > LARGE_BUILDING_MIN_GFA_M2 ? 'over 2,000 m²' : '',
    largestFloorM2 > LARGE_BUILDING_MIN_GFA_M2 ? 'a floor over 2,000 m²' : '',
    draft.heightM >= LARGE_BUILDING_TALL_M && gfa > LARGE_BUILDING_TALL_MIN_GFA_M2 ? '15 m+ and over 1,000 m²' : '',
  ].filter(Boolean);

  const m2 = (n: number) => `${fmtN(n)} m²`;
  const setbackOk = worstExcessM2 <= SETBACK_TOLERANCE_M2;
  const heightOk = worstHeightDeficitM === 0;
  const regimeLabel = (r: Regime) => (r === 'highrise' ? 'high-rise' : 'standard building');
  const eiaThreshold = EIA_PLAIN[type];
  const farCapM2 = Math.min(a.maxGfaM2, a.ordinanceGfaCapM2);
  const gateIds = new Set(a.gates.map((g) => g.id));

  const checks: Check[] = [
    make('far', 'Floor area ratio', gfa / plotM2 <= a.farLimit + 1e-9 && gfa <= farCapM2 + 1e-6, `${fmt(gfa / plotM2, 2)} : 1 (${fmt(gfa, 0)} m²)`, `≤ ${fmt(a.farLimit, 2)} : 1 (${fmt(farCapM2, 0)} m²)`, rulesSources.far, `Up to ${m2(farCapM2)}${farCapM2 < a.maxGfaM2 ? ' (local cap)' : ` (${fmt(a.farLimit, 2)} × plot)`}. This design: ${m2(gfa)}.`),
    make('osr', 'Open space ratio', openM2 + 1e-6 >= osrRequiredM2, `${fmt(openM2, 0)} m² open`, `≥ ${fmt(input.zone.osrPct)}% of GFA = ${fmt(osrRequiredM2, 0)} m²`, rulesSources.osr, `Open ground at least ${m2(osrRequiredM2)} (OSR ${fmt(input.zone.osrPct)}% of floor area). This design: ${m2(openM2)}.`),
    make('open-space-plot', 'Open space on the plot', openM2 + 1e-6 >= plotOpenRequiredM2, `${fmt((openM2 / plotM2) * 100)}% of plot`, `≥ ${rules.openSpacePlotPct}% of plot = ${fmt(plotOpenRequiredM2, 0)} m²`, rules.openSpace.sources, `Unbuilt plot at least ${m2(plotOpenRequiredM2)} (${rules.openSpacePlotPct}% for a ${type}). This design: ${m2(openM2)}.`),
    make('setbacks', 'Setbacks (every floor inside the envelope)', setbackOk, setbackOk ? 'All floors inside' : `Worst excess ${fmt(worstExcessM2, 2)} m²`, `≤ ${SETBACK_TOLERANCE_M2} m² outside the section at each floor top`, [...rulesSources.frontSetback, ...rulesSources.clearSpace, ...(env.regime === 'highrise' ? rulesSources.highriseSetback : rulesSources.sideStandard)], setbackOk ? 'Every floor is inside the gaps and height envelope.' : `${m2(worstExcessM2)} of a floor sticks out past the gaps.`),
    make('height-vs-road', 'Height vs road', heightOk, heightOk ? `Top ${fmt(draft.heightM)} m under the road slope` : `Floor top ${fmt(heightLimitUsed)} m exceeds the slope by ${fmt(worstHeightDeficitM, 2)} m`, 'top of each floor ≤ 2 × (distance to road + road width) at every footprint vertex', rulesSources.heightVsRoad, heightOk ? `Top ${fmt(draft.heightM)} m, under the road limit (2 × distance to the far side).` : `A floor reaches ${fmt(heightLimitUsed)} m, ${fmt(worstHeightDeficitM, 2)} m over the road limit.`),
    make('regime-class', 'Regime class', regime === env.regime, `${fmt(draft.heightM)} m, ${fmt(gfa, 0)} m² = ${regime}; built in ${env.regime} envelope`, `high-rise if ≥ ${HIGHRISE_MIN_HEIGHT_M} m or ≥ ${EXTRA_LARGE_GFA_M2} m²; GFA ≤ ${fmt(env.maxGfaM2, 0)} m² in this regime`, rulesSources.highriseDefinition, `${fmt(draft.heightM)} m, ${m2(gfa)}: ${regimeLabel(regime)}. High-rise starts at ${HIGHRISE_MIN_HEIGHT_M} m or ${m2(EXTRA_LARGE_GFA_M2)}.`),
    make('parking', 'Parking provided', draft.parkingProvided >= draft.parkingRequired, `${draft.parkingProvided} stalls provided`, `≥ ${draft.parkingRequired} stalls${large ? ' (large building rule applied)' : ''}`, rules.parking.sources, `At least ${fmtN(draft.parkingRequired)} parking spaces${large ? ' (large building)' : ''}. This design: ${fmtN(draft.parkingProvided)}.`),
    make('parking-road', 'Parking access road', draft.parkingProvided < PARKING_NEEDS_ROAD_STALLS || maxRoadM >= PARKING_MIN_ROAD_M, `${draft.parkingProvided} stalls, road ${fmt(maxRoadM)} m`, `≥ ${PARKING_NEEDS_ROAD_STALLS} stalls need a public road ≥ ${PARKING_MIN_ROAD_M} m`, rulesSources.parkingRoad, `${PARKING_NEEDS_ROAD_STALLS}+ spaces need a public road ${PARKING_MIN_ROAD_M} m or wider. This one: ${fmtN(draft.parkingProvided)} spaces, ${fmt(maxRoadM)} m road.`),
    make('road-frontage', 'Road-facing frontage (approximate)', large ? share >= FRONTAGE_MIN_SHARE : null, `${fmt(share * 100)}% of ground perimeter within ${FRONTAGE_DEPTH_M} m of a road edge`, `≥ 1/8 of perimeter; clause threshold not verified, applied to large buildings only`, [bmaFrontage], large ? `Large buildings need 1/8 of their outline within ${FRONTAGE_DEPTH_M} m of a road. This one: ${fmt(share * 100, 0)}% (threshold unconfirmed).` : 'Frontage rule applies to large buildings only.'),
    make('eia', 'EIA screening', null, eiaTriggered ? 'EIA report likely required' : 'Below EIA thresholds', rules.eia.value, rules.eia.sources, eiaTriggered ? `EIA report likely: from ${eiaThreshold}.` : `No EIA report expected below ${eiaThreshold}.`),
    make('large-building', 'Large building', null, large ? `Large building: ${largeReasons.join(', ')}` : 'Not a large building', '≥ 15 m and > 1,000 m², or > 2,000 m² total or on any floor', rulesSources.largeBuilding, large ? `Large building (${largeReasons.join(', ')}): extra parking and fire rules.` : 'Not a large building.'),
  ];
  const sizeGate = useGate(type, gfa - (draft.gfaByUse.parking ?? 0), draft.rooms ?? null, maxRoadM, input.nearStation);
  checks.splice(6, 0, { ...sizeGate, id: 'use-size', label: `${type} size limit in ${asciiDigits(input.zone.code)}` });
  const ordinanceCheck = ordinanceLimitsCheck(input, draft.floors);
  if (ordinanceCheck) checks.push(ordinanceCheck);
  const keepOutCheck = ordinanceKeepOutCheck(a, draft.floors);
  if (keepOutCheck) checks.push(keepOutCheck);
  return checks.filter((c) => !gateIds.has(c.id));
}
