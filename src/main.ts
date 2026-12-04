import type * as maplibregl from 'maplibre-gl';
import './style.css';
import './map/map-ui.css';
import './map/worker-url';
import { analyse } from './engine/analyse';
import { buildOrdinanceRules } from './engine/ordinance-rules';
import { READINGS } from './engine/ordinance-readings';
import { riverBandAreas } from './engine/river';
import { distToSegment, intersection, isSelfIntersecting, ringArea, shifted, toLocal, toLonLat } from './engine/geo';
import type { DesignsResponse } from './engine/designs.worker';
import type { Analysis, BuildingType, Design, MultiPoly, OrdinanceAreaHit, OrdinanceRule, Regime, SiteInput, Vec2 } from './engine/types';
import { mountCameraBar } from './map/camera';
import { createCoach } from './map/coach';
import { createEdgeLengths } from './map/edge-lengths';
import { createDraw, tidyRing } from './map/draw';
import { createHover, type HoverContext } from './map/hover';
import { createLabelLayer, type MapLabel } from './map/labels';
import { ORDINANCE_LAYER_IDS, ZONE_LAYER_IDS, createMap, hideBuildingsNear, pulseEdge, raiseEdgeLayers, setHoverEdge, setLayersVisible, setPlotEdges, setRoadBands } from './map/map';
import { createRoadIndex, roadCrossingPlot } from './map/roads';
import { createRoadPopup } from './map/road-popup';
import { createTip } from './map/tip';
import { stepCaption, stepChoices, type StepChoice } from './engine/steps';
import { pickEnvelope } from './map/three-layer';
import { insideZone, loadZoneData, lookupZone, ordinanceAreasFor, waterAreaNear, type ZoneLookup } from './map/zones';
import { shortSource, storeys } from './ui/format';
import { bindExamples, goToExample } from './map/examples';
import { mountExamples } from './ui/examples';
import { mountInputs } from './ui/inputs';
import { mountShell } from './ui/shell';
import { mountOnMap } from './map/onmap';
import { mountLegend } from './ui/legend';
import { mountLineView } from './line/line-view';
import { bonusNote } from './ui/bonus';
import { mountResults, pickDesign, type ResultsView } from './ui/results';
import { DEFAULT_ROAD_WIDTH_M, createState } from './ui/state';

const EDGE_CLICK_TOLERANCE_PX = 10;
const VERTEX_CLICK_GUARD_PX = 12;
const HIDE_BUILDINGS_DEBOUNCE_MS = 150;
const EXTRA_DESIGNS_DEBOUNCE_MS = 150;

const BUILDING_TYPES: BuildingType[] = ['condo', 'office', 'hotel'];
type SlotKey = BuildingType | 'base';
const SLOT_KEYS: SlotKey[] = [...BUILDING_TYPES, 'base'];
const PLOT_ROAD_SEARCH_PAD_M = 5;
const ROAD_CHIP_NAME_MAX_M = 40;

const state = createState();
mountLegend(document.getElementById('legend')!, state, applyLayerVisibility);
const designsWorker = new Worker(new URL('./engine/designs.worker.ts', import.meta.url), { type: 'module' });
const [{ map, threeLayer }, zones] = await Promise.all([
  createMap(document.getElementById('map')!),
  loadZoneData(),
]);

const labelLayer = createLabelLayer(map);

interface DesignSlot {
  designs: Design[];
  designsKey: string;
  wantedKey: string;
  pending: SiteInput | null;
  inFlight: boolean;
  generation: number;
}

const emptySlot = (): DesignSlot => ({ designs: [], designsKey: '', wantedKey: '', pending: null, inFlight: false, generation: 0 });
const slots: Record<SlotKey, DesignSlot> = { condo: emptySlot(), office: emptySlot(), hotel: emptySlot(), base: emptySlot() };
const requests = new Map<number, { type: SlotKey; generation: number; key: string }>();
let nextRequestId = 0;

function flushDesigns(type: SlotKey) {
  const slot = slots[type];
  if (slot.inFlight || !slot.pending) return;
  const id = ++nextRequestId;
  requests.set(id, { type, generation: slot.generation, key: JSON.stringify(slot.pending) });
  slot.inFlight = true;
  designsWorker.postMessage({ id, input: slot.pending });
  slot.pending = null;
}

