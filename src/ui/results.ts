import type { Analysis, BuildingType, Check, Design, FloorUse, RegimeEnvelope, RuleValue, Source, SourceStatus } from '../engine/types';
import type { OrdinanceHit, ZoneLookup } from '../map/zones';
import { arabicDigits, esc, m1, m2, plainText, shortSource, sourceKey, splitClause, storeys } from './format';
import { USE_COLOURS, USE_LABELS } from './palette';
import type { AppState, Tab } from './state';

export interface ResultsView {
  state: AppState;
  lookup: ZoneLookup | null;
  analysis: Analysis | null;
  designs: Design[];
  hasPlot: boolean;
  byType?: Partial<Record<BuildingType, { analysis: Analysis | null; designs: Design[] }>>;
  siteIssues?: { kind: 'error' | 'warn'; text: string }[];
}

export interface BarNote {
  kind: 'error' | 'warn' | 'info';
  text: string;
}

export interface ResultsParts {
  types: HTMLElement;
  summary: HTMLElement;
  hero: HTMLElement;
  barTypes: HTMLElement;
  barShape: HTMLElement;
  barGo: HTMLElement;
  tools: HTMLElement;
  body: HTMLElement;
  report: HTMLElement;
}

export interface ResultsHooks {
  onTab(tab: Tab): void;
  onDesign(id: string): void;
  onRuleHover(ruleId: string | null): void;
  onType(type: BuildingType): void;
}

const TABS: { id: Tab; label: string }[] = [
  { id: 'design', label: 'Areas' },
  { id: 'checks', label: 'Checks' },
  { id: 'rules', label: 'Rules' },
];

const ICONS = {
  pass: '<svg class="ico pass" viewBox="0 0 20 20" aria-label="Pass" role="img"><circle cx="10" cy="10" r="9"/><path d="M5.8 10.4l2.8 2.8 5.6-6" /></svg>',
  fail: '<svg class="ico fail" viewBox="0 0 20 20" aria-label="Fail" role="img"><circle cx="10" cy="10" r="9"/><path d="M7 7l6 6M13 7l-6 6" /></svg>',
  info: '<svg class="ico info" viewBox="0 0 20 20" aria-label="Note" role="img"><circle cx="10" cy="10" r="9"/><path d="M10 9v5M10 6.2v.1" /></svg>',
  warn: '<svg class="ico warn" viewBox="0 0 20 20" aria-hidden="true"><path class="tri" d="M10 2.5l8 14H2z"/><path d="M10 8v4M10 14.2v.1" /></svg>',
};

const STATUS_LABELS: Record<SourceStatus, string> = {
  law: 'Law',
  official: 'Official',
  inference: 'Our reading of the law',
  assumption: 'Assumption',
};

const NAMES: Record<string, [plain: string, technical: string]> = {
  far: ['Floor area allowed', 'FAR'],
  'far-bonus': ['Bonus floor area', 'FAR bonus'],
  'far-cap-highrise': ['High-rise floor area cap', 'FAR cap'],
  osr: ['Open ground', 'OSR'],
  permeable: ['Planted ground that drains', 'permeable share'],
  'open-space-plot': ['Open space on the plot', 'plot open space'],
  'clear-space': ['Clear strip along the road', 'clear space'],
  'side-setback-standard': ['Gap to neighbours', 'side and rear setback'],
  'highrise-setback': ['High-rise gap and fire lane', 'setback'],
  'height-vs-road': ['Height limit from the road', 'height vs road'],
  'highrise-threshold': ['High-rise starts at', 'high-rise definition'],
  'highrise-access': ['High-rise road access', 'road frontage'],
  'extra-large': ['Extra-large building', ''],
  'condo-unit-mix': ['Condo unit mix', ''],
  parking: ['Parking', ''],
  stall: ['Parking space size', 'stall'],
  eia: ['Environmental review', 'EIA threshold'],
  'large-building': ['Large building', ''],
};

const CHECK_NAMES: Record<string, [string, string]> = {
  far: ['Floor area', 'FAR'],
  osr: ['Open ground', 'OSR'],
  'open-space-plot': ['Open space on the plot', ''],
  setbacks: ['Gap to boundary', 'setbacks'],
  'height-vs-road': ['Height limit from the road', ''],
  'regime-class': ['Building class', 'standard or high-rise'],
  'highrise-access': ['High-rise road access', ''],
  parking: ['Parking spaces', ''],
  'parking-road': ['Parking access road', ''],
  'road-frontage': ['Frontage on road', 'approximate'],
  eia: ['Environmental review', 'EIA screening'],
  'large-building': ['Large building', ''],
  'ordinance-overlap': ['Special area rules', ''],
};

const RULE_GROUPS: { title: string; match: (id: string) => boolean }[] = [
  { title: 'Floor area', match: (id) => ['far', 'far-bonus', 'far-cap-highrise', 'osr', 'permeable', 'open-space-plot'].includes(id) },
  { title: 'Gaps', match: (id) => id.startsWith('front-setback') || ['clear-space', 'side-setback-standard', 'highrise-setback'].includes(id) },
  { title: 'Height', match: (id) => ['height-vs-road', 'highrise-threshold', 'extra-large'].includes(id) },
  { title: 'Road', match: (id) => id === 'highrise-access' },
  { title: 'Parking and units', match: (id) => ['parking', 'stall', 'condo-unit-mix'].includes(id) },
];

const ASSUMPTIONS = [
  'The plot edge you draw is the road line. No land is set aside for road widening.',
  'Parking counts toward floor area (FAR): 30 m² per space, ramps included.',
  'Units and rooms are estimates from fixed average sizes.',
  'Neighbour heights: buildings 15 m and taller use Google Open Buildings 2.5D Temporal (2023, CC BY 4.0), estimated from Sentinel-2; towers may read about 25–35% high. Lower buildings use recorded floor counts, else 12 m.',
  'Only zone ย.8 is modelled.',
  'Where a gap depends on height or windows, the stricter gap is used.',
];

