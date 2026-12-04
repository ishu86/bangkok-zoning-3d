import * as maplibregl from 'maplibre-gl';
import { ringArea, toLocal } from '../engine/geo';
import type { Vec2 } from '../engine/types';
import { createEdgeLengths } from './edge-lengths';
import { areaWithRai, metres } from './format';
import type { Tip } from './tip';

const MIN_PLOT_CORNERS = 3;

export interface Coach {
  set(corners: Vec2[] | null): void;
}

const TITLE_INSIDE = 'Click corners · double-click to finish';
const TITLE_OUTSIDE = 'Outside ย.8';

export function createCoach(map: maplibregl.Map, tip: Tip, isInsideZone: (point: Vec2) => boolean): Coach {
  let corners: Vec2[] | null = null;
  let cursor: Vec2 | null = null;
  let pointer: { x: number; y: number } | null = null;
  const lengths = createEdgeLengths(map);

  const hintFor = (placed: number) => {
    if (placed === 0) return 'Esc cancels';
    if (placed < MIN_PLOT_CORNERS) return 'Backspace undoes · Esc cancels';
    return 'Enter finishes · Backspace undoes · Esc cancels';
  };

  const render = () => {
    if (!corners || !pointer) {
      tip.hide();
      lengths.clear();
      return;
    }
    const placed = corners.length;
    const path = cursor && placed > 0 ? [...corners, cursor] : corners;
    const rows: [string, string][] = [];
    if (placed > 0 && cursor) {
      const local = toLocal(path, { lon: path[0][0], lat: path[0][1] });
      const last = local[local.length - 1];
      const previous = local[local.length - 2];
      rows.push(['Edge', metres(Math.hypot(last[0] - previous[0], last[1] - previous[1]))]);
      if (local.length >= MIN_PLOT_CORNERS) rows.push(['Area', areaWithRai(Math.abs(ringArea(local)))]);
    }
    if (path.length > 1) lengths.show(path, false);
    else lengths.clear();
    const outside = cursor !== null && !isInsideZone(cursor);
    tip.show({ title: outside ? TITLE_OUTSIDE : TITLE_INSIDE, rows: rows.length ? rows : undefined, hint: hintFor(placed) }, pointer.x, pointer.y, 'coach');
  };

  map.on('mousemove', (event) => {
    cursor = [event.lngLat.lng, event.lngLat.lat];
    pointer = { x: event.originalEvent.clientX, y: event.originalEvent.clientY };
    if (corners) render();
  });
  map.getCanvas().addEventListener('mouseleave', () => {
    if (corners) tip.hide();
  });

  return {
    set(next) {
      corners = next;
      render();
    },
  };
}