designsWorker.onmessage = (event: MessageEvent<DesignsResponse>) => {
  const request = requests.get(event.data.id);
  requests.delete(event.data.id);
  if (!request) return;
  const slot = slots[request.type];
  slot.inFlight = false;
  if (request.generation === slot.generation) {
    slot.designs = event.data.designs;
    slot.designsKey = request.key;
    schedule();
  }
  flushDesigns(request.type);
};

const extraFlushTimers: Partial<Record<SlotKey, number>> = {};

function requestDesigns(type: SlotKey, input: SiteInput) {
  const slot = slots[type];
  const key = JSON.stringify(input);
  if (key !== slot.wantedKey) {
    slot.wantedKey = key;
    slot.pending = input;
  }
  clearTimeout(extraFlushTimers[type]);
  if (type === state.buildingType) flushDesigns(type);
  else if (slot.pending) extraFlushTimers[type] = window.setTimeout(() => flushDesigns(type), EXTRA_DESIGNS_DEBOUNCE_MS);
}

function clearDesigns(type: SlotKey) {
  const slot = slots[type];
  slot.wantedKey = '';
  slot.pending = null;
  slot.generation++;
  slot.designs = [];
  slot.designsKey = '';
}

function clearAllDesigns() {
  for (const type of SLOT_KEYS) clearDesigns(type);
}

let hoveredRule: string | null = null;
let choiceKey: string | null = null;
const plotKey = () => JSON.stringify([state.plot, state.roadWidths]);
let frame = 0;
let hideTimer = 0;
let redrawBackup: { plot: Vec2[] | null; roadWidths: Record<number, number> } | null = null;
const schedule = () => {
  if (!frame) frame = requestAnimationFrame(recompute);
};

const lineView = mountLineView(document.getElementById('line-view')!, document.getElementById('line-toggle')!, state, schedule);

const inputs = mountInputs(document.getElementById('inputs-body')!, state, {
  onChange: schedule,
  onRoadsChange: schedule,
  onRedraw() {
    redrawBackup = { plot: state.plot, roadWidths: state.roadWidths };
    state.plot = null;
    state.roadWidths = {};
    state.autoPickedEdge = null;
    state.selectedDesign = null;
    roadPopup.hide();
    roadPopup.hidePrompt();
    inputs.setDrawing(true);
    draw.startRedraw();
    schedule();
  },
  onScaleToDeed() {
    const plot = state.plot;
    if (!plot || !state.deedAreaM2) return;
    const origin = { lon: plot[0][0], lat: plot[0][1] };
    const local = toLocal(plot, origin);
    const factor = Math.sqrt(state.deedAreaM2 / Math.abs(ringArea(local)));
    const cx = local.reduce((s, p) => s + p[0], 0) / local.length;
    const cy = local.reduce((s, p) => s + p[1], 0) / local.length;
    state.plot = tidyRing(toLonLat(local.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor] as Vec2), origin));
    try {
      draw.showPlot(state.plot);
    } finally {
      schedule();
    }
  },
  onRoadEdge: setRoadSide,
});

function setRoadSide(edge: number) {
  if (!state.plot) return;
  const width = Object.values(state.roadWidths)[0] ?? DEFAULT_ROAD_WIDTH_M;
  roadPopup.hide();
  roadPopup.hidePrompt();
  state.roadWidths = { [edge]: width };
  state.autoPickedEdge = null;
  pulseEdge(map, edge);
  schedule();
}

const onMap = mountOnMap(map);

function applyLayerVisibility() {
  setLayersVisible(map, ZONE_LAYER_IDS, state.showZones);
  setLayersVisible(map, ORDINANCE_LAYER_IDS, state.showOrdinances);
}

