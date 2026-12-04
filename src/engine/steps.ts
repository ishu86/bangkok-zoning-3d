import { USE_NAME, gfaCapFor, ordinanceEffects } from './ordinance-effects';
import { multiPolyArea } from './geo';
import { fmtN } from './rules';
import type { Analysis, OrdinanceRule, RegimeEnvelope, RuleStep } from './types';

export type StepChoice = RuleStep | 'design';

const hasSpecialArea = (analysis: Analysis) => (analysis.input.ordinances ?? []).some((rule) => rule.area.length > 0);

export const stepChoices = (analysis: Analysis): StepChoice[] => [
  'plot',
  'gaps',
  'height',
  ...(hasSpecialArea(analysis) ? (['special'] as const) : []),
  'design',
];

const metres = (n: number) => String(Math.round(n * 10) / 10);

function distanceRange(distances: number[]): string {
  const low = Math.min(...distances);
  const high = Math.max(...distances);
  return low === high ? metres(low) + ' m' : metres(low) + ' to ' + metres(high) + ' m';
}

function gapsCaption(analysis: Analysis, envelope: RegimeEnvelope): string {
  const kept = analysis.plotAreaM2 - envelope.stage('gaps').baseAreaM2;
  const distances = (kind: 'road' | 'side') => envelope.setbacks.filter((s) => s.kind === kind && s.distanceM > 0).map((s) => s.distanceM);
  const roads = distances('road');
  const sides = distances('side');
  const parts = [
    ...(roads.length ? [distanceRange(roads) + ' road'] : []),
    ...(sides.length ? [distanceRange(sides) + ' neighbours'] : []),
  ];
  return 'Gaps: ' + fmtN(kept) + ' m² kept clear' + (parts.length ? ' (' + parts.join(', ') + ')' : '');
}

function ruleEffect(rule: OrdinanceRule, analysis: Analysis): string {
  const type = analysis.input.buildingType;
  const effects: string[] = [];
  if (rule.maxHeightM !== null) effects.push('caps height at ' + metres(rule.maxHeightM) + ' m');
  if (rule.bannedUses.includes(type)) effects.push('keeps ' + USE_NAME[type] + 's out');
  else if (Number.isFinite(gfaCapFor(rule, type))) effects.push('caps floor area at ' + fmtN(gfaCapFor(rule, type)) + ' m²');
  return rule.name + ', ' + rule.site + ' ' + (effects.join(' and ') || 'adds no limit');
}

function specialCaption(analysis: Analysis): string {
  const rules = (analysis.input.ordinances ?? []).filter((rule) => rule.area.length > 0);
  const { keepOut } = ordinanceEffects(analysis.input.plot, rules, analysis.input.buildingType);
  const shown = rules.slice(0, 2).map((rule) => ruleEffect(rule, analysis));
  const more = rules.length > shown.length ? ' and ' + (rules.length - shown.length) + ' more' : '';
  const keptOut = multiPolyArea(keepOut);
  return 'Special area: ' + shown.join('; ') + more + (keptOut > 0 ? ' (' + fmtN(keptOut) + ' m² kept out)' : '');
}

export function stepCaption(analysis: Analysis, envelope: RegimeEnvelope, step: RuleStep): string {
  if (step === 'plot') return 'Plot: ' + fmtN(analysis.plotAreaM2) + ' m²';
  if (step === 'gaps') return gapsCaption(analysis, envelope);
  if (step === 'height') {
    const top = envelope.stage('height').maxHeightM;
    return 'Height: 2 × distance to the far side of the road' + (Number.isFinite(top) ? ', max ' + metres(top) + ' m' : '');
  }
  return specialCaption(analysis);
}
