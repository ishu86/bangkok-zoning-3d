import * as maplibregl from 'maplibre-gl';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { distToSegment, pointInMultiPoly, pointInRing } from '../engine/geo';
import type { Design, EdgeSetback, EnvelopeStage, Floor, FloorUse, MultiPoly, Regime, RegimeEnvelope, Ring, RuleStep, Vec2 } from '../engine/types';
import { USE_COLOURS } from '../ui/palette';
import { SCENE_COLOURS, SUN } from './palette';

export interface SceneInput {
  origin: { lon: number; lat: number };
  plot: Ring;
  envelopes: RegimeEnvelope[];
  selectedRegime?: Regime | null;
  designs: Design[];
  selectedDesign: string | null;
  step?: RuleStep | null;
}

export type PickResult =
  | { kind: 'floor'; floor: Floor; lastLevel: number }
  | { kind: 'setback'; setback: EdgeSetback }
  | { kind: 'open-space' }
  | { kind: 'envelope'; heightM: number };

const HEIGHT_RULE_IDS = new Set(['height-vs-road', 'highrise-threshold']);

const MAX_DISPLAY_HEIGHT_M = 250;
const ENVELOPE_CAP_FACTOR = 1.3;
const WALL_SEGMENT_M = 3;
const TOP_GRID_M = 3;
const MAX_TOP_CELLS = 40000;
const BOUNDARY_PROBE_M = 0.05;
const GROUND_Z_M = 0.04;
const SETBACK_LINE_Z_M = 0.2;
const SETBACK_STRIP_Z_M = 0.12;
const ENVELOPE_ALPHA = 0.09;
const ENVELOPE_ALPHA_HIGHLIGHT = 0.3;
const ENVELOPE_LINE_ALPHA = 0.8;
const NO_CLAMP = 1e6;
const UNCAPPED_STEP_HEIGHT_M = 70;
const GROW_MS = 400;
const GROW_START_SCALE = 0.02;
const TREE_CAP = 40;
const TREE_AREA_PER_TREE_M2 = 45;
const TREE_CANDIDATES = 600;
const TREE_EDGE_CLEARANCE_M = 2;
const TREE_BUILDING_CLEARANCE_M = 3;
const TREE_SPACING_M = 4.5;
const TRUNK_HEIGHT_M = 2.4;
const RENDER_ORDER_GROUND = 5;
const RENDER_ORDER_STRIP = 6;
const RENDER_ORDER_ENVELOPE = 10;
const RENDER_ORDER_OUTLINE = 11;
const RENDER_ORDER_SETBACK = 12;

const FACADE_MODE: Record<FloorUse, number> = { residential: 0, office: 0, hotel: 0, parking: 1, lobby: 2 };

const FACADE_FRAGMENT = `
float facadeWall = 1.0 - step(0.5, abs(vFacadeNz));
float zl = 1.0 - vFacadeUv.y;
float facadeGlass = 0.0;
vec3 useCol = diffuseColor.rgb;
vec3 roofCol = mix(useCol, vec3(0.42, 0.58, 0.88), 0.7);
vec3 wallCol = useCol;
if (uMode < 0.5 || uMode > 1.5) {
  float lobby = step(1.5, uMode);
  float bay = mix(3.0, 2.4, lobby);
  float sillTop = mix(0.9, 0.35, lobby);
  float dx = abs(fract(vFacadeUv.x / bay + 0.5) - 0.5) * bay;
  float mull = 1.0 - smoothstep(0.05, 0.1, dx);
  float sill = 1.0 - smoothstep(sillTop - 0.05, sillTop + 0.05, zl);
  facadeGlass = (1.0 - mull) * (1.0 - sill);
  vec3 plate = mix(useCol, vec3(0.93), 0.55);
  vec3 glass = mix(vec3(0.11, 0.18, 0.26), useCol * 0.12, 0.3);
  glass += vec3(0.05, 0.07, 0.09) * smoothstep(0.0, 70.0, vFacadeP.z);
  glass += lobby * vec3(0.16, 0.09, 0.035);
  wallCol = mix(plate, glass, facadeGlass);
} else {
  float slat = smoothstep(0.3, 0.5, fract(zl * 2.2));
  float slab = 1.0 - smoothstep(0.3, 0.4, zl);
  vec3 concrete = mix(useCol, vec3(0.6), 0.55);
  wallCol = mix(concrete * (0.7 + 0.3 * slat), concrete * 1.18, slab);
}
float groundAo = mix(0.5, 1.0, smoothstep(0.0, 3.5, vFacadeP.z));
diffuseColor.rgb = mix(roofCol, wallCol * groundAo, facadeWall);
`;