const byId = (id: string) => document.getElementById(id)!;
const renderResults = mountResults({ types: byId('types'), summary: byId('bar-main'), hero: byId('hero'), barTypes: byId('bar-types'), barShape: byId('bar-shape'), barGo: byId('bar-open'), tools: byId('sheet-tools'), body: byId('sheet-panel'), report: byId('print-report') }, {
  onTab(tab) {
    state.tab = tab;
    schedule();
  },
  onDesign(id) {
    state.selectedDesign = id;
    choiceKey = plotKey();
    schedule();
  },
  onType(type) {
    state.buildingType = type;
    schedule();
  },
  onRuleHover(ruleId) {
    if (ruleId === hoveredRule) return;
    hoveredRule = ruleId;
    threeLayer.setHighlight(ruleId);
  },
});

let reportShot = '';
byId('print').addEventListener('click', () => {
  map.once('render', () => {
    reportShot = map.getCanvas().toDataURL('image/jpeg', 0.85);
    window.print();
  });
  map.triggerRepaint();
});
window.addEventListener('beforeprint', () => {
  const date = byId('print-report').querySelector('.report-date');
  if (reportShot && date) date.insertAdjacentHTML('afterend', '<img class="report-shot" alt="3D view of the plot and design" src="' + reportShot + '">');
});

const tip = createTip();
const coach = createCoach(map, tip, (point) => insideZone(zones, point));
const plotLengths = createEdgeLengths(map);
const roads = createRoadIndex(map, () => {
  if (ordinanceCache?.context.needsRiver) {
    ordinanceCache.context.riverBands = null;
    ordinanceCache.context.rules = {};
  }
  schedule();
});
const roadPopup = createRoadPopup(map, {
  onConfirm() {
    state.autoPickedEdge = null;
  },
  onPickAnother() {
    roadPopup.showPrompt();
  },
});

const draw = createDraw(map, {
  onProgress: (corners) => coach.set(corners),
  onEdit(ring) {
    roadPopup.hide();
    if (state.plot && state.plot.length !== ring.length) {
      state.roadWidths = {};
      state.autoPickedEdge = null;
    }
    state.plot = ring;
    schedule();
  },
  onDrawn(ring) {
    redrawBackup = null;
    state.plot = ring;
    state.roadWidths = {};
    state.selectedDesign = null;
    inputs.setDrawing(false);
    autoPickRoadEdge();
    frameCamera();
    schedule();
    if (state.autoPickedEdge !== null) {
      pulseEdge(map, state.autoPickedEdge);
      roadPopup.show(ring, state.autoPickedEdge);
    }
  },
});

raiseEdgeLayers(map);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  roadPopup.hidePrompt();
  if (!redrawBackup) return;
  const { plot, roadWidths } = redrawBackup;
  redrawBackup = null;
  state.plot = plot;
  state.roadWidths = roadWidths;
  inputs.setDrawing(false);
  if (plot) draw.showPlot(plot);
  roadPopup.hidePrompt();
  schedule();
});

