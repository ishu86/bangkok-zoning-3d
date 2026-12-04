import { USE_NAME, USE_PLURAL, gfaCapFor, ordinanceEffects, type OrdinanceEffects } from './ordinance-effects';
import type {
  Analysis,
  BuildingType,
  Check,
  EdgeSetback,
  EnvelopeStage,
  MultiPoly,
  OrdinanceRule,
  Regime,
  RegimeEnvelope,
  Ring,
  RuleValue,
  SiteInput,
  Vec2,
} from './types';
import { capsule, difference, distToSegment, isSelfIntersecting, multiPolyArea, pointInMultiPoly, ringArea } from './geo';
import {
  asciiDigits,
  BUILDING_RULES,
  CONDO_AVG_UNIT_M2,
  CONDO_HAS_UNIT_AT_LEAST_60_M2,
  CONDO_SALEABLE_SHARE,
  CLEAR_SPACE_M,
  EXTRA_LARGE_GFA_M2,
  HIGHRISE_LARGE_ROAD_M,
  HIGHRISE_MIN_FRONTAGE_M,
  HIGHRISE_MIN_HEIGHT_M,
  HIGHRISE_MIN_ROAD_M,
  HIGHRISE_SETBACK_M,
  HIGHRISE_SMALL_ROAD_GFA_CAP_M2,
  MAX_FAR_BONUS_PCT,
  MAX_PLOT_AREA_M2,
  MAX_ROAD_WIDTH_M,
  MIN_EDGE_WARNING_M,
  MIN_PLOT_AREA_M2,
  NARROW_ROAD_WARNING_M,
  PARKING_MIN_ROAD_M,
  PARKING_NEEDS_ROAD_STALLS,
  PERMEABLE_SHARE_OF_OPEN_SPACE,
  STALL_GROSS_AREA_M2,
  STANDARD_MAX_GFA_M2,
  STANDARD_SIDE_SETBACK_M,
  frontSetbackM,
  fmtN,
  maxGfaForUse,
  useGate,
  rulesSources,
} from './rules';

type RoadWidths = Map<number, number>;

const HEIGHT_CAP_EPSILON_M = 1e-9;

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, ''));

const maxRoadWidth = (widths: RoadWidths) => Math.max(...widths.values());

const edgeOf = (plot: Vec2[], i: number): [Vec2, Vec2] => [plot[i], plot[(i + 1) % plot.length]];