const facadeMaterials = new Map<FloorUse, THREE.MeshStandardMaterial>();

function facadeMaterialFor(use: FloorUse): THREE.MeshStandardMaterial {
  let material = facadeMaterials.get(use);
  if (material) return material;
  material = new THREE.MeshStandardMaterial({
    color: USE_COLOURS[use],
    roughness: 0.6,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMode = { value: FACADE_MODE[use] };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFacadeP;\nvarying vec2 vFacadeUv;\nvarying float vFacadeNz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacadeP = position;\nvFacadeUv = uv;\nvFacadeNz = normal.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uMode;\nvarying vec3 vFacadeP;\nvarying vec2 vFacadeUv;\nvarying float vFacadeNz;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FACADE_FRAGMENT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.6, 0.16, facadeGlass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.0, 0.25, facadeGlass);');
  };
  material.customProgramCacheKey = () => 'facade';
  facadeMaterials.set(use, material);
  return material;
}

const ENVELOPE_VERTEX = `
varying float vHeight;
void main() {
  vHeight = position.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ENVELOPE_FRAGMENT = `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uFade;
uniform float uTop;
uniform float uClamp;
varying float vHeight;
void main() {
  float t = clamp(vHeight / uTop, 0.0, 1.0);
  float clampFade = 1.0 - smoothstep(0.8, 1.0, vHeight / uClamp);
  gl_FragColor = vec4(uColor, uAlpha * (1.0 - uFade * t) * clampFade);
}
`;

function envelopeMaterial(colour: number, alpha: number, fade: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colour) },
      uAlpha: { value: alpha },
      uFade: { value: fade },
      uTop: { value: MAX_DISPLAY_HEIGHT_M },
      uClamp: { value: NO_CLAMP },
    },
    vertexShader: ENVELOPE_VERTEX,
    fragmentShader: ENVELOPE_FRAGMENT,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

const envelopeFillMaterial = envelopeMaterial(SCENE_COLOURS.envelope, ENVELOPE_ALPHA, 0.85);
const envelopeLineMaterial = envelopeMaterial(SCENE_COLOURS.envelopeLine, ENVELOPE_LINE_ALPHA, 0.5);

const HATCH_FRAGMENT = `
uniform vec3 uColor;
uniform float uAlpha;
varying float vHeight;
varying vec2 vXY;
void main() {
  float stripe = smoothstep(0.42, 0.5, abs(fract((vXY.x + vXY.y) / 1.3) - 0.5) * 2.0);
  gl_FragColor = vec4(uColor, uAlpha * (0.3 + 0.7 * stripe));
}
`;

const HATCH_VERTEX = `
varying float vHeight;
varying vec2 vXY;
void main() {
  vHeight = position.z;
  vXY = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

function hatchMaterial(colour: number, alpha: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(colour) }, uAlpha: { value: alpha } },
    vertexShader: HATCH_VERTEX,
    fragmentShader: HATCH_FRAGMENT,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

const stripMaterials = { road: hatchMaterial(SCENE_COLOURS.setbackRoad, 0.5), side: hatchMaterial(SCENE_COLOURS.setbackSide, 0.32) };
const stripHighlightMaterial = hatchMaterial(SCENE_COLOURS.highlight, 0.6);
const setbackLineMaterials = {
  road: new THREE.LineBasicMaterial({ color: SCENE_COLOURS.setbackRoad, transparent: true, opacity: 0.85, depthWrite: false }),
  side: new THREE.LineBasicMaterial({ color: SCENE_COLOURS.setbackSide, transparent: true, opacity: 0.7, depthWrite: false }),
};
const setbackLineHighlightMaterial = new THREE.LineBasicMaterial({ color: SCENE_COLOURS.highlight, transparent: true, depthWrite: false });
const floorLineMaterial = new THREE.LineBasicMaterial({ color: SCENE_COLOURS.floorPlate, transparent: true, opacity: 0.55, depthWrite: false });
const groundMaterial = new THREE.MeshBasicMaterial({
  color: SCENE_COLOURS.ground,
  transparent: true,
  opacity: 0.92,
  side: THREE.DoubleSide,
  depthWrite: false,
  toneMapped: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});