function pixelDistanceToSegment(point: maplibregl.Point, a: maplibregl.Point, b: maplibregl.Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

function edgeAt(point: maplibregl.Point): number {
  const plot = state.plot;
  if (!plot || !draw.isEditing()) return -1;
  const screen = plot.map((p) => map.project(p));
  if (screen.some((corner) => Math.hypot(corner.x - point.x, corner.y - point.y) < VERTEX_CLICK_GUARD_PX)) return -1;
  const distances = screen.map((a, i) => pixelDistanceToSegment(point, a, screen[(i + 1) % screen.length]));
  const nearest = distances.indexOf(Math.min(...distances));
  return distances[nearest] > EDGE_CLICK_TOLERANCE_PX ? -1 : nearest;
}

map.on('click', (event) => {
  const nearest = edgeAt(event.point);
  if (nearest < 0) return;
  roadPopup.hide();
  roadPopup.hidePrompt();
  if (state.autoPickedEdge !== null) {
    delete state.roadWidths[state.autoPickedEdge];
    state.autoPickedEdge = null;
  }
  if (nearest in state.roadWidths) delete state.roadWidths[nearest];
  else {
    state.roadWidths[nearest] = DEFAULT_ROAD_WIDTH_M;
    pulseEdge(map, nearest);
  }
  schedule();
});

const ROAD_SNAP_DISTANCE_M = 30;
function autoPickRoadEdge() {
  const plot = state.plot;
  if (!plot) return;
  const origin = { lon: plot[0][0], lat: plot[0][1] };
  const local = toLocal(plot, origin);
  const edges = local.map((a, i) => ({ a, b: local[(i + 1) % local.length] }));
  const nearbyRoads = roads.near(plot, origin, ROAD_SNAP_DISTANCE_M);
  const distanceToRoad = ({ a, b }: { a: Vec2; b: Vec2 }) => {
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return Math.min(...nearbyRoads.map(({ a: c, b: d }) => distToSegment(mid, c, d)));
  };
  const length = ({ a, b }: { a: Vec2; b: Vec2 }) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const distances = edges.map(distanceToRoad);
  const nearest = distances.indexOf(Math.min(...distances));
  const longest = edges.map(length).reduce((best, l, i, all) => (l > all[best] ? i : best), 0);
  const edge = distances[nearest] <= ROAD_SNAP_DISTANCE_M ? nearest : longest;
  state.roadWidths = { [edge]: DEFAULT_ROAD_WIDTH_M };
  state.autoPickedEdge = edge;
}

const PHONE_MAX_WIDTH_PX = 640;
const framePadding = () => (window.innerWidth <= PHONE_MAX_WIDTH_PX ? { top: 110, bottom: 40, left: 24, right: 24 } : { top: 110, bottom: 60, left: 60, right: 60 });
const SIDEBAR_EASE_MS = 300;
let sidebarsMounted = false;

mountShell(({ left, right, bottom }) => {
  map.easeTo({ padding: { top: 0, left, right, bottom }, duration: sidebarsMounted ? SIDEBAR_EASE_MS : 0 });
  sidebarsMounted = true;
});
bindExamples((example) => {
  roadPopup.hide();
  roadPopup.hidePrompt();
  redrawBackup = null;
  const deed = document.getElementById('deed') as HTMLInputElement;
  deed.value = '';
  deed.dispatchEvent(new Event('input'));
  state.plot = tidyRing(example.ring);
  state.roadWidths = { [example.roadEdge]: example.roadWidthM };
  state.autoPickedEdge = null;
  state.buildingType = example.buildingType;
  state.selectedDesign = null;
  inputs.setDrawing(false);
  draw.showPlot(state.plot);
  frameCamera();
  schedule();
});
mountExamples(document.getElementById('redraw')!, goToExample);

const PLOT_FILL_ZOOM_BACKOFF = 0.8;
const CAMERA_PITCH = 55;

function frameCamera() {
  const plot = state.plot;
  if (!plot) return;
  const lons = plot.map((p) => p[0]);
  const lats = plot.map((p) => p[1]);
  const roadEdge = Object.keys(state.roadWidths).map(Number)[0];
  let bearing = map.getBearing();
  if (roadEdge !== undefined) {
    const a = plot[roadEdge];
    const b = plot[(roadEdge + 1) % plot.length];
    const centre = [lons.reduce((s, v) => s + v, 0) / lons.length, lats.reduce((s, v) => s + v, 0) / lats.length];
    const midLon = (a[0] + b[0]) / 2;
    const midLat = (a[1] + b[1]) / 2;
    const east = (centre[0] - midLon) * Math.cos((midLat * Math.PI) / 180);
    bearing = (Math.atan2(east, centre[1] - midLat) * 180) / Math.PI;
  }
  map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], {
    padding: framePadding(),
    pitch: CAMERA_PITCH,
    bearing,
    maxZoom: 19.5,
    duration: 0,
  });
  map.setZoom(map.getZoom() - PLOT_FILL_ZOOM_BACKOFF);
}

let ruleStep: StepChoice = 'design';

const cameraBar = mountCameraBar(document.getElementById('camera')!, document.getElementById('steps')!, map, {
  reset: frameCamera,
  step(choice) {
    ruleStep = choice;
    schedule();
  },
});