const edgeLength = (plot: Vec2[], i: number) => {
  const [a, b] = edgeOf(plot, i);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

function roadWidthsOf(input: SiteInput): RoadWidths {
  const widths: RoadWidths = new Map();
  for (const { edge, widthM } of input.roads) widths.set(edge, Math.max(widths.get(edge) ?? 0, widthM));
  return widths;
}

function validate(input: SiteInput): string[] {
  const { plot, roads } = input;
  const errors: string[] = [];
  if (plot.length < 3) errors.push('Plot needs 3 corners');
  else if (isSelfIntersecting(plot)) errors.push('Plot outline crosses itself');
  else {
    const area = Math.abs(ringArea(plot));
    if (area < MIN_PLOT_AREA_M2) errors.push(`Plot is ${fmt(area)} m². Minimum ${MIN_PLOT_AREA_M2} m².`);
    if (area > MAX_PLOT_AREA_M2) errors.push(`Plot is ${fmt(area)} m². Maximum ${fmtN(MAX_PLOT_AREA_M2)} m².`);
  }
  if (roads.length === 0) errors.push('Select at least one road frontage');
  for (const { edge, widthM } of roads) {
    if (!Number.isInteger(edge) || edge < 0 || edge >= plot.length) errors.push(`Road edge ${edge} does not exist`);
    if (!(widthM > 0) || widthM > MAX_ROAD_WIDTH_M) errors.push(`Road width ${widthM} m: use above 0, up to ${MAX_ROAD_WIDTH_M} m`);
  }
  return errors;
}

const gapsByPlot = new WeakMap<Ring, Map<string, MultiPoly>>();

function gapsFor(plot: Ring, setbacks: EdgeSetback[]): MultiPoly {
  let byKey = gapsByPlot.get(plot);
  if (!byKey) {
    byKey = new Map<string, MultiPoly>();
    gapsByPlot.set(plot, byKey);
  }
  const key = setbacks.map((s) => s.distanceM).join(',');
  const cached = byKey.get(key);
  if (cached) return cached;
  const clips = setbacks
    .filter((s) => s.distanceM > 0)
    .map((s): MultiPoly => [[capsule(plot[s.edge], plot[(s.edge + 1) % plot.length], s.distanceM)]]);
  const gaps = difference([[plot]], ...clips);
  byKey.set(key, gaps);
  return gaps;
}

const clauseText = (rule: OrdinanceRule, clause: string | undefined) => (clause ? `${rule.year}, ${clause}` : rule.year);

const blockedReason = (type: BuildingType, rule: OrdinanceRule) =>
  `${USE_PLURAL[type]} are not allowed here: ${rule.name}, ${rule.site} (${clauseText(rule, rule.clauses.ban)})`;

function buildEnvelope(
  regime: Regime,
  input: SiteInput,
  roadWidths: RoadWidths,
  farGfaM2: number,
  effects: OrdinanceEffects,
): RegimeEnvelope {
  const { plot } = input;
  const highrise = regime === 'highrise';
  const clearOrHighrise = highrise ? HIGHRISE_SETBACK_M : CLEAR_SPACE_M;
  const sideSetback = highrise ? HIGHRISE_SETBACK_M : STANDARD_SIDE_SETBACK_M;

  const setbacks: EdgeSetback[] = plot.map((_, edge) => {
    const widthM = roadWidths.get(edge);
    if (widthM === undefined) {
      return { edge, distanceM: sideSetback, kind: 'side', ruleId: highrise ? 'highrise-setback' : 'side-setback-standard' };
    }
    const front = frontSetbackM(widthM);
    const fallbackRule = highrise ? 'highrise-setback' : 'clear-space';
    return {
      edge,
      distanceM: Math.max(front, clearOrHighrise),
      kind: 'road',
      ruleId: front > clearOrHighrise ? 'front-setback' : fallbackRule,
    };
  });

  const toCapsule = (edge: number, radius: number): MultiPoly => {
    const [a, b] = edgeOf(plot, edge);
    return [[capsule(a, b, radius)]];
  };

  const gaps = gapsFor(plot, setbacks);
  const base = effects.keepOut.length ? difference(gaps, effects.keepOut) : gaps;
  const baseAreaM2 = multiPolyArea(base);

  const widest = Math.max(...roadWidths.values());
  const roadsInPlay = [...roadWidths].filter(([, w]) => input.heightRoadMode === 'nearest' || w === widest);

  const roadLimit = (p: Vec2, top: number) => {
    let h = top;
    for (const [edge, w] of roadsInPlay) {
      const [a, b] = edgeOf(plot, edge);
      h = Math.min(h, 2 * (distToSegment(p, a, b) + w));
    }
    return h;
  };
  const unlimitedStage = (area: MultiPoly): EnvelopeStage => ({
    base: area,
    baseAreaM2: multiPolyArea(area),
    maxHeightM: Infinity,
    heightAt: (p) => (pointInMultiPoly(p, area) ? Infinity : 0),
  });

  const ordinances = input.ordinances ?? [];
  const heightRules = ordinances.filter((r) => r.maxHeightM !== null && r.area.length > 0);
  const wholePlotCap = effects.wholePlotHeightCap;
  const maxHeightM = Math.min(highrise ? Infinity : HIGHRISE_MIN_HEIGHT_M, wholePlotCap.capM + HEIGHT_CAP_EPSILON_M);

  const hasLargeRoadFrontage = [...roadWidths].some(([edge, w]) => w >= HIGHRISE_LARGE_ROAD_M && edgeLength(plot, edge) >= HIGHRISE_MIN_FRONTAGE_M);
  const useCapM2 = maxGfaForUse(input.buildingType, Math.max(...roadWidths.values()), input.nearStation);
  let maxGfaM2 = farGfaM2;
  if (!highrise) maxGfaM2 = Math.min(farGfaM2, STANDARD_MAX_GFA_M2);
  else if (farGfaM2 > HIGHRISE_SMALL_ROAD_GFA_CAP_M2 && !hasLargeRoadFrontage) maxGfaM2 = HIGHRISE_SMALL_ROAD_GFA_CAP_M2;
  maxGfaM2 = Math.min(maxGfaM2, effects.gfaCapM2);

  let allowed = baseAreaM2 > 0;
  let reason = allowed ? undefined : effects.keepOut.length ? 'No buildable area left after the gaps and keep-out zones' : 'No buildable area left after the gaps';
  if (highrise) {
    const qualifies = [...roadWidths].some(([edge, w]) => w >= HIGHRISE_MIN_ROAD_M && edgeLength(plot, edge) >= HIGHRISE_MIN_FRONTAGE_M);
    if (!qualifies) {
      allowed = false;
      reason = `High-rise needs ${HIGHRISE_MIN_FRONTAGE_M} m of frontage on a road ${HIGHRISE_MIN_ROAD_M} m or wider (MR 33 ข้อ 2)`;
    } else if (!input.roadContinuous) {
      allowed = false;
      reason = `High-rise needs the road to stay ${HIGHRISE_MIN_ROAD_M} m or wider until it meets another such road (MR 33 ข้อ 2). Confirm on site, then tick it in road details.`;
    }
  }
  if (highrise && wholePlotCap.rule && wholePlotCap.capM < HIGHRISE_MIN_HEIGHT_M) {
    allowed = false;
    reason = `${wholePlotCap.rule.name}, ${wholePlotCap.rule.site}: max ${fmt(wholePlotCap.capM)} m, under the ${HIGHRISE_MIN_HEIGHT_M} m a high-rise needs.`;
  }
  if (effects.blockedBy) {
    allowed = false;
    reason = blockedReason(input.buildingType, effects.blockedBy);
  }

  const heightAt = (p: Vec2) => {
    if (!pointInMultiPoly(p, base)) return 0;
    let h = roadLimit(p, maxHeightM);
    for (const rule of heightRules) if (pointInMultiPoly(p, rule.area)) h = Math.min(h, rule.maxHeightM as number);
    return h;
  };

  return {
    regime,
    allowed,
    reason,
    setbacks,
    base,
    baseAreaM2,
    maxHeightM,
    maxGfaM2,
    useCapM2,
    sectionAt(z) {
      if (z >= maxHeightM || base.length === 0) return [];
      const clips = roadsInPlay
        .map(([edge, w]) => ({ edge, radius: z / 2 - w }))
        .filter((c) => c.radius > 0)
        .map((c) => toCapsule(c.edge, c.radius));
      const sloped = clips.length ? difference(base, ...clips) : base;
      const capped = heightRules.filter((r) => z > (r.maxHeightM as number) + HEIGHT_CAP_EPSILON_M).map((r) => r.area);
      return capped.length ? difference(sloped, ...capped) : sloped;
    },
    heightAt,
    stage(step) {
      if (step === 'special') return { base, baseAreaM2, maxHeightM, heightAt };
      if (step === 'plot') return unlimitedStage([[plot]]);
      if (step === 'gaps') return unlimitedStage(gaps);
      const roadOnlyTop = highrise ? Infinity : HIGHRISE_MIN_HEIGHT_M;
      return {
        base: gaps,
        baseAreaM2: multiPolyArea(gaps),
        maxHeightM: roadOnlyTop,
        heightAt: (p) => (pointInMultiPoly(p, gaps) ? roadLimit(p, roadOnlyTop) : 0),
      };
    },
  };
}

const EIA_PLAIN_BY_TYPE = {
  condo: 'EIA report likely from 80 units or 4,000 m².',
  hotel: 'EIA report likely from 80 rooms or 4,000 m².',
  office: 'EIA report likely at 23 m tall or 10,000 m².',
} as const;

const PARKING_PLAIN_BY_TYPE = {
  condo: '1 space per 120 m² of floor area, parking floors excluded.',
  hotel: '10 spaces for the first 30 rooms, then 1 per 5 rooms to 100, then 1 per 10.',
  office: '1 space per 60 m² of office area, from 300 m².',
} as const;

function buildRules(input: SiteInput, roadWidths: RoadWidths, farLimit: number, bonusPct: number, plotAreaM2: number, maxGfaM2: number): RuleValue[] {
  const type = BUILDING_RULES[input.buildingType];
  const heightRoadPlain =
    input.heightRoadMode === 'nearest'
      ? 'Nearest road sets it.'
      : 'Widest road sets it.';
  const plainById: Record<string, string> = {
    far: `Up to ${fmt(input.zone.far)} × plot: ${fmtN(input.zone.far * plotAreaM2)} m² here.`,
    'far-bonus': bonusPct > 0
      ? `Bonus +${fmt(bonusPct)}% (max ${MAX_FAR_BONUS_PCT}%): ${fmt(farLimit)} × plot, ${fmtN(maxGfaM2)} m² here.`
      : `No bonus applied. Up to +${MAX_FAR_BONUS_PCT}% possible.`,
    osr: `Open ground at least ${fmt(input.zone.osrPct)}% of floor area: ${fmtN((input.zone.osrPct / 100) * maxGfaM2)} m² at full size.`,
    permeable: 'Half of that open ground must be planted or permeable.',
    'open-space-plot': `Unbuilt plot at least ${type.openSpacePlotPct}% for a ${input.buildingType}: ${fmtN((type.openSpacePlotPct / 100) * plotAreaM2)} m² here.`,
    'clear-space': `Keep ${CLEAR_SPACE_M} m clear along every road edge.`,
    'side-setback-standard': `Keep ${STANDARD_SIDE_SETBACK_M} m clear along side and rear edges.`,
    'highrise-setback': `High-rise: keep ${HIGHRISE_SETBACK_M} m clear all round (also the fire lane).`,
    'height-vs-road': `Height at most 2 × (distance to road + road width). ${heightRoadPlain}`,
    'highrise-threshold': `High-rise starts at ${HIGHRISE_MIN_HEIGHT_M} m.`,
    'highrise-access': `High-rise needs ${HIGHRISE_MIN_FRONTAGE_M} m of frontage on a road ${HIGHRISE_MIN_ROAD_M} m or wider that stays that wide to the next such road.`,
    'extra-large': `Extra-large starts at ${fmtN(EXTRA_LARGE_GFA_M2)} m² and follows high-rise rules.`,
    'far-cap-highrise': 'High-rise floor area at most 10 × plot.',
    'condo-unit-mix': `Assumes units under 60 m², ${CONDO_AVG_UNIT_M2} m² average, ${CONDO_SALEABLE_SHARE * 100}% sellable.`,
    parking: PARKING_PLAIN_BY_TYPE[input.buildingType],
    stall: `${STALL_GROSS_AREA_M2} m² per parking space. ${PARKING_NEEDS_ROAD_STALLS}+ spaces need a public road ${PARKING_MIN_ROAD_M} m or wider.`,
    eia: EIA_PLAIN_BY_TYPE[input.buildingType],
    'large-building': 'Large: over 2,000 m², or over 1,000 m² at 15 m or taller. Extra fire and access rules.',
  };
  const rules: RuleValue[] = [
    { id: 'far', title: 'Floor area ratio', value: `${fmt(input.zone.far)} : 1`, sources: rulesSources.far, status: 'law', appliesTo: 'both' },
    {
      id: 'far-bonus',
      title: 'FAR bonus',
      value: `+${fmt(bonusPct)}% (cap ${MAX_FAR_BONUS_PCT}%) = ${fmt(farLimit)} : 1`,
      sources: rulesSources.bonus,
      status: 'law',
      appliesTo: 'both',
    },
    { id: 'osr', title: 'Open space ratio', value: `≥ ${fmt(input.zone.osrPct)}% of floor area`, sources: rulesSources.osr, status: 'law', appliesTo: 'both' },
    {
      id: 'permeable',
      title: 'Permeable planted share of open space',
      value: `≥ ${PERMEABLE_SHARE_OF_OPEN_SPACE * 100}%`,
      detail: 'Flag only; not modelled in geometry',
      sources: rulesSources.osr,
      status: 'assumption',
      appliesTo: 'both',
    },
    { id: 'open-space-plot', title: 'Open space on the plot', value: type.openSpace.value, detail: type.openSpace.detail, sources: type.openSpace.sources, status: type.openSpace.status, appliesTo: 'both' },
  ];
  for (const [edge, w] of roadWidths) {
    rules.push({
      id: `front-setback-${edge}`,
      title: `Front setback, edge ${edge}`,
      value: `${fmt(frontSetbackM(w))} m from plot edge (road ${fmt(w)} m)`,
      plain: `Keep ${fmt(frontSetbackM(w))} m back from the road edge (${fmt(w)} m road).`,
      sources: rulesSources.frontSetback,
      status: 'law',
      appliesTo: 'both',
    });
  }
  rules.push(
    { id: 'clear-space', title: 'Clear space on road edges', value: `≥ ${CLEAR_SPACE_M} m`, sources: rulesSources.clearSpace, status: 'law', appliesTo: 'standard' },
    {
      id: 'side-setback-standard',
      title: 'Side and rear setback',
      value: `${STANDARD_SIDE_SETBACK_M} m`,
      detail: 'Assumes windows face the boundary (stricter reading).',
      sources: rulesSources.sideStandard,
      status: 'inference',
      appliesTo: 'standard',
    },
    {
      id: 'highrise-setback',
      title: 'High-rise setback and fire lane',
      value: `${HIGHRISE_SETBACK_M} m all round`,
      sources: rulesSources.highriseSetback,
      status: 'law',
      appliesTo: 'highrise',
    },
    {
      id: 'height-vs-road',
      title: 'Height vs road',
      value: 'h ≤ 2 × (distance to road edge + road width)',
      detail: input.heightRoadMode === 'nearest' ? undefined : 'Flagged option.',
      sources: rulesSources.heightVsRoad,
      status: 'law',
      appliesTo: 'both',
    },
    { id: 'highrise-threshold', title: 'High-rise definition', value: `≥ ${HIGHRISE_MIN_HEIGHT_M} m tall`, sources: rulesSources.highriseDefinition, status: 'law', appliesTo: 'both' },
    {
      id: 'highrise-access',
      title: 'High-rise road access',
      value: `Frontage ≥ ${HIGHRISE_MIN_FRONTAGE_M} m on a road ≥ ${HIGHRISE_MIN_ROAD_M} m wide, continuous to another road ≥ ${HIGHRISE_MIN_ROAD_M} m`,
      detail: `Over ${fmtN(HIGHRISE_SMALL_ROAD_GFA_CAP_M2)} m², the road must be ${HIGHRISE_LARGE_ROAD_M} m or wider.`,
      sources: rulesSources.highriseAccess,
      status: 'law',
      appliesTo: 'highrise',
    },
    { id: 'extra-large', title: 'Extra-large building', value: `≥ ${EXTRA_LARGE_GFA_M2} m² floor area`, sources: rulesSources.highriseDefinition, status: 'law', appliesTo: 'both' },
    { id: 'far-cap-highrise', title: 'High-rise FAR cap', value: '10 : 1', sources: rulesSources.farCap, status: 'law', appliesTo: 'highrise' },
    ...(input.buildingType === 'condo'
      ? [
          {
            id: 'condo-unit-mix',
            title: 'Condo unit mix',
            value: `All units under 60 m², average ${CONDO_AVG_UNIT_M2} m² sellable (${CONDO_SALEABLE_SHARE * 100}% of floor area)`,
            detail: CONDO_HAS_UNIT_AT_LEAST_60_M2
              ? '1 per unit applies (some unit ≥ 60 m²)'
              : 'So parking follows 1 per 120 m² (ข้อ 84(16)), not 1 per unit (ข้อ 83(3), 84(3)).',
            sources: type.parking.sources,
            status: 'assumption' as const,
            appliesTo: 'both' as const,
          },
        ]
      : []),
    {
      id: 'parking',
      title: 'Parking',
      value: type.parking.value,
      detail: type.parking.detail,
      sources: type.parking.sources,
      status: type.parking.status,
      appliesTo: 'both',
    },
    {
      id: 'stall',
      title: 'Stall size and gross area',
      value: `2.40 × 5.00 m; ${STALL_GROSS_AREA_M2} m² gross per stall`,
      detail: 'Parking counts toward floor area.',
      sources: rulesSources.stall,
      status: 'inference',
      appliesTo: 'both',
    },
    { id: 'eia', title: 'EIA threshold', value: type.eia.value, detail: type.eia.detail, sources: type.eia.sources, status: type.eia.status, appliesTo: 'both' },
    {
      id: 'large-building',
      title: 'Large building',
      value: '≥ 15 m tall and > 1,000 m², or > 2,000 m² total or on any floor',
      sources: rulesSources.largeBuilding,
      status: 'law',
      appliesTo: 'both',
    },
  );
  return rules.map((r) => ({ ...r, plain: r.plain ?? plainById[r.id] }));
}

const pctOfPlot = (rule: OrdinanceRule, plotAreaM2: number) => Math.max(1, Math.round((multiPolyArea(rule.area) / plotAreaM2) * 100));

function ordinanceSentence(rule: OrdinanceRule, input: SiteInput, effects: OrdinanceEffects, plotAreaM2: number): { text: string; pass: boolean; actual: string; limit: string } {
  const type = input.buildingType;
  const plural = USE_PLURAL[type].toLowerCase();
  const useName = USE_NAME[type];
  const banned = rule.bannedUses.includes(type);
  const parts: string[] = [];
  const limits: string[] = [];
  let pass = true;
  if (rule.maxHeightM !== null) {
    parts.push(`max ${fmt(rule.maxHeightM)} m tall`);
    limits.push(`≤ ${fmt(rule.maxHeightM)} m`);
  }
  if (banned) {
    limits.push(`no ${useName}`);
    if (effects.blockedBy === rule) {
      parts.push(`${plural} not allowed`);
      pass = false;
    } else {
      parts.push(`${plural} not allowed, so the design stays off the area it covers`);
    }
  }
  const cap = gfaCapFor(rule, type);
  if (!banned && Number.isFinite(cap)) {
    limits.push(`≤ ${fmtN(cap)} m² per building`);
    parts.push(
      effects.cappingRules.includes(rule)
        ? `${useName} max ${fmtN(cap)} m² of floor area`
        : `${useName} max ${fmtN(cap)} m² of floor area, so the design stays off the area it covers`,
    );
  }
  const covers = `Covers ${pctOfPlot(rule, plotAreaM2)}% of your plot.`;
  const body = parts.length ? parts.join('; ') : 'no limit applied';
  return { text: `${rule.name}, ${rule.site}: ${body}. ${covers}`, pass, actual: body, limit: limits.join(', ') || 'No limit applied' };
}

function ordinanceGates(input: SiteInput, effects: OrdinanceEffects, plotAreaM2: number): Check[] {
  const rules = (input.ordinances ?? []).filter((r) => r.area.length > 0);
  if (rules.length === 0) {
    return [{
      id: 'ordinance-overlap',
      label: 'Special area rules',
      pass: true,
      actual: 'none',
      limit: 'No overlapping area ordinance',
      sources: [],
      plain: 'No special area here.',
    }];
  }
  const lines = rules.map((rule): Check => {
    const sentence = ordinanceSentence(rule, input, effects, plotAreaM2);
    return {
      id: `ordinance-rule-${rule.id}`,
      label: `${rule.name}, ${rule.site}`,
      pass: sentence.pass,
      actual: sentence.actual,
      limit: sentence.limit,
      sources: rule.sources,
      plain: sentence.text,
    };
  });
  const notes = rules.flatMap((rule) =>
    rule.notes.map(
      (note, i): Check => ({
        id: `ordinance-note-${rule.id}-${i}`,
        label: `${rule.name}: confirm`,
        pass: null,
        actual: note,
        limit: `${rule.name}, ${rule.site}`,
        sources: rule.sources,
        plain: note,
      }),
    ),
  );
  return [...lines, ...notes];
}

function buildGates(input: SiteInput, roadWidths: RoadWidths, standardAllowed: boolean, effects: OrdinanceEffects, plotAreaM2: number): Check[] {
  const { plot, zone } = input;
  const best = [...roadWidths]
    .map(([edge, w]) => ({ w, length: edgeLength(plot, edge) }))
    .sort((a, b) => Number(b.w >= HIGHRISE_MIN_ROAD_M) - Number(a.w >= HIGHRISE_MIN_ROAD_M) || b.length - a.length)[0];
  const accessPass =
    best.w >= HIGHRISE_MIN_ROAD_M && best.length >= HIGHRISE_MIN_FRONTAGE_M && input.roadContinuous;
  const use = { ...useGate(input.buildingType, null, null, maxRoadWidth(roadWidths), input.nearStation), label: `${input.buildingType} allowed in ${asciiDigits(zone.code)}` };
  const banned = effects.blockedBy;
  const useCheck: Check = banned
    ? { ...use, pass: false, actual: blockedReason(input.buildingType, banned), limit: `No ${USE_NAME[input.buildingType]} in ${banned.name}, ${banned.site}`, sources: banned.sources, plain: blockedReason(input.buildingType, banned) }
    : use;
  return [
    useCheck,
    {
      id: 'highrise-access',
      label: 'High-rise road access',
      pass: accessPass || standardAllowed ? (accessPass ? true : null) : false,
      actual: `${fmt(best.length)} m frontage on ${fmt(best.w)} m road, continuous: ${input.roadContinuous ? 'yes' : 'no'}`,
      limit: `≥ ${HIGHRISE_MIN_FRONTAGE_M} m on road ≥ ${HIGHRISE_MIN_ROAD_M} m, continuous`,
      sources: rulesSources.highriseAccess,
      plain: accessPass
        ? `High-rise access OK: ${fmt(best.length)} m of frontage on a ${fmt(best.w)} m road.`
        : `High-rise needs ${HIGHRISE_MIN_FRONTAGE_M} m of frontage on a road ${HIGHRISE_MIN_ROAD_M} m or wider, staying that wide to the next such road. ${standardAllowed ? `Matters only at ${HIGHRISE_MIN_HEIGHT_M} m or taller. Here: ` : 'Here: '}${fmt(best.length)} m on a ${fmt(best.w)} m road${standardAllowed || input.roadContinuous ? '' : ', road does not continue'}.`,
    },
    ...ordinanceGates(input, effects, plotAreaM2),
  ];
}

export function analyse(input: SiteInput): Analysis {
  const { plot } = input;
  const errors = validate(input);
  const plotAreaM2 = plot.length >= 3 ? Math.abs(ringArea(plot)) : 0;
  const bonusPct = Math.min(MAX_FAR_BONUS_PCT, Math.max(0, input.farBonusPct));
  const farLimit = input.zone.far * (1 + bonusPct / 100);
  const maxGfaM2 = farLimit * plotAreaM2;
  const result: Analysis = {
    input,
    ok: errors.length === 0,
    errors,
    warnings: [],
    plotAreaM2,
    farLimit,
    maxGfaM2,
    rules: [],
    gates: [],
    envelopes: [],
    ordinanceKeepOut: [],
    ordinanceGfaCapM2: Infinity,
  };
  if (!result.ok) return result;

  const roadWidths = roadWidthsOf(input);
  for (const [edge, w] of roadWidths) {
    if (w < NARROW_ROAD_WARNING_M) result.warnings.push(`Edge ${edge}: road is only ${fmt(w)} m wide`);
  }
  const shortEdges = plot.map((_, i) => i).filter((i) => edgeLength(plot, i) < MIN_EDGE_WARNING_M);
  if (shortEdges.length) result.warnings.push(`Edges under ${MIN_EDGE_WARNING_M} m: ${shortEdges.join(', ')}`);

  result.rules = buildRules(input, roadWidths, farLimit, bonusPct, plotAreaM2, maxGfaM2);
  const effects = ordinanceEffects(plot, (input.ordinances ?? []).filter((r) => r.area.length > 0), input.buildingType);
  result.ordinanceKeepOut = effects.keepOut;
  result.ordinanceGfaCapM2 = effects.gfaCapM2;
  result.envelopes = (['standard', 'highrise'] as const).map((regime) => buildEnvelope(regime, input, roadWidths, maxGfaM2, effects));
  result.gates = buildGates(input, roadWidths, result.envelopes[0].allowed, effects, plotAreaM2);
  return result;
}