const crownMaterial = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
const trunkMaterial = new THREE.MeshStandardMaterial({ color: SCENE_COLOURS.trunk, roughness: 1, flatShading: true });
const crownGeometry = new THREE.IcosahedronGeometry(1, 0).scale(2.3, 2.3, 2.7).translate(0, 0, TRUNK_HEIGHT_M + 1.6);
const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.24, TRUNK_HEIGHT_M + 0.6, 5).rotateX(Math.PI / 2).translate(0, 0, (TRUNK_HEIGHT_M + 0.6) / 2);
crownGeometry.userData.shared = true;
trunkGeometry.userData.shared = true;

function boundaryHeight(envelope: EnvelopeStage, point: Vec2, normal: Vec2, cap: number): number {
  const probe = (sign: number): Vec2 => [
    point[0] + sign * normal[0] * BOUNDARY_PROBE_M,
    point[1] + sign * normal[1] * BOUNDARY_PROBE_M,
  ];
  const height = Math.max(envelope.heightAt(probe(1)), envelope.heightAt(probe(-1)));
  return Math.min(height, cap);
}

function addWalls(envelope: EnvelopeStage, cap: number, positions: number[], outline: number[]) {
  const line = (a: [number, number, number], b: [number, number, number]) => outline.push(...a, ...b);
  const vertex = (x: number, y: number, z: number) => positions.push(x, y, z);
  for (const polygon of envelope.base) {
    for (const ring of polygon) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (length === 0) continue;
        const normal: Vec2 = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
        const pieces = Math.max(1, Math.ceil(length / WALL_SEGMENT_M));
        let previous: Vec2 = a;
        let previousHeight = boundaryHeight(envelope, previous, normal, cap);
        line([a[0], a[1], 0], [a[0], a[1], previousHeight]);
        for (let k = 1; k <= pieces; k++) {
          const t = k / pieces;
          const next: Vec2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const nextHeight = boundaryHeight(envelope, next, normal, cap);
          vertex(previous[0], previous[1], 0);
          vertex(next[0], next[1], 0);
          vertex(next[0], next[1], nextHeight);
          vertex(previous[0], previous[1], 0);
          vertex(next[0], next[1], nextHeight);
          vertex(previous[0], previous[1], previousHeight);
          line([previous[0], previous[1], 0], [next[0], next[1], 0]);
          line([previous[0], previous[1], previousHeight], [next[0], next[1], nextHeight]);
          previous = next;
          previousHeight = nextHeight;
        }
      }
    }
  }
}

function addTop(envelope: EnvelopeStage, cap: number, positions: number[]) {
  const xs = envelope.base.flatMap((polygon) => polygon[0].map((p) => p[0]));
  const ys = envelope.base.flatMap((polygon) => polygon[0].map((p) => p[1]));
  if (xs.length === 0) return;
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX;
  const depth = Math.max(...ys) - minY;
  const step = Math.max(TOP_GRID_M, Math.sqrt((width * depth) / MAX_TOP_CELLS));
  const columns = Math.ceil(width / step);
  const rows = Math.ceil(depth / step);
  const cache = new Map<number, number>();
  const heightAtGrid = (column: number, row: number, fallback: () => number): number => {
    const key = row * (columns + 1) + column;
    let height = cache.get(key);
    if (height === undefined) {
      height = envelope.heightAt([minX + column * step, minY + row * step]);
      cache.set(key, height);
    }
    return Math.min(height > 0 ? height : fallback(), cap);
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const centre: Vec2 = [minX + (column + 0.5) * step, minY + (row + 0.5) * step];
      if (!pointInMultiPoly(centre, envelope.base)) continue;
      const fallback = () => Math.min(envelope.heightAt(centre), cap);
      const corner = (c: number, r: number): [number, number, number] => [
        minX + c * step,
        minY + r * step,
        heightAtGrid(c, r, fallback),
      ];
      const v00 = corner(column, row);
      const v10 = corner(column + 1, row);
      const v11 = corner(column + 1, row + 1);
      const v01 = corner(column, row + 1);
      for (const v of [v00, v10, v11, v00, v11, v01]) positions.push(v[0], v[1], v[2]);
    }
  }
}

