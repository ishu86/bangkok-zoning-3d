import type { Analysis, Design } from '../engine/types';
import { m2 } from './format';
import { bestDesign, ordinanceHeightRule } from './results';

const MIN_BONUS_GAIN = 0.01;
const HIGH_RISE_HEIGHT_M = 23;
const FLOOR_SLACK_M = 4;
const HEIGHT_MATCH_M = 0.5;
const AT_CAP = 0.995;

export interface BonusRun {
  analysis: Analysis;
  designs: Design[];
}

function stoppedBy(design: Design, analysis: Analysis): string {
  const envelope = analysis.envelopes.find((e) => e.regime === design.regime);
  if (!envelope) return 'another rule';
  if (design.gfaM2 >= envelope.useCapM2 * AT_CAP) return 'the use size limit';
  if (envelope.maxGfaM2 < analysis.maxGfaM2 - 1 && design.gfaM2 >= envelope.maxGfaM2 * AT_CAP) return 'the high-rise FAR cap';
  const ordinance = ordinanceHeightRule(design, analysis);
  if (ordinance) return 'the ' + ordinance.name + ' height cap';
  if (design.regime === 'standard' && envelope.maxHeightM >= HIGH_RISE_HEIGHT_M - HEIGHT_MATCH_M && design.heightM >= HIGH_RISE_HEIGHT_M - FLOOR_SLACK_M) {
    return 'the ' + HIGH_RISE_HEIGHT_M + ' m non-high-rise limit';
  }
  return 'the road height limit';
}

export function bonusNote(withBonus: BonusRun, baseDesigns: Design[]): string {
  const after = bestDesign(withBonus.designs);
  const before = bestDesign(baseDesigns);
  if (!after || !before) return '';
  const gain = after.gfaM2 - before.gfaM2;
  if (gain >= before.gfaM2 * MIN_BONUS_GAIN) return '+' + m2(gain) + ' (' + Math.round(before.gfaM2).toLocaleString('en-US') + ' → ' + m2(after.gfaM2) + ')';
  return 'No gain: ' + stoppedBy(after, withBonus.analysis) + ' already caps it at ' + m2(before.gfaM2);
}
