import type { Analysis, BuildingType, Design, Floor, FloorUse, MultiPoly, Regime, RegimeEnvelope, Ring, Vec2 } from './types';
import { difference, ensureCCW, intersection, multiPolyArea, ringArea } from './geo';
import { BUILDING_RULES, STALL_GROSS_AREA_M2 } from './rules';
import { MAIN_USE, classify, isLargeBuilding, parkingRequirement, parkingStalls, roomsFor, runChecks, unitsFor } from './checks';
import type { DesignDraft } from './checks';

const FLOOR_HEIGHT_M: Record<FloorUse, number> = { residential: 3, hotel: 3.2, office: 3.8, parking: 3, lobby: 4.5 };
const SLAB_MIN_DEPTH_M = 16;
const SLAB_MAX_DEPTH_M = 22;
const SLAB_MAX_DEPTH_OFFICE_M = 25;
const SLAB_MIN_LENGTH_M = 20;
const SLAB_CANDIDATES = 2;
const SLAB_MAX_PARKING_FLOORS = 20;
const SLAB_SMALL_CAP_FLOORS = 6;
const SLAB_SMALL_CAP_SHARES = [1 / 3, 1 / 4, 1 / 6];
const PODIUM_MAX_SHARE_OF_GFA = 1 / 3;
const TOWER_MIN_SIDE_M = 12;
const TOWER_MAX_ASPECT = 3;
const TOWER_MIN_PLATE_M2 = 600;
const TOWER_TOO_SMALL_NOTE = `Too small for a podium and tower: a tower floor needs at least ${TOWER_MIN_PLATE_M2} m².`;
const SLAB_FITS_NOTE = ' The slab fits.';
const TOWER_MAX_PLATE_M2 = 1200;
const TOWER_MAX_PLATE_OFFICE_M2 = 1800;
const TOWER_MAX_REFINEMENTS = 4;
const PODIUM_MAX_PARKING_FLOORS = 3;
const MIN_FLOOR_SHARE = 0.4;
const MIN_FLOOR_DEPTH_M = 8;
const MIN_FLOOR_AREA_M2 = 100;
const MAX_FLOORS = 120;
const SPLIT_ITERATIONS = 5;
const PARKING_TRIM_SLACK_M2 = 0.1;
const MIN_LOBBY_M2 = 150;
const LOBBY_SHARE_OF_MAIN = 0.05;
const OPERATING_TO_TOTAL_GFA = 1.5;
const FIT_STEPS = 20;
const SETTLE_MAX_TRIMS = 3;
const SPLIT_TIE_GFA_M2 = 1;
const MAX_GRID_ANGLES = 5;
const MIN_ANGLE_GAP_RAD = 0.02;
const GRID_TARGET_CELLS = 5000;
const GRID_FINE_CELL_M = 0.5;
const GRID_COARSE_CELL_M = 1;
const GRID_FINE_BELOW_M2 = 800;
const HEIGHT_SLOPE_PER_M = 2;
const CELL_CENTRE_REACH = Math.SQRT1_2;
const TRIM_STEPS = 40;
const CONVEX_EPSILON = 1e-9;
const TRIM_ATTEMPTS = 4;
const TRIM_SNAP_MARGIN_M2 = 0.05;
const TRIM_RETRY_MARGIN_M2 = 0.005;
const CUT_STEPS = 14;
const CUT_BOX_HALF_M = 5000;
const AREA_EPSILON_M2 = 1e-6;
const HALF_TURN = Math.PI / 2;

interface Grid {
  cos: number;
  sin: number;
  x0: number;
  y0: number;
  cell: number;
  cols: number;
  rows: number;
  hgt: Float32Array;
}

interface Ctx {
  a: Analysis;
  env: RegimeEnvelope;
  type: BuildingType;
  mainUse: FloorUse;
  coverageCapM2: number;
  sizeCapM2: number;
  section(z: number): MultiPoly;
  grids(): Grid[];
}

interface Slot {
  floorCache: Map<number, FloorFit | null>;
  base: MultiPoly;
  area: number;
  longSideM: number;
  zSafe: number;
}

interface FloorFit {
  fp: MultiPoly;
  area: number;
}

interface Layout {
  footprint(use: FloorUse, topZ: number, main: boolean): FloorFit | null;
}

interface Built {
  floors: Floor[];
  mainCount: number;
  gfaM2: number;
  heightM: number;
  required: number;
  provided: number;
  units?: number;
  rooms?: number;
}