const NO_ROAD_ERROR = 'Select at least one road frontage';
const NO_ROAD_PLAIN = 'Pick the road edge on the map.';
const ORDINANCE_CHECK_PREFIX = 'ordinance-';
const ORDINANCE_RULE_PREFIX = 'ordinance-rule-';
const NO_ORDINANCE_CHECK = 'ordinance-overlap';
const FLOOR_AREA_TOLERANCE = 0.995;
const TIE_TOLERANCE_UP = 1.005;
const ORDINANCE_WARNING_PREFIX = 'Zone overlaps height ordinances';
const NO_BONUS_VALUE = /^\+0% \(cap \d+%\)/;
let passesOpen = true;

const trim = (value: number) => String(Number(value.toFixed(2)));

function roundToTotal(values: number[], total: number): number[] {
  const floors = values.map(Math.floor);
  let leftover = total - floors.reduce((s, v) => s + v, 0);
  const byRemainder = values.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r);
  for (const { i } of byRemainder) {
    if (leftover <= 0) break;
    floors[i]++;
    leftover--;
  }
  return floors;
}

const THAI_NUMERAL_GAP = / (?=[๐-๙]|ข้อ)/g;

function mergeSources(sources: Source[]): Source[] {
  const merged = new Map<string, { url?: string; base: string; clauses: string[] }>();
  for (const source of sources) {
    const { base, clause } = splitClause(source.label);
    const key = base + '|' + (source.url ?? '');
    const entry = merged.get(key) ?? { url: source.url, base, clauses: [] };
    if (clause && !entry.clauses.includes(clause)) entry.clauses.push(clause);
    merged.set(key, entry);
  }
  return [...merged.values()].map(({ url, base, clauses }) => ({ label: clauses.length ? base + ' ' + clauses.join(' · ') : base, url }));
}

function sourceLinks(sources: Source[]): string {
  return mergeSources(sources)
    .map((s) => {
      const label = esc(shortSource(s.label).replace(THAI_NUMERAL_GAP, '\u00a0'));
      return s.url ? '<a class="clause" href="' + esc(s.url) + '" target="_blank" rel="noopener">' + label + '</a>' : '<span class="clause">' + label + '</span>';
    })
    .join('');
}

function names(plain: string, technical: string): string {
  return esc(plain) + (technical ? ' <span class="tech">· ' + esc(technical) + '</span>' : '');
}

function isOrdinanceCheck(check: Check): boolean {
  return check.id.startsWith(ORDINANCE_CHECK_PREFIX) && check.id !== NO_ORDINANCE_CHECK;
}

