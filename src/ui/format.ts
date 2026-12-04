import type { Design, Source } from '../engine/types';

export const esc = (value: unknown) =>
  String(value)
    .replace(/ย\.๘/g, 'ย.8')
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const m2 = (value: number) => `${Math.round(value).toLocaleString('en-US')}\u00a0m²`;
export const storeys = (design: Design) => design.floors.reduce((top, floor) => Math.max(top, floor.level + 1), 0);
export const m1 = (value: number) => `${value.toFixed(1)}\u00a0m`;

const SHORT_NAMES: [RegExp, string][] = [
  [/Ministerial Regulation (\d+) \(\d+\)/, 'MR $1'],
  [/Bangkok Comprehensive Plan 2013/, 'BKK Plan 2013'],
  [/Bangkok Plan 2013/, 'BKK Plan 2013'],
  [/BMA Building Control Ordinance 2544/, 'BMA Ord. 2544'],
];

export const shortSource = (label: string) => SHORT_NAMES.reduce((text, [pattern, short]) => text.replace(pattern, short), label);

export function splitClause(label: string): { base: string; clause: string } {
  const at = label.search(/\sข้อ/);
  return at < 0 ? { base: label, clause: '' } : { base: label.slice(0, at), clause: label.slice(at + 1) };
}

export const sourceKey = (source: Source) => splitClause(source.label).base;

const SQM_PER_RAI = 1600;
const SQM_PER_NGAN = 400;
const SQM_PER_WAH = 4;

export function raiNganWah(areaM2: number): string {
  const totalWah = Math.round(areaM2 / SQM_PER_WAH);
  const wahPerNgan = SQM_PER_NGAN / SQM_PER_WAH;
  const wahPerRai = SQM_PER_RAI / SQM_PER_WAH;
  const rai = Math.floor(totalWah / wahPerRai);
  const ngan = Math.floor((totalWah % wahPerRai) / wahPerNgan);
  const wah = totalWah % wahPerNgan;
  return rai + '-' + ngan + '-' + wah;
}

const RAI_PATTERN = /^(\d+)\s*[-–]\s*(\d+)\s*[-–]\s*(\d+(?:\.\d+)?)$/;

export function parseArea(text: string): number | null {
  const clean = text.trim().replace(/,/g, '').replace(/\s*(m²|m2|sqm)$/i, '');
  if (clean === '') return null;
  const rai = RAI_PATTERN.exec(clean);
  if (rai) {
    const total = Number(rai[1]) * SQM_PER_RAI + Number(rai[2]) * SQM_PER_NGAN + Number(rai[3]) * SQM_PER_WAH;
    return total > 0 ? total : null;
  }
  const plain = Number(clean);
  return Number.isFinite(plain) && plain > 0 ? plain : null;
}

const CLAUSE_IN_BRACKETS = /\s*\([^()]*ข้อ[^()]*\)/g;

export function plainText(text: string): string {
  return text
    .replace(CLAUSE_IN_BRACKETS, '')
    .replace(/\b(edge) (\d+)/gi, (_, word: string, n: string) => word + ' ' + (Number(n) + 1))
    .replace(/(Edges [^:]*: )(\d+(?:, \d+)*)/, (_, lead: string, list: string) => lead + list.split(', ').map((n) => Number(n) + 1).join(', '))
    .replace(/≥ ?/g, 'at least ')
    .replace(/≤ ?/g, 'at most ')
    .replace(/\bhighrise:/g, 'High-rise:')
    .replace(/\bstandard:/g, 'Standard building:');
}

export const signedPct = (value: number) => Math.round(Math.abs(value) * 100) + '%';

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
export const arabicDigits = (text: string) => text.replace(/[๐-๙]/g, (d) => String(THAI_DIGITS.indexOf(d)));