interface CellRect {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

interface SlabSeed {
  g: Grid;
  cr: CellRect;
  depth: number;
  length: number;
  lengthAlongX: boolean;
}

interface PodiumCut {
  box: MultiPoly | null;
  normal: Vec2;
  offset: number;
}

const toWorld = (g: Grid, lx: number, ly: number): Vec2 => [lx * g.cos - ly * g.sin, lx * g.sin + ly * g.cos];

const toLocal = (g: Grid, p: Vec2): Vec2 => [p[0] * g.cos + p[1] * g.sin, -p[0] * g.sin + p[1] * g.cos];

const angleGap = (x: number, y: number) => {
  const d = Math.abs(x - y);
  return Math.min(d, HALF_TURN - d);
};

function candidateAngles(a: Analysis): number[] {
  const { plot, roads } = a.input;
  const roadEdges = new Set(roads.map((r) => r.edge));
  const edges = plot.map((p, i) => {
    const q = plot[(i + 1) % plot.length];
    const raw = Math.atan2(q[1] - p[1], q[0] - p[0]);
    return { i, length: Math.hypot(q[0] - p[0], q[1] - p[1]), angle: ((raw % HALF_TURN) + HALF_TURN) % HALF_TURN };
  });
  edges.sort((x, y) => Number(roadEdges.has(y.i)) - Number(roadEdges.has(x.i)) || y.length - x.length);
  const picked: number[] = [];
  for (const { angle } of edges) {
    if (picked.length >= MAX_GRID_ANGLES) break;
    if (picked.every((p) => angleGap(p, angle) > MIN_ANGLE_GAP_RAD)) picked.push(angle);
  }
  return picked;
}

function makeGrid(env: RegimeEnvelope, angle: number): Grid {
  const g: Grid = { cos: Math.cos(angle), sin: Math.sin(angle), x0: 0, y0: 0, cell: 1, cols: 0, rows: 0, hgt: new Float32Array(0) };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [outer] of env.base) {
    for (const v of outer) {
      const [x, y] = toLocal(g, v);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const boxArea = (maxX - minX) * (maxY - minY);
  const baseline = env.baseAreaM2 < GRID_FINE_BELOW_M2 ? GRID_FINE_CELL_M : GRID_COARSE_CELL_M;
  g.cell = Math.max(baseline, Math.sqrt(boxArea / GRID_TARGET_CELLS));
  g.x0 = minX;
  g.y0 = minY;
  g.cols = Math.max(1, Math.ceil((maxX - minX) / g.cell));
  g.rows = Math.max(1, Math.ceil((maxY - minY) / g.cell));
  g.hgt = new Float32Array(g.cols * g.rows);
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      g.hgt[r * g.cols + c] = env.heightAt(toWorld(g, minX + (c + 0.5) * g.cell, minY + (r + 0.5) * g.cell));
    }
  }
  return g;
}

function largestRect(mask: Uint8Array, cols: number, rows: number, minDepth: number, maxDepth: number, minLength: number): CellRect | null {
  const run = new Int32Array(cols);
  const stackStart: number[] = [];
  const stackHeight: number[] = [];
  let best: CellRect | null = null;
  let bestArea = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) run[c] = mask[r * cols + c] ? run[c] + 1 : 0;
    stackStart.length = 0;
    stackHeight.length = 0;
    for (let c = 0; c <= cols; c++) {
      const h = c < cols ? Math.min(run[c], maxDepth) : 0;
      let start = c;
      while (stackHeight.length && stackHeight[stackHeight.length - 1] > h) {
        const popped = stackHeight.pop()!;
        start = stackStart.pop()!;
        const width = c - start;
        if (popped >= minDepth && width >= minLength && popped * width > bestArea) {
          bestArea = popped * width;
          best = { c0: start, c1: c, r0: r + 1 - popped, r1: r + 1 };
        }
      }
      if (!stackHeight.length || stackHeight[stackHeight.length - 1] < h) {
        stackHeight.push(h);
        stackStart.push(start);
      }
    }
  }
  return best;
}

function largestRectEitherWay(mask: Uint8Array, cols: number, rows: number, minDepth: number, maxDepth: number, minLength: number): CellRect | null {
  const direct = largestRect(mask, cols, rows, minDepth, maxDepth, minLength);
  const transposed = new Uint8Array(mask.length);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) transposed[c * rows + r] = mask[r * cols + c];
  const flipped = largestRect(transposed, rows, cols, minDepth, maxDepth, minLength);
  const mapped = flipped && { c0: flipped.r0, c1: flipped.r1, r0: flipped.c0, r1: flipped.c1 };
  const area = (r: CellRect | null) => (r ? (r.c1 - r.c0) * (r.r1 - r.r0) : 0);
  return area(mapped) > area(direct) ? mapped : direct;
}

