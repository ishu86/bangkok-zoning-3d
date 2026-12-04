import * as maplibregl from 'maplibre-gl';
import './onmap.css';
import { toLocal, toLonLat } from '../engine/geo';
import type { Vec2 } from '../engine/types';
import { boxUnder, pointUnder, sidebarBoxes } from './sidebars';

interface OnMapView {
  plotLonLat: Vec2[];
  roadEdges: number[];
  roadWidths: Record<number, number>;
  roadNames?: Record<number, string | null>;
  designHeightM: number | null;
  floors: number | null;
  selectedDesign: string | null;
}

export interface OnMap {
  update(view: OnMapView): void;
}

const MOVING_DECLUTTER_INTERVAL_MS = 150;
const FALLBACK_ROAD_NAME = 'Road';
const CHIP_OFFSET_PX = 30;
const CHIP_MIN_EDGE_PX = 60;
const DIM_CORNER_OFFSET_M = 3;
const DIM_MIN_LINE_PX = 24;
const DIM_TICK_PX = 6;
const DIM_TAG_GAP_PX = 10;
const COLLISION_PAD_PX = 3;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const padded = (r: DOMRect): Box => ({ left: r.left - COLLISION_PAD_PX, top: r.top - COLLISION_PAD_PX, right: r.right + COLLISION_PAD_PX, bottom: r.bottom + COLLISION_PAD_PX });
const centroid = (ring: Vec2[]): Vec2 => ring.reduce<Vec2>((sum, p) => [sum[0] + p[0] / ring.length, sum[1] + p[1] / ring.length], [0, 0]);

function createChip(): HTMLElement {
  const element = document.createElement('div');
  element.className = 'onmap-chip';
  return element;
}

