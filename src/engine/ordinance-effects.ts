import { difference, multiPolyArea, union } from './geo';
import { MIN_PLOT_AREA_M2 } from './rules';
import type { BuildingType, MultiPoly, OrdinanceRule, Ring } from './types';

const REMNANT_SHARE_OF_PLOT = 0.02;

export const USE_PLURAL: Record<BuildingType, string> = { condo: 'Condos', office: 'Offices', hotel: 'Hotels' };
export const USE_NAME: Record<BuildingType, string> = { condo: 'condo', office: 'office', hotel: 'hotel' };

const ORDINANCE_COVER_TOLERANCE_M2 = 0.01;

export interface OrdinanceEffects {
  wholePlotHeightCap: { capM: number; rule?: OrdinanceRule };
  keepOut: MultiPoly;
  gfaCapM2: number;
  blockedBy: OrdinanceRule | null;
  keepOutRules: OrdinanceRule[];
  cappingRules: OrdinanceRule[];
}

export const gfaCapFor = (rule: OrdinanceRule, type: BuildingType): number =>
  Math.min(rule.maxGfaM2 ?? Infinity, rule.maxGfaByUse?.[type] ?? Infinity);

const hasArea = (rule: OrdinanceRule) => rule.area.length > 0;

function wholePlotHeightCap(subject: MultiPoly, heightRules: OrdinanceRule[]): { capM: number; rule?: OrdinanceRule } {
  const caps = [...new Set(heightRules.map((r) => r.maxHeightM as number))].sort((x, y) => x - y);
  for (const capM of caps) {
    const covering = heightRules.filter((r) => (r.maxHeightM as number) <= capM);
    if (multiPolyArea(difference(subject, ...covering.map((r) => r.area))) < ORDINANCE_COVER_TOLERANCE_M2) {
      return { capM, rule: covering.find((r) => r.maxHeightM === capM) };
    }
  }
  return { capM: Infinity };
}

export function ordinanceEffects(plot: Ring, rules: OrdinanceRule[], type: BuildingType): OrdinanceEffects {
  const plotArea: MultiPoly = [[plot]];
  const minRemnantM2 = Math.max(MIN_PLOT_AREA_M2, REMNANT_SHARE_OF_PLOT * multiPolyArea(plotArea));
  const present = rules.filter(hasArea);
  const banning = present.filter((r) => r.bannedUses.includes(type));
  const banned = banning.length ? union(banning[0].area, ...banning.slice(1).map((r) => r.area)) : [];
  let remnant = banned.length ? difference(plotArea, banned) : plotArea;
  const blocked = multiPolyArea(remnant) < minRemnantM2;
  const largest = (list: OrdinanceRule[]) => list.reduce((best, r) => (multiPolyArea(r.area) > multiPolyArea(best.area) ? r : best));
  const keepOutAreas: MultiPoly[] = banned.length ? [banned] : [];
  const keepOutRules = [...banning];
  const cappingRules: OrdinanceRule[] = [];
  let gfaCapM2 = Infinity;
  if (!blocked) {
    for (const rule of present.filter((r) => Number.isFinite(gfaCapFor(r, type)) && !r.bannedUses.includes(type))) {
      const without = difference(remnant, rule.area);
      if (multiPolyArea(without) < minRemnantM2) {
        gfaCapM2 = Math.min(gfaCapM2, gfaCapFor(rule, type));
        cappingRules.push(rule);
      } else {
        keepOutAreas.push(rule.area);
        keepOutRules.push(rule);
        remnant = without;
      }
    }
  }
  const keepOut = keepOutAreas.length ? union(keepOutAreas[0], ...keepOutAreas.slice(1)) : [];
  const heightRules = present.filter((r) => r.maxHeightM !== null);
  return {
    wholePlotHeightCap: wholePlotHeightCap(keepOut.length ? difference(plotArea, keepOut) : plotArea, heightRules),
    keepOut,
    gfaCapM2,
    blockedBy: blocked && banning.length ? largest(banning) : null,
    keepOutRules,
    cappingRules,
  };
}