function slotFrom(ctx: Ctx, g: Grid, cr: CellRect, w: number, d: number, clip: MultiPoly[]): Slot | null {
  const fullW = (cr.c1 - cr.c0) * g.cell;
  const fullD = (cr.r1 - cr.r0) * g.cell;
  const lx0 = g.x0 + cr.c0 * g.cell + (fullW - w) / 2;
  const ly0 = g.y0 + cr.r0 * g.cell + (fullD - d) / 2;
  const corners: Vec2[] = [[lx0, ly0], [lx0 + w, ly0], [lx0 + w, ly0 + d], [lx0, ly0 + d]];
  const ring: Ring = corners.map(([x, y]) => toWorld(g, x, y));
  const base = intersection([[ring]], ctx.env.base, ...clip);
  const area = multiPolyArea(base);
  if (area <= 0) return null;
  let lowest = Infinity;
  for (let r = cr.r0; r < cr.r1; r++) for (let c = cr.c0; c < cr.c1; c++) lowest = Math.min(lowest, g.hgt[r * g.cols + c]);
  const margin = HEIGHT_SLOPE_PER_M * CELL_CENTRE_REACH * g.cell + g.cell * 0.1;
  return { floorCache: new Map(), base, area, longSideM: Math.max(w, d), zSafe: lowest - margin };
}

function slotFloor(ctx: Ctx, slot: Slot, topZ: number): FloorFit | null {
  const key = Math.round(topZ * 1000);
  if (slot.floorCache.has(key)) return slot.floorCache.get(key)!;
  const fit = slotFloorUncached(ctx, slot, topZ);
  slot.floorCache.set(key, fit);
  return fit;
}

function slotFloorUncached(ctx: Ctx, slot: Slot, topZ: number): FloorFit | null {
  let fp = slot.base;
  if (topZ > slot.zSafe) {
    const section = ctx.section(topZ);
    fp = section.length ? intersection(slot.base, section) : [];
  }
  if (!fp.length) return null;
  const area = fp === slot.base ? slot.area : multiPolyArea(fp);
  if (area < MIN_FLOOR_AREA_M2 || area < slot.area * MIN_FLOOR_SHARE || area / slot.longSideM < MIN_FLOOR_DEPTH_M) return null;
  return { fp, area };
}

const trimCache = new WeakMap<MultiPoly, Map<number, MultiPoly>>();

function trimToArea(fp: MultiPoly, target: number): MultiPoly {
  const byTarget = trimCache.get(fp) ?? new Map<number, MultiPoly>();
  trimCache.set(fp, byTarget);
  const key = Math.round(target * 1000);
  const cached = byTarget.get(key);
  if (cached) return cached;
  const trimmed = trimUncached(fp, target);
  byTarget.set(key, trimmed);
  return trimmed;
}

function ringAreaLeftOf(ring: Ring, x: number): number {
  const clipped: Vec2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const pIn = p[0] <= x;
    const qIn = q[0] <= x;
    if (pIn) clipped.push(p);
    if (pIn !== qIn) clipped.push([x, p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])]);
  }
  return Math.abs(ringArea(clipped));
}

function areaLeftOf(fp: MultiPoly, x: number): number {
  let total = 0;
  for (const [outer, ...holes] of fp) {
    total += ringAreaLeftOf(outer, x);
    for (const hole of holes) total -= ringAreaLeftOf(hole, x);
  }
  return total;
}

function isConvexPiece(fp: MultiPoly): boolean {
  if (fp.length !== 1 || fp[0].length !== 1) return false;
  const ring = fp[0][0];
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const c = ring[(i + 2) % ring.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < CONVEX_EPSILON) continue;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

function clipConvexSide(ring: Ring, x: number, keepLeft: boolean): MultiPoly {
  const clipped: Vec2[] = [];
  const inside = (p: Vec2) => (keepLeft ? p[0] <= x : p[0] >= x);
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    if (inside(p)) clipped.push(p);
    if (inside(p) !== inside(q)) clipped.push([x, p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])]);
  }
  return clipped.length >= 3 && Math.abs(ringArea(clipped)) > 0 ? [[clipped]] : [];
}