function buildEnvelope(envelope: EnvelopeStage, cap: number): THREE.Group {
  const positions: number[] = [];
  const outline: number[] = [];
  addWalls(envelope, cap, positions, outline);
  addTop(envelope, cap, positions);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mesh = new THREE.Mesh(geometry, envelopeFillMaterial);
  mesh.renderOrder = RENDER_ORDER_ENVELOPE;
  mesh.frustumCulled = false;
  const outlineGeometry = new THREE.BufferGeometry();
  outlineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(outline, 3));
  const lines = new THREE.LineSegments(outlineGeometry, envelopeLineMaterial);
  lines.renderOrder = RENDER_ORDER_OUTLINE;
  lines.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh, lines);
  const top = Math.min(envelope.maxHeightM, cap);
  const clamp = envelope.maxHeightM > cap ? cap : NO_CLAMP;
  for (const material of [envelopeFillMaterial, envelopeLineMaterial]) {
    material.uniforms.uTop.value = Math.max(top, 1);
    material.uniforms.uClamp.value = clamp;
  }
  return group;
}

interface SetbackHandle {
  ruleId: string;
  kind: 'road' | 'side';
  line: THREE.Line;
  strip: THREE.Mesh;
  setback: EdgeSetback;
  quad: Ring;
}

function buildSetbacks(plot: Ring, envelope: RegimeEnvelope): { group: THREE.Group; handles: SetbackHandle[] } {
  const group = new THREE.Group();
  const handles: SetbackHandle[] = [];
  for (const setback of envelope.setbacks) {
    if (setback.distanceM <= 0) continue;
    const a = plot[setback.edge];
    const b = plot[(setback.edge + 1) % plot.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length === 0) continue;
    const nx = (-(b[1] - a[1]) / length) * setback.distanceM;
    const ny = ((b[0] - a[0]) / length) * setback.distanceM;
    const lineGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(a[0] + nx, a[1] + ny, SETBACK_LINE_Z_M),
      new THREE.Vector3(b[0] + nx, b[1] + ny, SETBACK_LINE_Z_M),
    ]);
    const line = new THREE.Line(lineGeometry, setbackLineMaterials[setback.kind]);
    line.renderOrder = RENDER_ORDER_SETBACK;
    line.frustumCulled = false;
    const stripGeometry = new THREE.BufferGeometry();
    const corners = [
      [a[0], a[1]],
      [b[0], b[1]],
      [b[0] + nx, b[1] + ny],
      [a[0] + nx, a[1] + ny],
    ];
    stripGeometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 0, 2, 3].flatMap((i) => [...corners[i], SETBACK_STRIP_Z_M]), 3));
    const strip = new THREE.Mesh(stripGeometry, stripMaterials[setback.kind]);
    strip.renderOrder = RENDER_ORDER_STRIP;
    strip.frustumCulled = false;
    group.add(line, strip);
    handles.push({ ruleId: setback.ruleId, kind: setback.kind, line, strip, setback, quad: corners as Ring });
  }
  return { group, handles };
}

function shapeFromPolygon(polygon: MultiPoly[number]): THREE.Shape {
  const toVectors = (ring: Ring) => ring.map(([x, y]) => new THREE.Vector2(x, y));
  const shape = new THREE.Shape(toVectors(polygon[0]));
  shape.holes = polygon.slice(1).map((hole) => new THREE.Path(toVectors(hole)));
  return shape;
}

function buildGround(plot: Ring): THREE.Mesh {
  const geometry = new THREE.ShapeGeometry(shapeFromPolygon([plot]));
  geometry.translate(0, 0, GROUND_Z_M);
  const mesh = new THREE.Mesh(geometry, groundMaterial);
  mesh.renderOrder = RENDER_ORDER_GROUND;
  mesh.frustumCulled = false;
  return mesh;
}