export function mountOnMap(map: maplibregl.Map): OnMap {
  const host = document.getElementById('onmap-root')!;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'onmap-dim');
  svg.setAttribute('aria-hidden', 'true');
  const stem = document.createElementNS(svg.namespaceURI, 'path');
  svg.appendChild(stem);
  const tag = document.createElement('div');
  tag.className = 'onmap-tag';
  host.append(svg, tag);

  const chips = new Map<number, HTMLElement>();
  let view: OnMapView | null = null;
  let matrix: ArrayLike<number> | null = null;

  map.addLayer({
    id: 'onmap-projector',
    type: 'custom',
    renderingMode: '3d',
    onAdd() {},
    render(_gl, options) {
      matrix = options.defaultProjectionData.mainMatrix as ArrayLike<number>;
    },
  });

  const project = (lon: number, lat: number, altitudeM: number): { x: number; y: number } | null => {
    if (altitudeM === 0 || !matrix) {
      const point = map.project([lon, lat]);
      return { x: point.x, y: point.y };
    }
    const canvas = map.getCanvas();
    const m = maplibregl.MercatorCoordinate.fromLngLat([lon, lat], altitudeM);
    const w = matrix[3] * m.x + matrix[7] * m.y + matrix[11] * m.z + matrix[15];
    if (w <= 0) return null;
    const x = (matrix[0] * m.x + matrix[4] * m.y + matrix[8] * m.z + matrix[12]) / w;
    const y = (matrix[1] * m.x + matrix[5] * m.y + matrix[9] * m.z + matrix[13]) / w;
    return { x: (x * 0.5 + 0.5) * canvas.clientWidth, y: (0.5 - y * 0.5) * canvas.clientHeight };
  };

  const hide = (element: Element) => element.toggleAttribute('hidden', true);

  function layoutChips(shift: { x: number; y: number }, canvas: HTMLCanvasElement, sidebars: DOMRect[]) {
    const { plotLonLat, roadEdges, roadWidths, roadNames } = view!;
    const centre = centroid(plotLonLat);
    const centrePx = project(centre[0], centre[1], 0)!;
    const buildingBox = projectedBuildingBox(shift);
    const hostBox = host.getBoundingClientRect();
    for (const [edge, chip] of chips) {
      const a = plotLonLat[edge];
      const b = plotLonLat[(edge + 1) % plotLonLat.length];
      if (!roadEdges.includes(edge) || !a || !b) {
        chip.remove();
        chips.delete(edge);
        continue;
      }
      const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const from = project(a[0], a[1], 0)!;
      const to = project(b[0], b[1], 0)!;
      const midPx = project(mid[0], mid[1], 0)!;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      const normalX = -(to.y - from.y) / (length || 1);
      const normalY = (to.x - from.x) / (length || 1);
      const away = Math.sign(normalX * (midPx.x - centrePx.x) + normalY * (midPx.y - centrePx.y)) || 1;
      const x = midPx.x + normalX * away * CHIP_OFFSET_PX;
      const y = midPx.y + normalY * away * CHIP_OFFSET_PX;
      const onScreen = x > 0 && y > 0 && x < canvas.clientWidth && y < canvas.clientHeight;
      chip.toggleAttribute('hidden', !onScreen || length < CHIP_MIN_EDGE_PX);
      const name = (roadNames?.[edge] || FALLBACK_ROAD_NAME).replace(/\bRoad$/, 'Rd');
      const text = name + ' · ' + roadWidths[edge] + ' m';
      if (chip.textContent !== text) chip.textContent = text;
      chip.style.transform = 'translate(' + (x + shift.x) + 'px,' + (y + shift.y) + 'px) translate(-50%,-50%)';
      chip.classList.remove('onmap-over');
      if (chip.hidden) continue;
      const rect = chip.getBoundingClientRect();
      if (boxUnder(sidebars, rect)) {
        chip.toggleAttribute('hidden', true);
        continue;
      }
      if (buildingBox) {
        const local = { left: rect.left - hostBox.left, top: rect.top - hostBox.top, right: rect.right - hostBox.left, bottom: rect.bottom - hostBox.top };
        chip.classList.toggle('onmap-over', overlaps(local, buildingBox));
      }
    }
  }

  function projectedBuildingBox(shift: { x: number; y: number }): Box | null {
    const { plotLonLat, designHeightM } = view!;
    if (!designHeightM) return null;
    const points = plotLonLat.flatMap((p) => [project(p[0], p[1], 0), project(p[0], p[1], designHeightM)]).filter((p): p is { x: number; y: number } => !!p);
    if (!points.length) return null;
    const xs = points.map((p) => p.x + shift.x);
    const ys = points.map((p) => p.y + shift.y);
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
  }

  function layoutDimension(shift: { x: number; y: number }, canvas: HTMLCanvasElement, sidebars: DOMRect[]) {
    const { plotLonLat, designHeightM, floors } = view!;
    if (!designHeightM || plotLonLat.length < 3) {
      hide(svg);
      hide(tag);
      return;
    }
    const centre = centroid(plotLonLat);
    const origin = { lon: centre[0], lat: centre[1] };
    const corner = plotLonLat.reduce((best, p) => (project(p[0], p[1], 0)!.x > project(best[0], best[1], 0)!.x ? p : best));
    const [out] = toLocal([corner], origin);
    const reach = Math.hypot(out[0], out[1]) || 1;
    const [placed] = toLonLat([[out[0] + (out[0] / reach) * DIM_CORNER_OFFSET_M, out[1] + (out[1] / reach) * DIM_CORNER_OFFSET_M]], origin);
    const base = project(placed[0], placed[1], 0)!;
    const top = project(placed[0], placed[1], designHeightM);
    const inside = base.x > 0 && base.x < canvas.clientWidth && base.y > 0 && base.y < canvas.clientHeight && !pointUnder(sidebars, base.x + shift.x, base.y + shift.y);
    if (!top || !inside) {
      hide(svg);
      hide(tag);
      return;
    }
    const drawn = Math.hypot(top.x - base.x, top.y - base.y) >= DIM_MIN_LINE_PX;
    svg.toggleAttribute('hidden', !drawn);
    if (drawn) {
      const t = DIM_TICK_PX;
      const [bx, by, tx, ty] = [base.x + shift.x, base.y + shift.y, top.x + shift.x, top.y + shift.y];
      stem.setAttribute('d', 'M' + bx + ' ' + by + 'L' + tx + ' ' + ty + 'M' + (bx - t) + ' ' + by + 'h' + 2 * t + 'M' + (tx - t) + ' ' + ty + 'h' + 2 * t);
    }
    const html = '<b>' + Math.round(designHeightM) + ' m</b>' + (floors ? '<span>' + floors + (floors === 1 ? ' floor' : ' floors') + '</span>' : '');
    if (tag.dataset.html !== html) {
      tag.dataset.html = html;
      tag.innerHTML = html;
    }
    tag.removeAttribute('hidden');
    const anchorX = drawn ? (base.x + top.x) / 2 : base.x;
    const anchorY = drawn ? (base.y + top.y) / 2 : base.y;
    const flip = anchorX + DIM_TAG_GAP_PX + tag.offsetWidth > canvas.clientWidth;
    const left = flip ? anchorX - DIM_TAG_GAP_PX - tag.offsetWidth : anchorX + DIM_TAG_GAP_PX;
    tag.style.transform = 'translate(' + (left + shift.x) + 'px,' + (anchorY + shift.y) + 'px) translateY(-50%)';
    if (boxUnder(sidebars, tag.getBoundingClientRect())) hide(tag);
  }

  function declutter(sidebars: DOMRect[]) {
    const placed: Box[] = [];
    for (const element of [...chips.values(), tag]) {
      if (!element.hidden) placed.push(padded(element.getBoundingClientRect()));
    }
    for (const selector of ['.map-label:not([data-kind="frontage"])', '.edge-length']) {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || element.style.display === 'none') continue;
        const box = padded(rect);
        const blocked = boxUnder(sidebars, rect) || placed.some((other) => overlaps(box, other));
        element.classList.toggle('onmap-occluded', blocked);
        if (!blocked) placed.push(box);
      }
    }
  }

  function layout() {
    if (!view) return;
    const canvas = map.getCanvas();
    const canvasBox = canvas.getBoundingClientRect();
    const hostBox = host.getBoundingClientRect();
    const shift = { x: canvasBox.left - hostBox.left, y: canvasBox.top - hostBox.top };
    const sidebars = sidebarBoxes();
    layoutChips(shift, canvas, sidebars);
    layoutDimension(shift, canvas, sidebars);
    const now = performance.now();
    if (map.isMoving() && now - lastDeclutterAt < MOVING_DECLUTTER_INTERVAL_MS) return;
    lastDeclutterAt = now;
    declutter(sidebars);
  }

  let lastDeclutterAt = 0;
  map.on('render', layout);
  map.on('moveend', layout);
  document.addEventListener('transitionend', layout);

  return {
    update(next) {
      view = next;
      for (const edge of next.roadEdges) {
        if (chips.has(edge)) continue;
        const chip = createChip();
        chips.set(edge, chip);
        host.appendChild(chip);
      }
      layout();
    },
  };
}