function splitAtArea(fp: MultiPoly, target: number): { left: MultiPoly; right: MultiPoly } {
  const xs = fp.flatMap((poly) => poly[0].map((v) => v[0]));
  const ys = fp.flatMap((poly) => poly[0].map((v) => v[1]));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys) - 1;
  const maxY = Math.max(...ys) + 1;
  const convex = isConvexPiece(fp);
  const leftAt = (x: number): MultiPoly => {
    if (convex) return clipConvexSide(fp[0][0], x, true);
    const box: Ring = [[minX - 1, minY], [x, minY], [x, maxY], [minX - 1, maxY]];
    return intersection(fp, [[box]]);
  };
  const searchFor = (goal: number) => {
    let lo = minX;
    let hi = maxX;
    for (let i = 0; i < TRIM_STEPS; i++) {
      const mid = (lo + hi) / 2;
      if (areaLeftOf(fp, mid) <= goal) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  let goal = convex ? target : target - TRIM_SNAP_MARGIN_M2;
  let x = searchFor(goal);
  let left = leftAt(x);
  for (let attempt = 1; !convex && attempt < TRIM_ATTEMPTS; attempt++) {
    const excess = multiPolyArea(left) - target;
    if (excess <= 0) break;
    goal -= excess + TRIM_RETRY_MARGIN_M2;
    x = searchFor(goal);
    left = leftAt(x);
  }
  const right = convex ? clipConvexSide(fp[0][0], x, false) : difference(fp, left);
  return { left, right };
}

function trimUncached(fp: MultiPoly, target: number): MultiPoly {
  return splitAtArea(fp, target).left;
}

function summarise(ctx: Ctx, floors: Floor[]) {
  let gfaM2 = 0;
  let parkingM2 = 0;
  let mainM2 = 0;
  let largestM2 = 0;
  for (const f of floors) {
    gfaM2 += f.areaM2;
    largestM2 = Math.max(largestM2, f.areaM2);
    if (f.use === 'parking') parkingM2 += f.areaM2;
    if (f.use === ctx.mainUse) mainM2 += f.areaM2;
  }
  const last = floors[floors.length - 1];
  const heightM = last.z0 + last.heightM;
  return {
    gfaM2,
    mainM2,
    heightM,
    required: parkingRequirement(ctx.type, mainM2, gfaM2 - parkingM2, isLargeBuilding(gfaM2, heightM, largestM2)),
    provided: parkingStalls(parkingM2),
  };
}

function settle(ctx: Ctx, floors: Floor[], mainCount: number): Built | null {
  let trims = 0;
  while (mainCount > 0) {
    const s = summarise(ctx, floors);
    if (s.required <= s.provided) {
      return {
        floors,
        mainCount,
        gfaM2: s.gfaM2,
        heightM: s.heightM,
        required: s.required,
        provided: s.provided,
        units: ctx.type === 'condo' ? unitsFor(s.mainM2) : undefined,
        rooms: ctx.type === 'hotel' ? roomsFor(s.mainM2) : undefined,
      };
    }
    const top = floors[floors.length - 1];
    const fittedM2 = fitTopFloorArea(ctx, floors);
    if (fittedM2 >= MIN_FLOOR_AREA_M2 && trims++ < SETTLE_MAX_TRIMS) {
      const trimmed = trimToArea(top.footprint, fittedM2);
      floors[floors.length - 1] = { ...top, footprint: trimmed, areaM2: multiPolyArea(trimmed) };
      continue;
    }
    floors.pop();
    mainCount--;
  }
  return null;
}

function fitTopFloorArea(ctx: Ctx, floors: Floor[]): number {
  const top = floors[floors.length - 1];
  let lo = 0;
  let hi = top.areaM2;
  for (let i = 0; i < FIT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    floors[floors.length - 1] = { ...top, areaM2: mid };
    const s = summarise(ctx, floors);
    if (s.required <= s.provided) lo = mid;
    else hi = mid;
  }
  floors[floors.length - 1] = top;
  return lo;
}

function stack(
  ctx: Ctx,
  layout: Layout,
  lobbyM2: number,
  parkingM2: number,
  maxParkingFloors: number,
  maxMain: number,
): { floors: Floor[]; mainCount: number } | null {
  const capM2 = ctx.env.maxGfaM2 - AREA_EPSILON_M2;
  const useCapM2 = ctx.env.useCapM2 - AREA_EPSILON_M2;
  const floors: Floor[] = [];
  let level = 0;
  let z = 0;
  let used = 0;
  let operating = 0;
  const push = (use: FloorUse, fp: MultiPoly, area: number, stepsUp: boolean) => {
    const heightM = FLOOR_HEIGHT_M[use];
    floors.push({ level, z0: z, heightM, use, footprint: fp, areaM2: area });
    used += area;
    if (use !== 'parking') operating += area;
    if (stepsUp) {
      z += heightM;
      level++;
    }
  };
  const fit = (use: FloorUse, main: boolean) => layout.footprint(use, z + FLOOR_HEIGHT_M[use], main);
  const ground = fit('lobby', false);
  if (!ground) return null;
  const whole = lobbyM2 >= ground.area;
  const split = whole ? { left: ground.fp, right: [] as MultiPoly } : splitAtArea(ground.fp, lobbyM2);
  const lobbyFp = split.left;
  const lobbyArea = whole ? ground.area : multiPolyArea(lobbyFp);
  let remaining = parkingM2;
  const groundRest = whole || remaining <= 0 ? [] : split.right;
  const groundRestArea = multiPolyArea(groundRest);
  const groundParking = groundRestArea > 0 && groundRestArea <= remaining ? groundRest : groundRestArea > 0 ? trimToArea(groundRest, remaining + PARKING_TRIM_SLACK_M2) : [];
  const groundParkingArea = multiPolyArea(groundParking);
  const hasGroundParking = groundParkingArea > 0;
  push('lobby', lobbyFp, lobbyArea, !hasGroundParking);
  if (hasGroundParking) push('parking', groundParking, groundParkingArea, false);
  if (hasGroundParking) {
    z = FLOOR_HEIGHT_M.lobby;
    level = 1;
  }
  remaining -= groundParkingArea;
  for (let p = 0; p < maxParkingFloors && remaining > 0; p++) {
    const f = fit('parking', false);
    if (!f) return null;
    if (f.area <= remaining) {
      push('parking', f.fp, f.area, true);
      remaining -= f.area;
    } else {
      const partial = trimToArea(f.fp, remaining + PARKING_TRIM_SLACK_M2);
      push('parking', partial, multiPolyArea(partial), true);
      remaining = 0;
    }
  }
  if (used > capM2 || operating > useCapM2) return null;
  let mainCount = 0;
  while (mainCount < maxMain && floors.length < MAX_FLOORS) {
    const f = fit(ctx.mainUse, true);
    if (!f) break;
    const room = Math.min(capM2 - used, useCapM2 - operating);
    if (f.area > room) {
      if (room >= MIN_FLOOR_AREA_M2) {
        const trimmed = trimToArea(f.fp, room);
        push(ctx.mainUse, trimmed, multiPolyArea(trimmed), true);
        mainCount++;
      }
      break;
    }
    push(ctx.mainUse, f.fp, f.area, true);
    mainCount++;
  }
  return { floors, mainCount };
}

const isBetter = (x: Built, y: Built) =>
  Math.abs(x.gfaM2 - y.gfaM2) > SPLIT_TIE_GFA_M2 ? x.gfaM2 > y.gfaM2 : x.provided - x.required < y.provided - y.required;

function build(ctx: Ctx, layout: Layout, maxParkingFloors: number, maxMain: number): Built | null {
  let parkingM2 = 0;
  let lobbyM2 = MIN_LOBBY_M2;
  let best: Built | null = null;
  for (let i = 0; i < SPLIT_ITERATIONS; i++) {
    const st = stack(ctx, layout, lobbyM2, parkingM2, maxParkingFloors, maxMain);
    if (!st) break;
    const need = summarise(ctx, st.floors);
    const settled = settle(ctx, st.floors.slice(), st.mainCount);
    if (settled && (!best || isBetter(settled, best))) best = settled;
    const nextParkingM2 = need.required * STALL_GROSS_AREA_M2;
    const nextLobbyM2 = Math.max(MIN_LOBBY_M2, LOBBY_SHARE_OF_MAIN * need.mainM2);
    if (nextParkingM2 === parkingM2 && Math.abs(nextLobbyM2 - lobbyM2) < 1) break;
    parkingM2 = nextParkingM2;
    lobbyM2 = nextLobbyM2;
  }
  return best;
}

function slabSlots(ctx: Ctx): Slot[] {
  const maxDepth = ctx.type === 'office' ? SLAB_MAX_DEPTH_OFFICE_M : SLAB_MAX_DEPTH_M;
  const slots: Slot[] = [];
  const seeds: SlabSeed[] = [];
  for (const g of ctx.grids()) {
    const mask = new Uint8Array(g.hgt.length);
    for (let i = 0; i < mask.length; i++) mask[i] = g.hgt[i] > 0 ? 1 : 0;
    const cr = largestRectEitherWay(mask, g.cols, g.rows, Math.ceil(SLAB_MIN_DEPTH_M / g.cell), Math.floor(maxDepth / g.cell), Math.ceil(SLAB_MIN_LENGTH_M / g.cell));
    if (!cr) continue;
    const w = (cr.c1 - cr.c0) * g.cell;
    const d = (cr.r1 - cr.r0) * g.cell;
    const depth = Math.min(w, d);
    let length = Math.max(w, d);
    length = Math.min(length, ctx.coverageCapM2 / depth);
    if (length < SLAB_MIN_LENGTH_M) continue;
    seeds.push({ g, cr, depth, length, lengthAlongX: w >= d });
  }
  seeds.sort((x, y) => y.depth * y.length - x.depth * x.length);
  const slotOf = (s: SlabSeed, length: number) =>
    s.lengthAlongX ? slotFrom(ctx, s.g, s.cr, length, s.depth, []) : slotFrom(ctx, s.g, s.cr, s.depth, length, []);
  for (const seed of seeds.slice(0, SLAB_CANDIDATES)) {
    const full = slotOf(seed, seed.length);
    if (full) slots.push(full);
    if (ctx.sizeCapM2 >= seed.depth * seed.length * SLAB_SMALL_CAP_FLOORS) continue;
    for (const share of SLAB_SMALL_CAP_SHARES) {
      const length = (ctx.sizeCapM2 * share) / seed.depth;
      if (length < SLAB_MIN_LENGTH_M || length >= seed.length) continue;
      const small = slotOf(seed, length);
      if (small) slots.push(small);
    }
  }
  return slots;
}

function noSlabNote(ctx: Ctx): string {
  let widestM = 0;
  let longestM = 0;
  for (const g of ctx.grids()) {
    const mask = new Uint8Array(g.hgt.length);
    for (let i = 0; i < mask.length; i++) mask[i] = g.hgt[i] > 0 ? 1 : 0;
    const cr = largestRectEitherWay(mask, g.cols, g.rows, 1, g.cols + g.rows, 1);
    if (!cr) continue;
    const w = (cr.c1 - cr.c0) * g.cell;
    const d = (cr.r1 - cr.r0) * g.cell;
    if (Math.min(w, d) > widestM) {
      widestM = Math.min(w, d);
      longestM = Math.max(w, d);
    }
  }
  const width = Math.round(widestM);
  if (width < 1) return 'No buildable area left after the gaps.';
  if (widestM >= SLAB_MIN_DEPTH_M) {
    return `Buildable area is only ${Math.round(longestM)} m long after the gaps. Designs need ${SLAB_MIN_LENGTH_M} m.`;
  }
  return `Buildable area is only ${width} m wide after the gaps. Designs need ${SLAB_MIN_DEPTH_M} m.`;
}

function slabBest(ctx: Ctx): Built | string {
  const slots = slabSlots(ctx);
  if (!slots.length) return noSlabNote(ctx);
  let best: Built | null = null;
  for (const slot of slots) {
    const layout: Layout = { footprint: (_use, topZ) => slotFloor(ctx, slot, topZ) };
    const local = build(ctx, layout, SLAB_MAX_PARKING_FLOORS, Infinity);
    if (local && (!best || local.gfaM2 > best.gfaM2)) best = local;
  }
  return best ?? 'parking cannot be met inside the envelope';
}

function podiumCut(ctx: Ctx): PodiumCut {
  const { plot, roads } = ctx.a.input;
  const road = roads.reduce((best, r) => (r.widthM > best.widthM ? r : best), roads[0]);
  const p = plot[road.edge];
  const q = plot[(road.edge + 1) % plot.length];
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const side = ringArea(plot) >= 0 ? 1 : -1;
  const normal: Vec2 = [(-(q[1] - p[1]) / length) * side, ((q[0] - p[0]) / length) * side];
  const { base } = ctx.env;
  const podiumCapM2 = Math.min(ctx.coverageCapM2, ctx.sizeCapM2 * PODIUM_MAX_SHARE_OF_GFA);
  if (multiPolyArea(base) <= podiumCapM2) return { box: null, normal, offset: -Infinity };
  const tangent: Vec2 = [-normal[1], normal[0]];
  const boxAt = (offset: number): MultiPoly => {
    const c: Vec2 = [normal[0] * offset, normal[1] * offset];
    const L = CUT_BOX_HALF_M;
    const ring: Ring = [
      [c[0] - tangent[0] * L, c[1] - tangent[1] * L],
      [c[0] + tangent[0] * L, c[1] + tangent[1] * L],
      [c[0] + tangent[0] * L + normal[0] * L, c[1] + tangent[1] * L + normal[1] * L],
      [c[0] - tangent[0] * L + normal[0] * L, c[1] - tangent[1] * L + normal[1] * L],
    ];
    return [[ensureCCW(ring)]];
  };
  const dots = base.flatMap((poly) => poly[0].map((v) => v[0] * normal[0] + v[1] * normal[1]));
  let lo = Math.min(...dots);
  let hi = Math.max(...dots);
  for (let i = 0; i < CUT_STEPS; i++) {
    const mid = (lo + hi) / 2;
    if (multiPolyArea(intersection(base, boxAt(mid))) <= podiumCapM2) hi = mid;
    else lo = mid;
  }
  return { box: boxAt(hi), normal, offset: hi };
}

function towerSlot(ctx: Ctx, cut: PodiumCut, topZ: number, maxPlateM2: number): Slot | null {
  if (topZ >= ctx.env.maxHeightM) return null;
  let best: { g: Grid; cr: CellRect; area: number } | null = null;
  for (const g of ctx.grids()) {
    const mask = new Uint8Array(g.hgt.length);
    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        const i = r * g.cols + c;
        if (g.hgt[i] < topZ) continue;
        const [x, y] = toWorld(g, g.x0 + (c + 0.5) * g.cell, g.y0 + (r + 0.5) * g.cell);
        mask[i] = x * cut.normal[0] + y * cut.normal[1] >= cut.offset ? 1 : 0;
      }
    }
    const side = Math.ceil(TOWER_MIN_SIDE_M / g.cell);
    const cr = largestRectEitherWay(mask, g.cols, g.rows, side, g.cols + g.rows, side);
    if (!cr) continue;
    const area = (cr.c1 - cr.c0) * (cr.r1 - cr.r0) * g.cell * g.cell;
    if (!best || area > best.area) best = { g, cr, area };
  }
  if (!best || best.area < TOWER_MIN_PLATE_M2) return null;
  const { g, cr } = best;
  const w = (cr.c1 - cr.c0) * g.cell;
  const d = (cr.r1 - cr.r0) * g.cell;
  const short = Math.min(w, d);
  const long = Math.min(Math.max(w, d), short * TOWER_MAX_ASPECT);
  const scale = Math.min(1, Math.sqrt(maxPlateM2 / (short * long)));
  const sw = (w >= d ? long : short) * scale;
  const sd = (w >= d ? short : long) * scale;
  return slotFrom(ctx, g, cr, sw, sd, cut.box ? [cut.box] : []);
}