function halton(index: number, base: number): number {
  let result = 0;
  let fraction = 1 / base;
  for (let i = index; i > 0; i = Math.floor(i / base)) {
    result += (i % base) * fraction;
    fraction /= base;
  }
  return result;
}

function ringSegments(rings: Ring[]): [Vec2, Vec2][] {
  return rings.flatMap((ring) => ring.map((a, i) => [a, ring[(i + 1) % ring.length]] as [Vec2, Vec2]));
}

function treePositions(plot: Ring, design: Design): Vec2[] {
  const footprintFloor = design.floors.reduce((best, floor) => (floor.areaM2 > best.areaM2 ? floor : best), design.floors[0]);
  if (!footprintFloor) return [];
  const footprint = footprintFloor.footprint;
  const wanted = Math.min(TREE_CAP, Math.round(design.openSpaceM2 / TREE_AREA_PER_TREE_M2));
  const plotSegments = ringSegments([plot]);
  const buildingSegments = ringSegments(footprint.flat());
  const xs = plot.map((p) => p[0]);
  const ys = plot.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const width = Math.max(...xs) - minX;
  const depth = Math.max(...ys) - minY;
  const placed: Vec2[] = [];
  for (let i = 1; i <= TREE_CANDIDATES && placed.length < wanted; i++) {
    const p: Vec2 = [minX + halton(i, 2) * width, minY + halton(i, 3) * depth];
    if (!pointInRing(p, plot)) continue;
    if (plotSegments.some(([a, b]) => distToSegment(p, a, b) < TREE_EDGE_CLEARANCE_M)) continue;
    if (pointInMultiPoly(p, footprint)) continue;
    if (buildingSegments.some(([a, b]) => distToSegment(p, a, b) < TREE_BUILDING_CLEARANCE_M)) continue;
    if (placed.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < TREE_SPACING_M)) continue;
    placed.push(p);
  }
  return placed;
}

const treeMatrix = new THREE.Matrix4();
const treePosition = new THREE.Vector3();
const treeQuaternion = new THREE.Quaternion();
const treeScale = new THREE.Vector3();
const treeColour = new THREE.Color();

function buildTrees(plot: Ring, design: Design): THREE.Group {
  const group = new THREE.Group();
  const positions = treePositions(plot, design);
  if (positions.length === 0) return group;
  const crowns = new THREE.InstancedMesh(crownGeometry, crownMaterial, positions.length);
  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, positions.length);
  positions.forEach((p, i) => {
    const size = 0.8 + 0.5 * halton(i + 7, 5);
    treeQuaternion.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, halton(i + 3, 7) * Math.PI * 2);
    treePosition.set(p[0], p[1], GROUND_Z_M);
    treeScale.set(size, size, size);
    treeMatrix.compose(treePosition, treeQuaternion, treeScale);
    crowns.setMatrixAt(i, treeMatrix);
    trunks.setMatrixAt(i, treeMatrix);
    crowns.setColorAt(i, treeColour.setHex(SCENE_COLOURS.tree[i % SCENE_COLOURS.tree.length]));
  });
  crowns.frustumCulled = false;
  trunks.frustumCulled = false;
  group.add(trunks, crowns);
  return group;
}

function buildDesign(design: Design): THREE.Group {
  const group = new THREE.Group();
  const lines: number[] = [];
  const ringLoop = (ring: Ring, z: number) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      lines.push(a[0], a[1], z, b[0], b[1], z);
    }
  };
  const byUse = new Map<FloorUse, THREE.BufferGeometry[]>();
  for (const floor of design.floors) {
    for (const polygon of floor.footprint) {
      const geometry = new THREE.ExtrudeGeometry(shapeFromPolygon(polygon), { depth: floor.heightM, bevelEnabled: false });
      geometry.translate(0, 0, floor.z0);
      byUse.set(floor.use, [...(byUse.get(floor.use) ?? []), geometry]);
      for (const ring of polygon) {
        ringLoop(ring, floor.z0);
        ringLoop(ring, floor.z0 + floor.heightM);
      }
    }
  }
  for (const [use, geometries] of byUse) {
    const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    if (geometries.length > 1) geometries.forEach((g) => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, facadeMaterialFor(use));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const floorLines = new THREE.LineSegments(lineGeometry, floorLineMaterial);
  floorLines.renderOrder = RENDER_ORDER_OUTLINE - 1;
  floorLines.frustumCulled = false;
  group.add(floorLines);
  return group;
}