function buildLabels(local: Vec2[], origin: { lon: number; lat: number }, analysis: Analysis, regime: Regime | null | undefined): MapLabel[] {
  const labels: MapLabel[] = [];
  const place = (point: Vec2) => toLonLat([point], origin)[0];
  const offsetMidpoint = (edge: number, distance: number): Vec2 => {
    const a = local[edge];
    const b = local[(edge + 1) % local.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / length) * distance, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / length) * distance];
  };
  const envelope = pickEnvelope(analysis.envelopes, regime);
  for (const setback of envelope?.setbacks ?? []) {
    if (setback.distanceM <= 0) continue;
    const rule = analysis.rules.find((r) => r.id === setback.ruleId);
    const clause = rule?.sources[0] ? ' · ' + shortSource(rule.sources[0].label) : '';
    labels.push({ lonLat: place(offsetMidpoint(setback.edge, setback.distanceM)), text: setback.distanceM.toFixed(1) + ' m' + clause, kind: setback.kind });
  }
  return labels;
}

const perf = { lastMs: 0, count: 0 };

let hoverContext: HoverContext = { analysis: null, designs: [], design: undefined, buildingType: 'condo', roadWidths: {}, regime: null };

createHover(map, tip, threeLayer, {
  edgeAt,
  context: () => hoverContext,
  blocked: () => draw.isDrawing(),
  setHoverEdge: (edge) => setHoverEdge(map, edge),
});

interface OrdinanceContext {
  hits: OrdinanceAreaHit[];
  needsRiver: boolean;
  riverBands: MultiPoly[] | null;
  rules: Partial<Record<BuildingType, OrdinanceRule[]>>;
}

let ordinanceCache: { key: string; context: OrdinanceContext } | null = null;

type WaterGeometry = Extract<GeoJSON.Geometry, { type: 'Polygon' | 'MultiPolygon' }>;

interface RiverRegion {
  origin: { lon: number; lat: number };
  box: [number, number, number, number];
  bands: MultiPoly[] | null;
}

const RIVER_REGION_MARGIN_M = 80;

let waterGeometries: WaterGeometry[] | null = null;
let riverRegion: RiverRegion | null = null;
map.on('sourcedata', (event) => {
  if (event.sourceId !== 'openmaptiles') return;
  waterGeometries = null;
  riverRegion = null;
});

function riverRegionAround(origin: { lon: number; lat: number }, local: Vec2[]): RiverRegion {
  waterGeometries ??= map
    .querySourceFeatures('openmaptiles', { sourceLayer: 'water' })
    .filter((feature) => feature.properties.class === 'river')
    .map((feature) => feature.geometry)
    .filter((geometry): geometry is WaterGeometry => geometry.type === 'Polygon' || geometry.type === 'MultiPolygon');
  const xs = local.map((p) => p[0]);
  const ys = local.map((p) => p[1]);
  const box: RiverRegion['box'] = [Math.min(...xs) - RIVER_REGION_MARGIN_M, Math.min(...ys) - RIVER_REGION_MARGIN_M, Math.max(...xs) + RIVER_REGION_MARGIN_M, Math.max(...ys) + RIVER_REGION_MARGIN_M];
  const rectangle: Vec2[] = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]];
  const water = waterAreaNear(waterGeometries, toLonLat(rectangle, origin), origin);
  return { origin, box, bands: riverBandAreas(water, rectangle) };
}

function riverBandsFor(origin: { lon: number; lat: number }, local: Vec2[]): MultiPoly[] | null {
  if (riverRegion) {
    const [dx, dy] = toLocal([[origin.lon, origin.lat]], riverRegion.origin)[0];
    const [minX, minY, maxX, maxY] = riverRegion.box;
    const inside = local.every(([x, y]) => x + dx >= minX && x + dx <= maxX && y + dy >= minY && y + dy <= maxY);
    if (!inside) riverRegion = null;
  }
  riverRegion ??= riverRegionAround(origin, local);
  const { bands } = riverRegion;
  if (!bands) return null;
  const [dx, dy] = toLocal([[origin.lon, origin.lat]], riverRegion.origin)[0];
  const plotInRegion: MultiPoly = [[local.map(([x, y]) => [x + dx, y + dy] as Vec2)]];
  return bands.map((band) => shifted(intersection(plotInRegion, band), -dx, -dy));
}