function towerBest(ctx: Ctx): Built | string {
  const cut = podiumCut(ctx);
  const maxPlateM2 = ctx.type === 'office' ? TOWER_MAX_PLATE_OFFICE_M2 : TOWER_MAX_PLATE_M2;
  const mainHeight = FLOOR_HEIGHT_M[ctx.mainUse];
  const podiumFloors = new Map<number, FloorFit | null>();
  const podiumFloor = (topZ: number): FloorFit | null => {
    const key = Math.round(topZ * 1000);
    if (podiumFloors.has(key)) return podiumFloors.get(key)!;
    const section = ctx.section(topZ);
    const fp = !section.length ? [] : cut.box ? intersection(section, cut.box) : section;
    const area = multiPolyArea(fp);
    const result = area >= MIN_FLOOR_AREA_M2 ? { fp, area } : null;
    podiumFloors.set(key, result);
    return result;
  };
  let hMax = 0;
  for (const h of ctx.grids()[0]?.hgt ?? []) hMax = Math.max(hMax, h);
  let best: Built | null = null;
  for (let p = 1; p <= PODIUM_MAX_PARKING_FLOORS; p++) {
    const podiumTop = FLOOR_HEIGHT_M.lobby + p * FLOOR_HEIGHT_M.parking;
    const slots = new Map<number, Slot | null>();
    const slotAt = (n: number) => {
      if (!slots.has(n)) slots.set(n, towerSlot(ctx, cut, podiumTop + n * mainHeight, maxPlateM2));
      return slots.get(n)!;
    };
    if (!slotAt(1)) continue;
    let lo = 1;
    let hi = Math.max(1, Math.floor((hMax - podiumTop) / mainHeight));
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (slotAt(mid)) lo = mid;
      else hi = mid - 1;
    }
    let n = lo;
    for (let iteration = 0; iteration < TOWER_MAX_REFINEMENTS; iteration++) {
      const slot = slotAt(n)!;
      const layout: Layout = { footprint: (_use, topZ, main) => (main ? slotFloor(ctx, slot, topZ) : podiumFloor(topZ)) };
      const built = build(ctx, layout, p, n);
      if (!built) break;
      if (!best || built.gfaM2 > best.gfaM2) best = built;
      if (built.mainCount >= n) break;
      n = built.mainCount;
    }
  }
  return best ?? TOWER_TOO_SMALL_NOTE;
}

