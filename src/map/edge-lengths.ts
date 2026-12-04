import * as maplibregl from 'maplibre-gl';
import { toLocal } from '../engine/geo';
import type { Vec2 } from '../engine/types';
import { metres } from './format';
import { pointUnder, sidebarBoxes } from './sidebars';

export interface EdgeLengths {
  show(path: Vec2[], isClosed: boolean): void;
  clear(): void;
}

const MIN_EDGE_ON_SCREEN_PX = 56;

export function createEdgeLengths(map: maplibregl.Map): EdgeLengths {
  const markers: { marker: maplibregl.Marker; element: HTMLElement }[] = [];
  let ends: [Vec2, Vec2][] = [];

  const hideShortEdges = () => {
    const sidebars = sidebarBoxes();
    const canvas = map.getCanvas().getBoundingClientRect();
    ends.forEach(([a, b], i) => {
      const from = map.project(a);
      const to = map.project(b);
      const tooShort = Math.hypot(to.x - from.x, to.y - from.y) < MIN_EDGE_ON_SCREEN_PX;
      const covered = pointUnder(sidebars, canvas.left + (from.x + to.x) / 2, canvas.top + (from.y + to.y) / 2);
      markers[i].element.style.display = tooShort || covered ? 'none' : '';
    });
  };

  const entry = (index: number) => {
    if (!markers[index]) {
      const element = document.createElement('div');
      element.className = 'edge-length';
      markers[index] = { element, marker: new maplibregl.Marker({ element, anchor: 'center' }).setLngLat([0, 0]).addTo(map) };
    }
    return markers[index];
  };

  map.on('move', hideShortEdges);
  map.on('moveend', hideShortEdges);
  document.addEventListener('transitionend', hideShortEdges);

  return {
    show(path, isClosed) {
      const local = toLocal(path, { lon: path[0][0], lat: path[0][1] });
      const edgeCount = isClosed ? path.length : path.length - 1;
      ends = [];
      for (let i = 0; i < edgeCount; i++) {
        const next = (i + 1) % path.length;
        const { marker, element } = entry(i);
        const text = metres(Math.hypot(local[next][0] - local[i][0], local[next][1] - local[i][1]));
        if (element.textContent !== text) element.textContent = text;
        marker.setLngLat([(path[i][0] + path[next][0]) / 2, (path[i][1] + path[next][1]) / 2]);
        ends.push([path[i], path[next]]);
      }
      for (const extra of markers.splice(edgeCount)) extra.marker.remove();
      hideShortEdges();
    },
    clear() {
      ends = [];
      for (const extra of markers.splice(0)) extra.marker.remove();
    },
  };
}