function checkIcon(pass: boolean | null): string {
  return pass === null ? ICONS.info : pass ? ICONS.pass : ICONS.fail;
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function checkRow(check: Check): string {
  const [plainName, technical] = CHECK_NAMES[check.id] ?? [sentence(plainText(check.label)), ''];
  const main = check.plain ? esc(sentence(plainText(check.plain))) : names(plainName, technical);
  return '<li class="check-row">' + checkIcon(check.pass) +
    '<div class="check-body"><div class="check-label">' + main + '</div>' +
    (check.sources.length ? '<div class="clauses">' + sourceLinks(check.sources) + '</div>' : '') + '</div></li>';
}

function banner(kind: 'info' | 'warn' | 'error', html: string): string {
  const icon = kind === 'error' ? ICONS.fail : kind === 'warn' ? ICONS.warn : ICONS.info;
  return '<div class="banner ' + kind + '"' + (kind === 'error' ? ' role="alert"' : '') + '>' + icon + '<div>' + html + '</div></div>';
}

function ordinanceWarning(hits: OrdinanceHit[]): string {
  if (hits.length === 0) return '';
  const items = hits.map((hit) => '<li>' + esc(hit.name) + (hit.url ? ' <a href="' + esc(hit.url) + '" target="_blank" rel="noopener">Gazette</a>' : '') + '</li>').join('');
  return banner('info', '<strong>Special area</strong><ul>' + items + '</ul>');
}

const saysNotAllowed = (reason: string) => /\bnot allowed here\b/i.test(reason);
const notAllowed = (lead: string, reason: string) => (saysNotAllowed(reason) ? '' : lead) + plainText(reason);


const DRAW_PROMPT = 'Draw a plot in the brown ย.8 area.';

function siteBanners(view: ResultsView, showOrdinances: boolean): { html: string; blocked: boolean; notes: BarNote[] } {
  const { lookup, analysis } = view;
  if (!view.hasPlot) return { html: '', blocked: true, notes: [{ kind: 'info', text: DRAW_PROMPT }] };
  const issues = view.siteIssues ?? [];
  const issueTexts = new Set(issues.map((i) => i.text));
  const parts: string[] = [];
  const notes: BarNote[] = [];
  const add = (kind: BarNote['kind'], html: string, text: string) => {
    parts.push(banner(kind, html));
    notes.push({ kind, text });
  };
  for (const issue of issues) add(issue.kind, esc(issue.text), issue.text);
  let blocked = issues.some((i) => i.kind === 'error');
  if (!issues.length) {
    if (!lookup || lookup.kind === 'outside') {
      add('error', '<strong>Outside zone ย.8.</strong> Move the plot onto a ย.8 area.', 'Outside ย.8: move the plot onto a ย.8 area');
      blocked = true;
    } else if (lookup.kind === 'split') {
      add('error', '<strong>Crosses a zone edge</strong> (patch ' + esc(arabicDigits(lookup.subzone)) + '). Move it inside one patch.', 'Crosses a zone edge: move it inside one ย.8 patch');
      blocked = true;
    }
  }
  if (!blocked && analysis) {
    for (const error of analysis.errors) {
      const text = error === NO_ROAD_ERROR ? NO_ROAD_PLAIN : plainText(error);
      if (!issueTexts.has(error)) add('error', esc(text), text);
    }
    for (const warning of analysis.warnings) {
      if (!warning.startsWith(ORDINANCE_WARNING_PREFIX) && !issueTexts.has(warning)) add('warn', esc(plainText(warning)), plainText(warning));
    }
  } else if (!blocked && !analysis) {
    add('info', 'Calculation failed. Reload the page.', 'Calculation failed. Reload the page.');
  }
  if (!blocked && showOrdinances && lookup?.kind === 'ok' && lookup.ordinanceHits.length) {
    parts.push(ordinanceWarning(lookup.ordinanceHits));
    notes.push({ kind: 'info', text: 'Special area rule: ' + lookup.ordinanceHits.map((hit) => hit.name).join(', ') });
  }
  return { html: parts.join(''), blocked, notes };
}

export function bestDesign(designs: Design[]): Design | undefined {
  return designs.filter((d) => d.feasible).reduce<Design | undefined>((best, d) => (!best || d.gfaM2 > best.gfaM2 * TIE_TOLERANCE_UP ? d : best), undefined);
}

export function pickDesign(designs: Design[], selectedId: string | null): Design | undefined {
  return designs.find((d) => d.id === selectedId && d.feasible) ?? bestDesign(designs) ?? designs.find((d) => d.id === selectedId) ?? designs[0];
}

function selectedDesignOf(view: ResultsView): Design | undefined {
  return pickDesign(view.designs, view.state.selectedDesign);
}

const FLOOR_SLACK_M = 4;
const HEIGHT_MATCH_M = 0.5;

export function ordinanceHeightRule(design: Design, analysis: Analysis) {
  const roadWidths = analysis.input.roads.map((r) => r.widthM);
  const roadLimitM = roadWidths.length ? 2 * Math.min(...roadWidths) : Infinity;
  const rule = (analysis.input.ordinances ?? [])
    .filter((r): r is typeof r & { maxHeightM: number } => r.maxHeightM !== null && r.maxHeightM <= roadLimitM)
    .filter((r) => design.heightM >= r.maxHeightM - FLOOR_SLACK_M && design.heightM <= r.maxHeightM + HEIGHT_MATCH_M)
    .sort((a, b) => a.maxHeightM - b.maxHeightM)[0];
  return rule;
}

function ordinanceHeightCap(design: Design, analysis: Analysis): string {
  const rule = ordinanceHeightRule(design, analysis);
  if (!rule) return '';
  const clause = rule.sources[0] ? splitClause(rule.sources[0].label).clause : '';
  return 'Capped by the ' + rule.name + ', ' + rule.site + ': max ' + trim(rule.maxHeightM) + ' m' + (clause ? ' (' + clause + ')' : '');
}

function limitedBy(design: Design, analysis: Analysis): { main: string; extra: string[]; chip: string } {
  const extra: string[] = [];
  const envelope = analysis.envelopes.find((e) => e.regime === design.regime);
  const highrise = analysis.envelopes.find((e) => e.regime === 'highrise');
  if (design.regime === 'standard' && highrise && !highrise.allowed) {
    extra.push(notAllowed('High-rise not allowed here. ', highrise.reason ?? 'Conditions not met.'));
  }
  if (!envelope) return { main: '', extra, chip: '' };
  if (design.gfaM2 >= envelope.maxGfaM2 * FLOOR_AREA_TOLERANCE) {
    const capped = envelope.maxGfaM2 < analysis.maxGfaM2 - 1;
    const ratio = capped ? trim(envelope.maxGfaM2 / analysis.plotAreaM2) : trim(analysis.farLimit);
    return {
      main: capped ? 'Capped by the high-rise area limit: ' + ratio + ' × plot' : 'Capped by FAR ' + ratio + ' (' + ratio + ' × plot)',
      extra,
      chip: capped ? 'Capped by high-rise FAR ' + ratio : 'Capped by FAR ' + ratio,
    };
  }
  if (design.gfaM2 >= envelope.useCapM2 * FLOOR_AREA_TOLERANCE) {
    return { main: 'Capped by the size limit for this use on this road', extra, chip: 'Capped by use size limit' };
  }
  const ordinance = ordinanceHeightCap(design, analysis);
  if (ordinance) return { main: ordinance, extra, chip: 'Capped by ' + (ordinanceHeightRule(design, analysis)?.name ?? 'special area') + ' height' };
  return { main: 'Capped by road height: 2 × (distance to road + road width)', extra, chip: 'Capped by road height' };
}

const shapeLetter = (designs: Design[], design: Design) => String.fromCharCode(65 + Math.max(0, designs.indexOf(design)));

function whyLines(design: Design, view: ResultsView): { main: string; extra: string[]; chip: string } {
  const why = view.analysis ? limitedBy(design, view.analysis) : { main: '', extra: [], chip: '' };
  const best = bestDesign(view.designs);
  if (best && best !== design && best.gfaM2 > design.gfaM2 * TIE_TOLERANCE_UP) {
    why.extra.unshift('Shape ' + shapeLetter(view.designs, best) + ' fits ' + m2(best.gfaM2) + '.');
  }
  return why;
}

function countText(design: Design): string {
  if (design.units) return '~' + design.units.toLocaleString('en-US') + ' units';
  if (design.rooms) return '~' + design.rooms.toLocaleString('en-US') + ' rooms';
  return '';
}

function summaryLine(design: Design, type: BuildingType): string {
  const floors = storeys(design);
  const group = (spans: string[]) => '<span class="sum-group">' + spans.filter(Boolean).join('<i>·</i>') + '</span>';
  const identity = group([
    '<span class="sum-type">' + TYPE_LABELS[type] + '</span>',
    '<span class="sum-area"><b>' + Math.round(design.gfaM2).toLocaleString('en-US') + ' m²</b> floor area</span>',
  ]);
  const size = group([
    '<span><b>' + Math.round(design.heightM) + ' m</b></span>',
    '<span><b>' + floors + '</b>' + (floors === 1 ? ' floor' : ' floors') + '</span>',
    countText(design) ? '<span>' + countText(design) + '</span>' : '',
  ]);
  return '<p class="sum">' + identity + '<i class="sum-sep">·</i>' + size + '</p>';
}

function heroHtml(design: Design, type: BuildingType, capped: string): string {
  const floors = storeys(design);
  const size = ['<b>' + Math.round(design.heightM) + ' m</b>', '<b>' + floors + '</b>' + (floors === 1 ? ' floor' : ' floors'), countText(design)].filter(Boolean).join('<i>·</i>');
  return '<p class="hero-type">' + TYPE_LABELS[type] + '</p>' +
    '<p class="hero-area"><b>' + Math.round(design.gfaM2).toLocaleString('en-US') + ' m²</b> floor area</p>' +
    '<p class="hero-size">' + size + '</p>' +
    (capped ? '<p class="hero-cap">' + esc(capped) + '</p>' : '');
}

function designSwitch(view: ResultsView, selected: Design): string {
  const areas = new Set(view.designs.filter((d) => d.feasible).map((d) => Math.round(d.gfaM2)));
  const sameArea = areas.size <= 1;
  const cards = view.designs
    .map((d, i) => '<button type="button" aria-pressed="' + (d === selected) + '" data-design="' + esc(d.id) + '" class="design-card' + (d === selected ? ' active' : '') + (d.feasible ? '' : ' unfit') + '">' +
      '<span class="design-name">' + String.fromCharCode(65 + i) + ' · ' + esc(d.name) + '</span>' +
      '<span class="design-meta">' + (d.feasible ? Math.round(d.heightM) + ' m' + (sameArea ? '' : ' · ' + m2(d.gfaM2)) : 'Does not fit') + '</span></button>')
    .join('');
  return '<div class="design-switch"><span class="switch-label">Shape</span><div class="designs" role="group" aria-label="Building shapes for this plot">' + cards + '</div></div>';
}

function withTip(button: string, id: string, tip: string): string {
  return '<span class="rel">' + button.replace('<button ', '<button aria-describedby="' + id + '" ') + '<span class="tip" role="tooltip" id="' + id + '">' + tip + '</span></span>';
}

function barTypeButton(type: BuildingType, outcome: TypeOutcome, active: boolean, why: string): string {
  const number = outcome.kind === 'ok' ? Math.round(outcome.design.gfaM2).toLocaleString('en-US') + ' <small>m²</small>' : outcome.kind === 'blocked' ? (saysNotAllowed(outcome.reason) ? 'Not allowed' : 'Does not fit') : 'Working…';
  const tip = active && why ? ' title="' + esc(why) + '"' : '';
  const button = '<button type="button" class="type' + (active ? ' active' : '') + (outcome.kind === 'blocked' ? ' blocked' : '') + '" aria-pressed="' + active + '" data-type="' + type + '"' + tip + '><span class="l">' + TYPE_LABELS[type] + '</span><span class="n">' + number + '</span></button>';
  return tip ? withTip(button, 'type-why', esc(why)) : button;
}

function barShape(view: ResultsView, selected: Design): string {
  const buttons = view.designs.map((d, i) => {
    if (!d.feasible) {
      const button = '<button type="button" class="shape" aria-disabled="true">' + esc(d.name) + '</button>';
      return withTip(button, 'shape-why-' + i, esc(plainText(d.note ?? 'Does not fit')));
    }
    return '<button type="button" class="shape" aria-pressed="' + (d === selected) + '" data-design="' + esc(d.id) + '">' + esc(d.name) + '</button>';
  });
  return '<div class="seg-group" role="group" aria-label="Building shape">' + buttons.join('') + '</div>';
}

function barFacts(design: Design): string {
  if (!design.feasible) return '';
  const floors = storeys(design);
  const count = countText(design).replace(/^~/, '');
  const parts = ['<span><b>' + floors + '</b>' + (floors === 1 ? ' floor' : ' floors') + '</span>', '<span><b>' + Math.round(design.heightM) + ' m</b></span>', count ? '<span>~' + count + '</span>' : ''];
  return '<p class="facts-line">' + parts.filter(Boolean).join('') + '</p>';
}

function uniqueChecks(view: ResultsView): Check[] {
  const seen = new Set<string>();
  return [...(view.analysis?.gates ?? []), ...(selectedDesignOf(view)?.checks ?? [])].filter((check) => {
    const key = check.plain ?? check.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function checksToConfirm(view: ResultsView): number {
  return uniqueChecks(view).filter((c) => c.pass !== true && !isOrdinanceCheck(c)).length;
}

function barGo(count: number): string {
  return 'Rules and checks' + (count ? ' <span class="badge">' + count + '</span>' : '') + '<span class="arrow" aria-hidden="true">›</span>';
}

function designNote(view: ResultsView, selected: Design): string {
  const requested = view.designs.find((d) => d.id === view.state.selectedDesign && !d.feasible);
  return requested?.note && selected.feasible ? banner('info', esc(plainText(requested.note))).replace('class="banner info"', 'class="banner info design-note"') : '';
}

function breakdown(design: Design): string {
  if (!design.feasible) return '';
  const entries = (Object.entries(design.gfaByUse) as [FloorUse, number][]).filter(([, area]) => area > 0);
  const raw = entries.reduce((sum, [, area]) => sum + area, 0) || 1;
  const total = Math.round(design.gfaM2);
  const areas = roundToTotal(entries.map(([, area]) => (area / raw) * total), total);
  const shares = roundToTotal(entries.map(([, area]) => (area / raw) * 100), 100);
  const bar = entries
    .map(([use, area]) => '<span style="width:' + ((area / raw) * 100).toFixed(2) + '%;background:' + USE_COLOURS[use] + '" title="' + USE_LABELS[use] + ' ' + m2(area) + '"></span>')
    .join('');
  const rows = entries
    .map(([use], i) => '<tr><td><i class="sw sw-box" style="background:' + USE_COLOURS[use] + '"></i>' + USE_LABELS[use] + '</td><td class="num">' + m2(areas[i]) + '</td><td class="num muted">' + shares[i] + '%</td></tr>')
    .join('');
  const parkingShort = design.parkingRequired - design.parkingProvided;
  const parking = design.parkingProvided + ' of ' + design.parkingRequired + ' needed';
  const facts = '<dl class="facts">' +
    '<dt>Footprint</dt><dd>' + m2(design.footprintM2) + '</dd>' +
    '<dt>Open space</dt><dd>' + m2(design.openSpaceM2) + '</dd>' +
    '<dt>Parking</dt><dd class="' + (parkingShort > 0 ? 'bad' : '') + '">' + parking + '</dd></dl>';
  const note = design.note ? '<p class="note">' + esc(plainText(design.note)) + '</p>' : '';
  return '<h3>Floor area by use</h3><div class="stack" aria-hidden="true">' + bar + '</div><table class="uses"><tbody>' + rows + '</tbody></table>' + facts + note;
}

function designTab(view: ResultsView): string {
  const selected = selectedDesignOf(view);
  if (!selected) return '<p class="muted pad">Working…</p>';
  return breakdown(selected);
}

function checkGroup(title: string, checks: Check[], extraClass = '', row: (check: Check) => string = checkRow): string {
  if (checks.length === 0) return '';
  return '<h3 class="group-title ' + extraClass + '">' + title + ' <span class="count">' + checks.length + '</span></h3><ul class="checks">' + checks.map(row).join('') + '</ul>';
}

function specialAreaRow(check: Check): string {
  const text = check.plain ?? check.label;
  const gazette = check.sources.find((s) => s.url);
  return '<li class="check-row">' + checkIcon(check.pass) + '<div class="check-body"><div class="check-label">' + esc(sentence(plainText(text))) + '</div>' +
    (gazette ? '<div class="clauses"><a class="clause" href="' + esc(gazette.url!) + '" target="_blank" rel="noopener">Gazette</a></div>' : '') + '</div></li>';
}

function specialAreaGroup(checks: Check[]): string {
  const shown = checks.filter((c) => c.pass !== false);
  if (shown.length === 0) return '';
  const ruleCount = checks.filter((c) => c.id.startsWith(ORDINANCE_RULE_PREFIX)).length;
  return '<h3 class="group-title">Special area <span class="count">' + (ruleCount || shown.length) + '</span></h3><ul class="checks">' + shown.map(specialAreaRow).join('') + '</ul>';
}

function checksTab(view: ResultsView): string {
  const { analysis } = view;
  const selected = selectedDesignOf(view);
  const all = [...(analysis?.gates ?? []), ...(selected?.checks ?? [])];
  if (all.length === 0) return '<p class="muted pad">Nothing to check yet.</p>';
  const special = all.filter(isOrdinanceCheck);
  const regular = all.filter((c) => !isOrdinanceCheck(c));
  const failing = all.filter((c) => c.pass === false);
  const onSite = regular.filter((c) => c.pass === null);
  const passing = regular.filter((c) => c.pass === true);
  const clear = failing.length === 0 ? '<p class="all-clear">' + ICONS.pass + 'Nothing to fix.</p>' : '';
  const passes = passing.length
    ? '<details class="passes" data-passes' + (passesOpen ? ' open' : '') + '><summary>Passes <span class="count">' + passing.length + '</span></summary><ul class="checks">' + passing.map(checkRow).join('') + '</ul></details>'
    : '';
  return clear + checkGroup('To fix', failing, 'bad', (c) => (isOrdinanceCheck(c) ? specialAreaRow(c) : checkRow(c))) + specialAreaGroup(special) + checkGroup('Confirm with the authority', onSite) + passes;
}

function ruleRow(rule: RuleValue): string {
  const key = rule.id.startsWith('front-setback') ? 'front-setback' : rule.id;
  const [plainName, technical] = key === 'front-setback' ? ['Gap to the road', 'setback'] : NAMES[key] ?? [rule.title, ''];
  const regime = rule.appliesTo === 'both' ? '' : '<span class="tag">' + (rule.appliesTo === 'highrise' ? 'High-rise' : 'Standard') + '</span>';
  const status = rule.status === 'law' || rule.status === 'official' ? '' : '<span class="status ' + rule.status + '">' + STATUS_LABELS[rule.status] + '</span>';
  const lead = esc(rule.plain ? sentence(plainText(rule.plain)) : plainName);
  const value = rule.plain || NO_BONUS_VALUE.test(rule.value) ? '' : '<div class="rule-value">' + esc(plainText(rule.value)) + '</div>';
  return '<li class="rule" tabindex="0" data-rule="' + esc(rule.id) + '"><div class="rule-title">' + lead + regime + '</div>' + value +
    (rule.detail ? '<div class="rule-detail">' + esc(plainText(rule.detail)) + '</div>' : '') +
    '<div class="clauses">' + (technical ? '<span class="tech">' + esc(technical) + '</span>' : '') + status + sourceLinks(rule.sources) + '</div></li>';
}

function gapsText(envelope: RegimeEnvelope): string {
  const groups = new Map<string, { kind: string; distanceM: number; edges: number[] }>();
  for (const s of envelope.setbacks) {
    const key = s.kind + '|' + s.distanceM;
    const group = groups.get(key) ?? { kind: s.kind, distanceM: s.distanceM, edges: [] };
    group.edges.push(s.edge + 1);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => (g.edges.length > 1 ? 'edges ' : 'edge ') + g.edges.join(', ') + (g.kind === 'road' ? ' (road)' : '') + ' ' + m1(g.distanceM))
    .join(' · ');
}

function envelopeBlock(envelope: RegimeEnvelope): string {
  const title = envelope.regime === 'standard' ? 'Standard building' : 'High-rise or extra-large';
  const sub = envelope.regime === 'standard' ? 'under 23 m and 10,000 m²' : '23 m or 10,000 m² and up';
  const head = '<div class="rule-title">' + esc(title) + ' <span class="tech">· ' + sub + '</span></div>';
  if (!envelope.allowed) return '<li class="rule">' + head + '<div class="rule-detail">' + esc(notAllowed('Not allowed. ', envelope.reason ?? 'No reason given.')) + '</div></li>';
  const gaps = gapsText(envelope);
  return '<li class="rule">' + head +
    '<div class="rule-value">' + m2(envelope.baseAreaM2) + ' footprint · ' + (Number.isFinite(envelope.maxHeightM) ? 'up to ' + m1(envelope.maxHeightM) : 'height set by road') + ' · max ' + m2(envelope.maxGfaM2) + '</div>' +
    (gaps ? '<div class="rule-detail">Gaps: ' + esc(gaps) + '</div>' : '') + '</li>';
}

type TypeOutcome =
  | { kind: 'ok'; design: Design; analysis: Analysis }
  | { kind: 'blocked'; reason: string }
  | { kind: 'waiting'; text: string };

const TYPE_LABELS: Record<BuildingType, string> = { condo: 'Condo', office: 'Office', hotel: 'Hotel' };

function outcomeOf(entry: { analysis: Analysis | null; designs: Design[] }): TypeOutcome {
  const { analysis, designs } = entry;
  if (!analysis) return { kind: 'waiting', text: 'Working…' };
  if (!analysis.ok) {
    const error = analysis.errors[0];
    return { kind: 'waiting', text: error === undefined || error === NO_ROAD_ERROR ? NO_ROAD_PLAIN : error };
  }
  const best = bestDesign(designs);
  if (best) return { kind: 'ok', design: best, analysis };
  if (designs.length === 0) return { kind: 'waiting', text: 'Working…' };
  const envelopeReasons = analysis.envelopes.filter((e) => !e.allowed && e.reason).map((e) => e.reason!);
  const noteReasons = designs.map((d) => d.note).filter((n): n is string => !!n);
  const reason = [...new Set(envelopeReasons.length === analysis.envelopes.length ? envelopeReasons : noteReasons.length ? noteReasons : envelopeReasons)][0];
  return { kind: 'blocked', reason: reason ?? 'Nothing fits this plot.' };
}

function typeButton(type: BuildingType, outcome: TypeOutcome, active: boolean): string {
  const value = outcome.kind === 'ok' ? m2(outcome.design.gfaM2) : outcome.kind === 'blocked' ? (saysNotAllowed(outcome.reason) ? 'Not allowed' : 'Does not fit') : 'Working…';
  return '<button type="button" class="type-btn' + (active ? ' active' : '') + (outcome.kind === 'blocked' ? ' blocked' : '') + '" aria-pressed="' + active + '" data-type="' + type + '"><b>' + TYPE_LABELS[type] + '</b><small>' + value + '</small></button>';
}

function sharedBlockReason(outcomes: [BuildingType, TypeOutcome][]): string {
  const blocked = outcomes.filter(([, outcome]) => outcome.kind === 'blocked');
  const reasons = new Set(blocked.map(([, outcome]) => plainText((outcome as { reason: string }).reason)));
  return blocked.length > 1 && reasons.size === 1 ? [...reasons][0] : '';
}

function blockedNotes(view: ResultsView, outcomes: [BuildingType, TypeOutcome][]): string {
  const shared = sharedBlockReason(outcomes);
  if (shared) {
    const all = outcomes.every(([, outcome]) => outcome.kind === 'blocked');
    const who = outcomes.filter(([, outcome]) => outcome.kind === 'blocked').map(([type]) => TYPE_LABELS[type]).join(' and ');
    return '<p class="type-notes">' + (all ? '' : '<strong>' + who + '</strong> ') + esc(shared) + '</p>';
  }
  const lines = outcomes
    .filter(([type, outcome]) => outcome.kind === 'blocked' && type !== view.state.buildingType)
    .map(([type, outcome]) => {
      const reason = (outcome as { reason: string }).reason;
      return '<li>' + (saysNotAllowed(reason) ? esc(plainText(reason)) : '<strong>' + TYPE_LABELS[type] + '</strong> ' + esc(plainText(reason))) + '</li>';
    });
  return lines.length ? '<ul class="type-notes">' + lines.join('') + '</ul>' : '';
}

function outcomesOf(view: ResultsView): [BuildingType, TypeOutcome][] {
  const entries = view.byType ?? { [view.state.buildingType]: { analysis: view.analysis, designs: view.designs } };
  return (Object.keys(TYPE_LABELS) as BuildingType[])
    .filter((type) => entries[type])
    .map((type): [BuildingType, TypeOutcome] => [type, outcomeOf(entries[type]!)]);
}

const USE_PLURALS: Record<BuildingType, string> = { condo: 'condos', office: 'offices', hotel: 'hotels' };

function barredEverywhere(view: ResultsView): string {
  const types = Object.keys(TYPE_LABELS) as BuildingType[];
  const bans = types.map((type) => {
    const analysis = view.byType?.[type]?.analysis;
    const check = analysis?.gates.find((c) => c.id.startsWith(ORDINANCE_RULE_PREFIX) && c.pass === false);
    return check && analysis ? { check, analysis } : null;
  });
  if (bans.some((ban) => !ban) || new Set(bans.map((ban) => ban!.check.id)).size !== 1) return '';
  const { check, analysis } = bans[0]!;
  const rule = (analysis.input.ordinances ?? []).find((r) => ORDINANCE_RULE_PREFIX + r.id === check.id);
  const height = rule?.maxHeightM != null ? '; buildings there can be at most ' + trim(rule.maxHeightM) + ' m tall' : '';
  const uses = types.map((type) => USE_PLURALS[type]);
  const citation = check.sources.find((s) => s.url) ?? check.sources[0];
  return banner('error', '<strong>Nothing on the list can be built here.</strong> The ' + esc(check.label) + ' bars ' + uses.slice(0, -1).join(', ') + ' and ' + uses[uses.length - 1] + esc(height) + '.' +
    (citation ? '<div class="clauses">' + sourceLinks([citation]) + '</div>' : ''));
}

function currentBlocked(view: ResultsView, outcomes: [BuildingType, TypeOutcome][]): string {
  const outcome = outcomes.find(([type]) => type === view.state.buildingType)?.[1];
  if (outcome?.kind !== 'blocked' || sharedBlockReason(outcomes)) return '';
  const lead = '<strong>' + TYPE_LABELS[view.state.buildingType] + ' does not fit.</strong> ';
  return saysNotAllowed(outcome.reason) ? banner('error', '<strong>' + esc(plainText(outcome.reason)) + '</strong>') : banner('info', lead + esc(plainText(outcome.reason)));
}

function rulesTab(analysis: Analysis | null): string {
  if (!analysis) return '<p class="muted pad">No analysis yet.</p>';
  const grouped = RULE_GROUPS.map((g) => ({ title: g.title, rules: analysis.rules.filter((r) => g.match(r.id)), extra: '' }));
  const known = analysis.rules.filter((r) => !RULE_GROUPS.some((g) => g.match(r.id)));
  grouped.push({ title: 'Other rules', rules: known, extra: '' });
  grouped[1].extra = analysis.envelopes.map(envelopeBlock).join('');
  return grouped
    .filter((g) => g.rules.length > 0 || g.extra)
    .map((g) => '<h3>' + g.title + '</h3><ul class="rules">' + g.rules.map(ruleRow).join('') + g.extra + '</ul>')
    .join('');
}

function sourcesBody(view: ResultsView): string {
  const { analysis } = view;
  const all: Source[] = [
    ...(analysis?.rules.flatMap((r) => r.sources) ?? []),
    ...(analysis?.gates.flatMap((c) => c.sources) ?? []),
    ...view.designs.flatMap((d) => d.checks.flatMap((c) => c.sources)),
  ];
  const grouped = new Map<string, { url?: string; clauses: Set<string> }>();
  for (const source of all) {
    const key = sourceKey(source);
    const entry = grouped.get(key) ?? { url: source.url, clauses: new Set<string>() };
    entry.url ??= source.url;
    const { clause } = splitClause(source.label);
    if (clause) entry.clauses.add(clause);
    grouped.set(key, entry);
  }
  const sources = [...grouped]
    .map(([label, entry]) => '<li>' + (entry.url ? '<a href="' + esc(entry.url) + '" target="_blank" rel="noopener">' + esc(label) + '</a>' : esc(label)) +
      (entry.clauses.size ? '<span class="muted block">' + [...entry.clauses].map(esc).join(' · ') + '</span>' : '') + '</li>')
    .join('');
  const inferred = (analysis?.rules ?? [])
    .filter((r) => r.status === 'inference' || r.status === 'assumption')
    .map((r) => '<li>' + esc(plainText(r.title)) + ': ' + esc(plainText(r.value)) + ' <span class="status ' + r.status + '">' + STATUS_LABELS[r.status] + '</span></li>')
    .join('');
  return '<h3>Assumptions</h3><ul class="plain">' + ASSUMPTIONS.map((a) => '<li>' + esc(a) + '</li>').join('') + inferred + '</ul>' +
    '<h3>Sources</h3><ul class="plain">' + (sources || '<li class="muted">Nothing yet.</li>') + '</ul>' +
    '<h3>Map credits</h3><p class="muted">© Overture Maps Foundation | Building heights: Google Open Buildings 2.5D Temporal (2023), CC BY 4.0; contains Copernicus Sentinel-2 data | OpenFreeMap © OpenMapTiles Data from OpenStreetMap</p>';
}

function footer(view: ResultsView): string {
  const zone = view.lookup && view.lookup.kind === 'ok' ? '<span class="muted nowrap">Zone ' + esc(arabicDigits(view.lookup.zone.subzone)) + '</span>' : '';
  return '<footer class="result-footer">' + zone + '<button type="button" class="link" data-sources>Sources and assumptions</button></footer>';
}

function createSourcesDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'sources-dialog';
  dialog.setAttribute('aria-labelledby', 'sources-title');
  dialog.innerHTML = '<div class="dialog-head"><h2 id="sources-title">Sources and assumptions</h2><button type="button" class="link" data-close>Close</button></div><div class="dialog-body"></div>';
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || (e.target as HTMLElement).closest('[data-close]')) dialog.close();
  });
  document.body.append(dialog);
  return dialog;
}