const DESIGN_KINDS = [
  { id: 'slab', name: 'Slab', run: slabBest },
  { id: 'podium-tower', name: 'Podium + tower', run: towerBest },
] as const;

function makeCtx(a: Analysis, env: RegimeEnvelope): Ctx {
  const type = a.input.buildingType;
  const sections = new Map<number, MultiPoly>();
  let grids: Grid[] | undefined;
  const requiredOpenM2 = Math.max((BUILDING_RULES[type].openSpacePlotPct / 100) * a.plotAreaM2, (a.input.zone.osrPct / 100) * env.maxGfaM2);
  return {
    a,
    env,
    type,
    mainUse: MAIN_USE[type],
    coverageCapM2: a.plotAreaM2 - requiredOpenM2,
    sizeCapM2: Math.min(env.maxGfaM2, env.useCapM2 * OPERATING_TO_TOTAL_GFA),
    section(z) {
      const key = Math.round(z * 1000);
      let s = sections.get(key);
      if (!s) {
        s = env.sectionAt(z);
        sections.set(key, s);
      }
      return s;
    },
    grids() {
      grids ??= candidateAngles(a).map((angle) => makeGrid(env, angle));
      return grids;
    },
  };
}

function draftOf(ctx: Ctx, id: Design['id'], name: string, built: Built): DesignDraft {
  const gfaByUse: Partial<Record<FloorUse, number>> = {};
  for (const f of built.floors) gfaByUse[f.use] = (gfaByUse[f.use] ?? 0) + f.areaM2;
  const footprintM2 = built.floors.filter((fl) => fl.level === 0).reduce((sum, fl) => sum + fl.areaM2, 0);
  return {
    id,
    name,
    regime: ctx.env.regime,
    feasible: true,
    floors: built.floors,
    gfaM2: built.gfaM2,
    gfaByUse,
    heightM: built.heightM,
    footprintM2,
    openSpaceM2: ctx.a.plotAreaM2 - footprintM2,
    units: built.units,
    rooms: built.rooms,
    parkingRequired: built.required,
    parkingProvided: built.provided,
  };
}