function ordinanceContextFor(plot: Vec2[], origin: { lon: number; lat: number }, local: Vec2[]): OrdinanceContext {
  const key = JSON.stringify(plot);
  if (ordinanceCache?.key !== key) {
    const hits = ordinanceAreasFor(zones, plot, origin);
    ordinanceCache = { key, context: { hits, needsRiver: hits.some((hit) => READINGS[hit.code]?.kind === 'river'), riverBands: null, rules: {} } };
  }
  const { context } = ordinanceCache;
  if (context.needsRiver && !context.riverBands) {
    context.riverBands = riverBandsFor(origin, local);
    context.rules = {};
    if (!context.riverBands) map.once('idle', schedule);
  }
  return context;
}

function ordinanceRulesFor(context: OrdinanceContext, type: BuildingType): OrdinanceRule[] {
  return (context.rules[type] ??= buildOrdinanceRules(context.hits, type, context.riverBands));
}

function crossingIssue(local: Vec2[], origin: { lon: number; lat: number }, plot: Vec2[]) {
  const crossing = roadCrossingPlot(roads.near(plot, origin, PLOT_ROAD_SEARCH_PAD_M), local);
  if (!crossing) return [];
  const name = roads.nameAt(crossing.point, origin) ?? 'a road';
  return [{ kind: 'error' as const, text: 'Plot crosses ' + name + '. Move the edge back to the road boundary.' }];
}