function disposeChildren(group: THREE.Group) {
  group.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    else if ((object instanceof THREE.Mesh || object instanceof THREE.Line) && !object.geometry.userData.shared) object.geometry.dispose();
  });
  group.clear();
}

function stepCap(envelope: RegimeEnvelope): number {
  const top = envelope.stage('height').maxHeightM;
  return Number.isFinite(top) ? top : UNCAPPED_STEP_HEIGHT_M;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function designKey(design: Design): string {
  return design.id + '|' + design.regime + '|' + (design.floors[design.floors.length - 1]?.use ?? '');
}

export function pickEnvelope(envelopes: RegimeEnvelope[], regime?: Regime | null): RegimeEnvelope | undefined {
  return envelopes.find((e) => e.regime === regime && e.allowed) ?? envelopes.find((e) => e.allowed);
}

export class ThreeLayer implements maplibregl.CustomLayerInterface {
  readonly id = 'plot-3d';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  private map: maplibregl.Map | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly content = new THREE.Group();
  private readonly model = new THREE.Matrix4();
  private setbackHandles: SetbackHandle[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private designMeshes: THREE.Mesh[] = [];
  private envelopeMesh: THREE.Mesh | null = null;
  private plot: Ring = [];
  private shownDesign: Design | null = null;
  private highlighted: string | null = null;
  private designGroup: THREE.Group | null = null;
  private growGroup: THREE.Group | null = null;
  private lastGrowKey = '';
  private stepping = false;
  private growStartedAt = 0;
  private growing = false;

  constructor() {
    this.scene.add(this.content);
    this.scene.add(new THREE.HemisphereLight(SCENE_COLOURS.sky, SCENE_COLOURS.bounce, 1.3));
    const sun = new THREE.DirectionalLight(SCENE_COLOURS.sunlight, 2.6);
    const azimuth = (SUN.azimuthDeg * Math.PI) / 180;
    const polar = (SUN.polarDeg * Math.PI) / 180;
    sun.position.set(Math.sin(azimuth) * Math.sin(polar), Math.cos(azimuth) * Math.sin(polar), Math.cos(polar));
    this.scene.add(sun);
    this.scene.environmentIntensity = 0.5;
  }

  onAdd(map: maplibregl.Map, gl: WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    const generator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    generator.dispose();
  }

  onRemove() {
    disposeChildren(this.content);
    this.scene.environment?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.map = null;
  }

  render(_gl: WebGL2RenderingContext, options: maplibregl.CustomRenderMethodInput) {
    if (!this.renderer) return;
    if (this.growing && this.growGroup) {
      const progress = Math.min(1, (performance.now() - this.growStartedAt) / GROW_MS);
      this.growGroup.scale.z = GROW_START_SCALE + (1 - GROW_START_SCALE) * easeOutCubic(progress);
      if (progress >= 1) this.growing = false;
      else this.map?.triggerRepaint();
    }
    this.camera.projectionMatrix.fromArray(options.defaultProjectionData.mainMatrix as ArrayLike<number>).multiply(this.model);
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }

  pick(point: { x: number; y: number }): PickResult | null {
    const canvas = this.map?.getCanvas();
    if (!canvas || this.plot.length === 0) return null;
    const ndcX = (point.x / canvas.clientWidth) * 2 - 1;
    const ndcY = 1 - (point.y / canvas.clientHeight) * 2;
    const inverse = this.camera.projectionMatrixInverse;
    const origin = new THREE.Vector3(ndcX, ndcY, -1).applyMatrix4(inverse);
    const direction = new THREE.Vector3(ndcX, ndcY, 1).applyMatrix4(inverse).sub(origin).normalize();
    this.content.updateMatrixWorld(true);
    this.raycaster.set(origin, direction);
    const design = this.shownDesign;
    if (design && this.designMeshes.length > 0) {
      const hit = this.raycaster.intersectObjects(this.designMeshes, false)[0];
      if (hit) {
        const local = hit.object.worldToLocal(hit.point.clone());
        const floors = design.floors;
        const atHeight = floors.filter((f) => local.z >= f.z0 - 1e-6 && local.z <= f.z0 + f.heightM + 1e-6);
        const floor = atHeight.find((f) => pointInMultiPoly([local.x, local.y], f.footprint)) ?? atHeight[0] ?? floors[floors.length - 1];
        return { kind: 'floor', floor, lastLevel: Math.max(...floors.map((f) => f.level)) };
      }
    }
    if (direction.z < 0) {
      const t = -origin.z / direction.z;
      const ground: Vec2 = [origin.x + direction.x * t, origin.y + direction.y * t];
      const handle = this.setbackHandles.find((h) => pointInRing(ground, h.quad));
      if (handle) return { kind: 'setback', setback: handle.setback };
      if (design && pointInRing(ground, this.plot)) return { kind: 'open-space' };
    }
    if (this.envelopeMesh) {
      const hit = this.raycaster.intersectObject(this.envelopeMesh, false)[0];
      if (hit) return { kind: 'envelope', heightM: hit.point.z };
    }
    return null;
  }

  setHighlight(ruleId: string | null) {
    this.highlighted = ruleId;
    const heightRule = ruleId !== null && HEIGHT_RULE_IDS.has(ruleId);
    envelopeFillMaterial.uniforms.uAlpha.value = heightRule || this.stepping ? ENVELOPE_ALPHA_HIGHLIGHT : ENVELOPE_ALPHA;
    for (const handle of this.setbackHandles) {
      const on = ruleId !== null && handle.ruleId === ruleId;
      handle.strip.material = on ? stripHighlightMaterial : stripMaterials[handle.kind];
      handle.line.material = on ? setbackLineHighlightMaterial : setbackLineMaterials[handle.kind];
    }
    this.map?.triggerRepaint();
  }

  setScene(input: SceneInput) {
    disposeChildren(this.content);
    this.setbackHandles = [];
    this.designGroup = null;
    this.designMeshes = [];
    this.envelopeMesh = null;
    this.plot = input.plot;
    this.shownDesign = null;
    const mercator = maplibregl.MercatorCoordinate.fromLngLat([input.origin.lon, input.origin.lat], 0);
    const scale = mercator.meterInMercatorCoordinateUnits();
    this.model.makeTranslation(mercator.x, mercator.y, mercator.z).scale(new THREE.Vector3(scale, -scale, scale));

    const shown = pickEnvelope(input.envelopes, input.selectedRegime);
    const step = shown && input.step ? input.step : null;
    this.stepping = step !== null;
    const design = step ? undefined : input.designs.find((d) => d.id === input.selectedDesign && d.feasible);
    if (design) {
      this.content.add(buildGround(input.plot), buildTrees(input.plot, design));
      this.designGroup = buildDesign(design);
      this.shownDesign = design;
      this.designMeshes = this.designGroup.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
      this.content.add(this.designGroup);
    }
    this.growGroup = this.designGroup;
    if (shown) {
      const cap = step ? stepCap(shown) : design ? Math.min(MAX_DISPLAY_HEIGHT_M, design.heightM * ENVELOPE_CAP_FACTOR) : MAX_DISPLAY_HEIGHT_M;
      const envelopeGroup = buildEnvelope(step ? shown.stage(step) : shown, cap);
      this.envelopeMesh = envelopeGroup.children[0] as THREE.Mesh;
      this.content.add(envelopeGroup);
      if (step) this.growGroup = envelopeGroup;
      if (step !== 'plot') {
        const setbacks = buildSetbacks(input.plot, shown);
        this.setbackHandles = setbacks.handles;
        this.content.add(setbacks.group);
      }
    }
    const growKey = step ? 'step|' + step : design ? designKey(design) : '';
    if (growKey !== this.lastGrowKey) {
      this.lastGrowKey = growKey;
      this.growStartedAt = performance.now();
      this.growing = !prefersReducedMotion();
    }
    if (growKey === '') this.growing = false;
    if (this.growing && this.growGroup) this.growGroup.scale.z = GROW_START_SCALE;
    this.setHighlight(this.highlighted);
  }
}