function infeasible(a: Analysis, id: Design['id'], name: string, reasons: string[]): Design {
  return {
    id,
    name,
    regime: a.envelopes[0]?.regime ?? 'standard',
    feasible: false,
    note: reasons.length ? reasons.join('; ') : 'Nothing fits',
    floors: [],
    gfaM2: 0,
    gfaByUse: {},
    heightM: 0,
    footprintM2: 0,
    openSpaceM2: a.plotAreaM2,
    parkingRequired: 0,
    parkingProvided: 0,
    checks: [],
  };
}

export function designs(a: Analysis): Design[] {
  if (!a.ok) return [];
  const ctxs = a.envelopes.filter((e) => e.allowed).map((e) => makeCtx(a, e));
  const blockedEnvelopes = a.envelopes.filter((e) => !e.allowed);
  const sameReason = new Set(blockedEnvelopes.map((e) => e.reason)).size === 1 && blockedEnvelopes.length === a.envelopes.length;
  const blocked = sameReason ? [blockedEnvelopes[0].reason ?? 'not allowed'] : blockedEnvelopes.map((e) => `${e.regime}: ${e.reason ?? 'not allowed'}`);
  const result = DESIGN_KINDS.map(({ id, name, run }) => {
    const reasons = ctxs.length ? [] : [...blocked];
    const failures: [Regime, string][] = [];
    let winner: { ctx: Ctx; built: Built } | null = null;
    for (const ctx of ctxs) {
      const built = run(ctx);
      if (typeof built === 'string') {
        failures.push([ctx.env.regime, built]);
      } else if (classify(built.heightM, built.gfaM2) !== ctx.env.regime) {
        reasons.push(`${ctx.env.regime}: below the high-rise threshold`);
      } else if (!winner || built.gfaM2 > winner.built.gfaM2) {
        winner = { ctx, built };
      }
    }
    const failureTexts = [...new Set(failures.map(([, text]) => text))];
    reasons.push(...failureTexts.slice(0, 1));
    if (!winner) return infeasible(a, id, name, reasons);
    const draft = draftOf(winner.ctx, id, name, winner.built);
    return { ...draft, checks: runChecks(a, winner.ctx.env, draft, winner.ctx.section) };
  });
  const slab = result.find((d) => d.id === 'slab');
  return result.map((d) => {
    if (d.feasible || d.note !== TOWER_TOO_SMALL_NOTE || !slab) return d;
    return { ...d, note: slab.feasible ? d.note + SLAB_FITS_NOTE : slab.note };
  });
}
