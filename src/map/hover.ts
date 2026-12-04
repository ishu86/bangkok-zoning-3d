import type * as maplibregl from 'maplibre-gl';
import { shortSource, splitClause } from '../ui/format';
import { USE_LABELS } from '../ui/palette';
import type { Analysis, BuildingType, Design, EdgeSetback, Regime } from '../engine/types';
import { squareMetres, trimmedMetres } from './format';
import type { PickResult, ThreeLayer } from './three-layer';
import type { Tip, TipContent } from './tip';

export interface HoverContext {
  analysis: Analysis | null;
  designs: Design[];
  design: Design | undefined;
  buildingType: BuildingType;
  roadWidths: Record<number, number>;
  regime: Regime | null | undefined;
}

export interface HoverDeps {
  edgeAt(point: maplibregl.Point): number;
  context(): HoverContext;
  blocked(): boolean;
  setHoverEdge(edge: number | null): void;
}

const ROAD_BAND_LAYER = 'road-band';
const ROAD_CHIP_TIP = 'Road width: change it in the left panel';
const OPEN_SPACE_LIMIT_PATTERN = /=\s*([\d,]+ m²)/;
const BUILDING_NOUN: Record<BuildingType, string> = { condo: 'condo', office: 'office building', hotel: 'hotel' };

function clauseOf(analysis: Analysis, ruleId: string): string {
  const label = analysis.rules.find((rule) => rule.id === ruleId)?.sources[0]?.label;
  return label ? splitClause(label).clause || shortSource(label) : '';
}

function sideSetback(analysis: Analysis, regime: Regime, edge: number): EdgeSetback | undefined {
  return analysis.envelopes.find((e) => e.regime === regime)?.setbacks.find((s) => s.edge === edge && s.kind === 'side');
}

function describePick(pick: PickResult, context: HoverContext): TipContent | null {
  const { analysis, design } = context;
  if (pick.kind === 'floor' && design) {
    const letter = String.fromCharCode(65 + Math.max(0, context.designs.indexOf(design)));
    const { floor, lastLevel } = pick;
    return { body: 'Shape ' + letter + ' · floor ' + (floor.level + 1) + ' of ' + (lastLevel + 1) + ' · ' + USE_LABELS[floor.use].toLowerCase() + ' · ' + squareMetres(floor.areaM2) };
  }
  if (!analysis) return null;
  if (pick.kind === 'setback') {
    const { setback } = pick;
    if (setback.kind === 'road') {
      const clause = clauseOf(analysis, setback.ruleId);
      return { body: 'Setback: keep ' + trimmedMetres(setback.distanceM) + ' m clear of the road' + (clause ? ' · ' + clause : '') };
    }
    const standard = sideSetback(analysis, 'standard', setback.edge) ?? setback;
    const highrise = sideSetback(analysis, 'highrise', setback.edge)?.distanceM ?? null;
    const clause = clauseOf(analysis, standard.ruleId);
    const highriseNote = highrise !== null && highrise !== standard.distanceM ? ' (' + trimmedMetres(highrise) + ' m high-rise)' : '';
    return { body: 'Setback: keep ' + trimmedMetres(standard.distanceM) + ' m clear of neighbours' + highriseNote + (clause ? ' · ' + clause : '') };
  }
  if (pick.kind === 'open-space' && design) {
    const limit = design.checks.find((check) => check.id === 'open-space-plot')?.limit ?? '';
    const needed = OPEN_SPACE_LIMIT_PATTERN.exec(limit)?.[1];
    return { body: 'Open space: ' + squareMetres(design.openSpaceM2) + (needed ? ' (' + BUILDING_NOUN[context.buildingType] + ' needs ' + needed + ')' : '') };
  }
  if (pick.kind === 'envelope') {
    const height = Math.max(1, Math.round(pick.heightM));
    return { body: 'Envelope: the most the rules allow, about ' + height + ' m high here. The slope is the road height limit.' };
  }
  return null;
}

export function createHover(map: maplibregl.Map, tip: Tip, threeLayer: ThreeLayer, deps: HoverDeps) {
  let pressed = false;
  let frame = 0;
  let latest: maplibregl.MapMouseEvent | null = null;
  let hoveredEdge: number | null = null;

  const setEdge = (edge: number | null) => {
    if (edge === hoveredEdge) return;
    hoveredEdge = edge;
    deps.setHoverEdge(edge);
  };

  const hide = () => {
    setEdge(null);
    if (!deps.blocked()) tip.hide();
  };

  const resolve = (event: maplibregl.MapMouseEvent) => {
    frame = 0;
    if (deps.blocked()) return setEdge(null);
    if (pressed) return hide();
    const { clientX, clientY } = event.originalEvent;
    const overChip = Array.from(document.querySelectorAll<HTMLElement>('.onmap-chip:not([hidden])')).some((chip) => {
      const rect = chip.getBoundingClientRect();
      return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    });
    if (overChip) return tip.show({ body: ROAD_CHIP_TIP }, clientX, clientY);
    const context = deps.context();
    const edge = deps.edgeAt(event.point);
    setEdge(edge >= 0 ? edge : null);
    if (edge >= 0) {
      const width = context.roadWidths[edge];
      const body = width !== undefined
        ? 'Road side, ' + width + ' m wide. Click to unmark.'
        : 'Click to set as road side';
      return tip.show({ body }, clientX, clientY);
    }
    const band = map.getLayer(ROAD_BAND_LAYER) ? map.queryRenderedFeatures(event.point, { layers: [ROAD_BAND_LAYER] })[0] : undefined;
    if (band) {
      return tip.show({ body: 'Road, ' + band.properties.widthM + ' m wide' }, clientX, clientY);
    }
    const pick = threeLayer.pick(event.point);
    const content = pick ? describePick(pick, context) : null;
    if (content) tip.show(content, clientX, clientY);
    else tip.hide();
  };

  map.on('mousemove', (event) => {
    latest = event;
    if (!frame) frame = requestAnimationFrame(() => latest && resolve(latest));
  });
  map.on('mousedown', () => {
    pressed = true;
    hide();
  });
  map.on('movestart', hide);
  window.addEventListener('mouseup', () => {
    pressed = false;
  });
  map.getCanvas().addEventListener('mouseleave', hide);
  return { hide };
}