const FOCUS_KEYS = ['data-tab', 'data-design', 'data-type', 'data-sources'];

function allChecks(view: ResultsView): string {
  const all = uniqueChecks(view);
  return all.length ? '<ul class="checks">' + all.map((c) => (isOrdinanceCheck(c) ? specialAreaRow(c) : checkRow(c))).join('') + '</ul>' : '<p>Nothing to check.</p>';
}

function reportHtml(view: ResultsView): string {
  const { analysis, state } = view;
  const design = selectedDesignOf(view);
  if (!view.hasPlot || !analysis?.ok || !design) return '';
  const roads = Object.entries(state.roadWidths).map(([edge, width]) => 'Edge ' + (Number(edge) + 1) + ': ' + width + ' m').join(', ');
  const zone = view.lookup?.kind === 'ok' ? arabicDigits(view.lookup.zone.subzone) : 'ย.8';
  const inputs: [string, string][] = [
    ['Plot area', m2(analysis.plotAreaM2)],
    ['Title deed area', state.deedAreaM2 === null ? 'Not given' : m2(state.deedAreaM2)],
    ['Zone', zone],
    ['Road width', roads || 'No road picked'],
    ['Bonus floor area', state.farBonusPct + '%'],
    ['Road that sets height', state.heightRoadMode === 'nearest' ? 'Nearest road' : 'Widest road'],
    ['Road stays 10 m or wider', state.roadContinuous ? 'Yes' : 'No'],
    ['Mass-transit station within 500 m', state.nearStation ? 'Yes' : 'No'],
  ];
  const types = outcomesOf(view)
    .map(([type, outcome]) => '<tr><td>' + TYPE_LABELS[type] + '</td><td class="num">' + (outcome.kind === 'ok' ? m2(outcome.design.gfaM2) + ' · ' + Math.round(outcome.design.heightM) + ' m · ' + storeys(outcome.design) + ' floors' : outcome.kind === 'blocked' ? 'Does not fit' : '') + '</td></tr>')
    .join('');
  return '<h1>Plot envelope report</h1><p class="report-date">' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '</p>' +
    summaryLine(design, state.buildingType) + '<p>' + esc(limitedBy(design, analysis).main) + '</p>' +
    '<h2>Inputs</h2><dl class="facts">' + inputs.map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>' +
    '<h2>What fits on this plot</h2><table class="uses">' + types + '</table>' +
    '<h2>Checks</h2>' + allChecks(view) +
    '<h2>Sources</h2>' + sourcesBody(view).replace(/<h3>Map credits<\/h3>.*$/, '');
}