function recompute() {
  frame = 0;
  const startedAt = performance.now();
  const plot = state.plot;
  const roadEdges = plot ? Object.keys(state.roadWidths).map(Number).filter((edge) => edge < plot.length) : [];
  setPlotEdges(map, plot, new Set(roadEdges));
  setRoadBands(map, plot, state.roadWidths);

  let lookup: ZoneLookup | null = null;
  let analysis: Analysis | null = null;
  let designs: Design[] = [];

  if (!plot) {
    clearAllDesigns();
    threeLayer.setScene({ origin: { lon: 0, lat: 0 }, plot: [], envelopes: [], designs: [], selectedDesign: null });
    cameraBar.showSteps(null, ruleStep, '');
    labelLayer.set([]);
    onMap.update({ plotLonLat: [], roadEdges: [], roadWidths: {}, designHeightM: null, floors: null, selectedDesign: null });
    plotLengths.clear();
    inputs.refresh(null, [], 0);
    inputs.setBonusNote('');
    hoverContext = { ...hoverContext, analysis: null, designs: [], design: undefined };
    renderResults({ state, lookup, analysis, designs, hasPlot: false });
    lineView.render(null);
    return;
  }

  const origin = { lon: plot[0][0], lat: plot[0][1] };
  const local = toLocal(plot, origin);
  const edgeLengths = local.map((a, i) => {
    const b = local[(i + 1) % local.length];
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  plotLengths.show(plot, true);
  inputs.refresh(plot, edgeLengths, isSelfIntersecting(local) ? null : ringArea(local));

  lookup = lookupZone(zones, plot);
  const siteIssues = crossingIssue(local as Vec2[], origin, plot);
  const byType: NonNullable<ResultsView['byType']> = {};
  if (lookup.kind === 'ok' && siteIssues.length === 0) {
    const ordinanceContext = ordinanceContextFor(plot, origin, local as Vec2[]);
    for (const type of [state.buildingType, ...BUILDING_TYPES.filter((t) => t !== state.buildingType)]) {
      try {
        const typeAnalysis = analyse({
          plot: local,
          roads: roadEdges.map((edge) => ({ edge, widthM: state.roadWidths[edge] })),
          buildingType: type,
          zone: lookup.zone,
          farBonusPct: state.farBonusPct,
          heightRoadMode: state.heightRoadMode,
          roadContinuous: state.roadContinuous,
          nearStation: state.nearStation,
          ordinances: ordinanceRulesFor(ordinanceContext, type),
        });
        if (typeAnalysis.ok) requestDesigns(type, typeAnalysis.input);
        else clearDesigns(type);
        if (type === state.buildingType) {
          if (typeAnalysis.ok && state.farBonusPct > 0) requestDesigns('base', { ...typeAnalysis.input, farBonusPct: 0 });
          else clearDesigns('base');
        }
        const fresh = slots[type].designsKey === slots[type].wantedKey;
        byType[type] = { analysis: typeAnalysis, designs: typeAnalysis.ok && fresh ? slots[type].designs : [] };
      } catch (error) {
        console.error(error);
        clearDesigns(type);
      }
    }
    analysis = byType[state.buildingType]?.analysis ?? null;
    designs = byType[state.buildingType]?.designs ?? [];
  } else {
    clearAllDesigns();
  }

  const baseSlot = slots.base;
  if (!analysis?.ok || state.farBonusPct === 0) inputs.setBonusNote('');
  else if (designs.length && baseSlot.wantedKey !== '' && baseSlot.designsKey === baseSlot.wantedKey) inputs.setBonusNote(bonusNote({ analysis, designs }, baseSlot.designs));

  const sceneDesigns = designs.length || !analysis?.ok ? designs : slots[state.buildingType].designs;
  const shownDesign = pickDesign(sceneDesigns, state.selectedDesign);
  if (designs.length && shownDesign && state.selectedDesign && shownDesign.id !== state.selectedDesign && plotKey() !== choiceKey) {
    state.selectedDesign = shownDesign.id;
  }
  const shownRegime = shownDesign?.feasible ? shownDesign.regime : state.selectedRegime;
  const stepEnvelope = analysis?.ok ? pickEnvelope(analysis.envelopes, shownRegime) : undefined;
  const choices = analysis && stepEnvelope ? stepChoices(analysis) : null;
  if (choices && !choices.includes(ruleStep)) ruleStep = 'design';
  threeLayer.setScene({
    origin,
    plot: local,
    envelopes: analysis?.ok ? analysis.envelopes : [],
    selectedRegime: shownRegime,
    designs: sceneDesigns,
    selectedDesign: shownDesign?.id ?? null,
    step: ruleStep === 'design' ? null : ruleStep,
  });
  cameraBar.showSteps(choices, ruleStep, analysis && stepEnvelope && ruleStep !== 'design' ? stepCaption(analysis, stepEnvelope, ruleStep) : '');
  labelLayer.set(analysis?.ok ? buildLabels(local as Vec2[], origin, analysis, shownRegime) : []);
  hoverContext = { analysis, designs: sceneDesigns, design: shownDesign, buildingType: state.buildingType, roadWidths: state.roadWidths, regime: shownRegime };
  renderResults({ state, lookup, analysis, designs, hasPlot: true, byType, siteIssues });
  lineView.render(shownDesign?.feasible ? { plot: local as Vec2[], design: shownDesign, envelope: analysis?.ok ? pickEnvelope(analysis.envelopes, shownDesign.regime) : undefined } : null);

  const roadNames: Record<number, string | null> = {};
  for (const edge of roadEdges) {
    const a = local[edge];
    const b = local[(edge + 1) % local.length];
    roadNames[edge] = roads.nameAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], origin, ROAD_CHIP_NAME_MAX_M);
  }
  onMap.update({
    plotLonLat: plot,
    roadEdges,
    roadWidths: state.roadWidths,
    roadNames,
    designHeightM: shownDesign?.feasible ? shownDesign.heightM : null,
    floors: shownDesign?.feasible ? storeys(shownDesign) : null,
    selectedDesign: shownDesign?.id ?? null,
  });

  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(
    () => hideBuildingsNear(map, { local: local as Vec2[], toLonLat: (ring) => toLonLat(ring, origin) }),
    HIDE_BUILDINGS_DEBOUNCE_MS,
  );
  perf.lastMs = performance.now() - startedAt;
  perf.count++;
}

if (Object.keys(state.roadWidths).length === 0) autoPickRoadEdge();
draw.showPlot(state.plot!);
frameCamera();
schedule();

if (import.meta.env.DEV) {
  Object.assign(window, {
    __app: {
      state,
      map,
      threeLayer,
      perf,
      roads,
      schedule,
      recomputeNow: recompute,
      setPlot(ring: Vec2[], roadWidths: Record<number, number>) {
        const rounded = tidyRing(ring);
        state.plot = rounded;
        state.roadWidths = roadWidths;
        state.selectedDesign = null;
        draw.showPlot(rounded);
        schedule();
      },
    },
  });
}
