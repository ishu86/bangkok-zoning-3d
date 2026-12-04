import * as maplibregl from 'maplibre-gl';
import type { Vec2 } from '../engine/types';
import { pointUnder, sidebarBoxes } from './sidebars';

export interface MapLabel {
  lonLat: Vec2;
  text: string;
  kind: 'road' | 'side' | 'frontage';
}

export interface LabelLayer {
  set(labels: MapLabel[]): void;
}

const MIN_LABEL_SPACING_PX = 120;
const MAX_LABELS = 4;
const LABEL_STYLE = `
div.maplibregl-marker.map-label[data-kind] {
  padding: 1px 6px;
  border: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  color: #475569;
  font: 500 10px/1.4 var(--font, system-ui, sans-serif);
  box-shadow: none;
}
div.maplibregl-marker.map-label[data-kind='frontage'] {
  background: rgba(31, 41, 55, 0.82);
  color: #fff;
}
`;
const CLAUSE_SEPARATOR = ' · ';
const CAMERA_THROTTLE_MS = 100;
const KIND_PRIORITY: Record<MapLabel['kind'], number> = { frontage: 0, road: 1, side: 2 };

export function createLabelLayer(map: maplibregl.Map): LabelLayer {
  document.head.appendChild(document.createElement('style')).textContent = LABEL_STYLE;
  const markers: { marker: maplibregl.Marker; element: HTMLElement; label: MapLabel }[] = [];
  let timer = 0;

  function declutter() {
    timer = 0;
    const placed: maplibregl.Point[] = [];
    const sidebars = sidebarBoxes();
    const canvas = map.getCanvas().getBoundingClientRect();
    const byPriority = [...markers].sort((a, b) => KIND_PRIORITY[a.label.kind] - KIND_PRIORITY[b.label.kind]);
    for (const { label, element } of byPriority) {
      const point = map.project(label.lonLat);
      const covered = pointUnder(sidebars, canvas.left + point.x, canvas.top + point.y);
      const crowded = covered || placed.length >= MAX_LABELS || placed.some((other) => Math.hypot(other.x - point.x, other.y - point.y) < MIN_LABEL_SPACING_PX);
      element.style.display = crowded ? 'none' : '';
      if (!crowded) placed.push(point);
    }
  }

  const declutterSoon = () => {
    if (!timer) timer = window.setTimeout(declutter, CAMERA_THROTTLE_MS);
  };
  map.on('move', declutterSoon);
  map.on('moveend', declutterSoon);
  document.addEventListener('transitionend', declutterSoon);

  return {
    set(labels) {
      labels.forEach((label, i) => {
        if (!markers[i]) {
          const element = document.createElement('div');
          const marker = new maplibregl.Marker({ element, anchor: 'center' }).setLngLat(label.lonLat).addTo(map);
          markers[i] = { marker, element, label };
        }
        const entry = markers[i];
        entry.label = label;
        entry.element.classList.add('map-label');
        if (entry.element.dataset.kind !== label.kind) entry.element.dataset.kind = label.kind;
        const shown = label.kind === 'frontage' ? label.text : label.text.split(CLAUSE_SEPARATOR)[0];
        if (entry.element.textContent !== shown) entry.element.textContent = shown;
        entry.element.title = label.text;
        entry.marker.setLngLat(label.lonLat);
      });
      for (const extra of markers.splice(labels.length)) extra.marker.remove();
      declutter();
    },
  };
}