function pickNote(notes: BarNote[]): BarNote | null {
  return (['error', 'warn', 'info'] as const).map((kind) => notes.find((n) => n.kind === kind)).find(Boolean) ?? null;
}

export function mountResults(parts: ResultsParts, hooks: ResultsHooks): (view: ResultsView) => void {
  const dialog = createSourcesDialog();
  const dialogBody = dialog.querySelector<HTMLElement>('.dialog-body')!;
  const painted = new WeakMap<HTMLElement, string>();
  let pendingTab: string | null = null;
  let latest: ResultsView | null = null;

  const onClick = (e: Event) => {
    const target = e.target as HTMLElement;
    const tab = target.closest<HTMLElement>('[data-tab]');
    if (tab) hooks.onTab(tab.dataset.tab as Tab);
    const card = target.closest<HTMLElement>('[data-design]');
    if (card) hooks.onDesign(card.dataset.design!);
    const typeButton = target.closest<HTMLElement>('[data-type]');
    if (typeButton) hooks.onType(typeButton.dataset.type as BuildingType);
    if (target.closest('[data-sources]')) dialog.showModal();
  };
  const onKeydown = (e: KeyboardEvent) => {
    const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
    if (!tab || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    const at = TABS.findIndex((t) => t.id === tab.dataset.tab);
    const next = TABS[(at + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    pendingTab = next.id;
    hooks.onTab(next.id);
    e.preventDefault();
  };
  const hover = (e: Event) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-rule]');
    hooks.onRuleHover(row ? row.dataset.rule! : null);
  };
  for (const el of [parts.types, parts.barTypes, parts.barShape]) el.addEventListener('click', onClick);
  for (const el of [parts.types, parts.tools, parts.body]) {
    el.addEventListener('click', onClick);
    el.addEventListener('keydown', onKeydown);
  }
  parts.body.addEventListener('toggle', (e) => {
    const details = e.target as HTMLElement;
    if (details.hasAttribute('data-passes')) passesOpen = (details as HTMLDetailsElement).open;
  }, true);
  parts.body.addEventListener('mouseover', hover);
  parts.body.addEventListener('focusin', hover);
  parts.body.addEventListener('mouseleave', () => hooks.onRuleHover(null));
  parts.body.addEventListener('focusout', () => hooks.onRuleHover(null));
  window.addEventListener('beforeprint', () => {
    parts.report.innerHTML = latest ? reportHtml(latest) : '';
  });

  const paint = (el: HTMLElement, html: string) => {
    if (painted.get(el) === html) return;
    painted.set(el, html);
    const focused = document.activeElement as HTMLElement | null;
    const focusKey = pendingTab ? 'data-tab' : focused && el.contains(focused) ? FOCUS_KEYS.find((k) => focused.hasAttribute(k)) : undefined;
    const focusValue = pendingTab ?? (focusKey ? focused!.getAttribute(focusKey) : null);
    const scroll = el.scrollTop;
    el.innerHTML = html;
    el.scrollTop = scroll;
    if (focusKey && focusValue !== null) {
      const again = el.querySelector<HTMLElement>('[' + focusKey + '="' + focusValue + '"]');
      if (again) {
        again.focus();
        pendingTab = null;
      }
    }
  };

  return (view) => {
    latest = view;
    const selected = selectedDesignOf(view);
    const tabs = TABS.map((t) => '<button type="button" role="tab" id="tab-' + t.id + '" aria-controls="sheet-panel" aria-selected="' + (t.id === view.state.tab) + '" tabindex="' + (t.id === view.state.tab ? 0 : -1) + '" data-tab="' + t.id + '" class="tab' + (t.id === view.state.tab ? ' active' : '') + '">' + t.label + '</button>').join('');
    const body = { rules: () => rulesTab(view.analysis), design: () => designTab(view), checks: () => checksTab(view) }[view.state.tab]();
    const barred = view.analysis?.ok === true ? barredEverywhere(view) : '';
    const site = siteBanners(view, !barred);
    const analysed = view.analysis?.ok === true && !site.blocked && !barred;
    const outcomes = outcomesOf(view);
    const blockedHere = analysed ? currentBlocked(view, outcomes) : '';
    const shown = analysed && !blockedHere && selected ? selected : null;
    const why = shown ? whyLines(shown, view) : null;

    const notes = [...site.notes];
    if (barred && !site.blocked) notes.push({ kind: 'error', text: 'Nothing on the list can be built here' });
    if (blockedHere) {
      const here = outcomes.find(([type]) => type === view.state.buildingType)?.[1];
      const reason = here?.kind === 'blocked' ? plainText(here.reason) : '';
      notes.push({ kind: saysNotAllowed(reason) ? 'error' : 'info', text: saysNotAllowed(reason) ? reason : TYPE_LABELS[view.state.buildingType] + ' does not fit this plot. ' + reason });
    }
    const note = pickNote(notes);
    const noteHtml = note ? '<p class="bar-note ' + note.kind + (shown ? '' : ' lead') + '" title="' + esc(note.text) + '">' + esc(note.text) + '</p>' : '';

    paint(parts.types, analysed && outcomes.length ? outcomes.map(([type, outcome]) => typeButton(type, outcome, type === view.state.buildingType)).join('') : '');
    paint(parts.summary, (shown ? barFacts(shown) : '') + noteHtml);
    paint(parts.hero, (shown ? heroHtml(shown, view.state.buildingType, why?.main ?? '') : '') + noteHtml);
    paint(parts.barTypes, analysed && outcomes.length ? outcomes.map(([type, outcome]) => barTypeButton(type, outcome, type === view.state.buildingType, why?.main ?? '')).join('') : '');
    paint(parts.barShape, shown ? barShape(view, shown) : '');
    const checkCount = checksToConfirm(view);
    parts.barGo.hidden = !(analysed || blockedHere);
    parts.barGo.setAttribute('aria-label', checkCount ? 'Rules and checks, ' + checkCount + (checkCount === 1 ? ' check' : ' checks') + ' to confirm' : 'Rules and checks');
    paint(parts.barGo, barGo(checkCount));
    paint(parts.tools, analysed || blockedHere ? (shown ? designSwitch(view, shown) : '') + '<div class="tabs" role="tablist" aria-label="Details">' + tabs + '</div>' : '');
    const whyHtml = why ? why.extra.filter(Boolean).map((line) => '<p class="hero-why">' + esc(line) + '</p>').join('') : '';
    const detail = analysed || blockedHere ? whyHtml + (shown ? designNote(view, shown) : '') + '<div class="tab-body" role="tabpanel" aria-labelledby="tab-' + view.state.tab + '">' + body + '</div>' : '';
    paint(parts.body, site.html + (barred && !site.blocked ? barred : '') + blockedHere + (analysed ? blockedNotes(view, outcomes) : '') + detail + (view.hasPlot ? footer(view) : ''));
    paint(dialogBody, sourcesBody(view));
  };
}
