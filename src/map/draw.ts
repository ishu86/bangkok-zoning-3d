import * as maplibregl from 'maplibre-gl';
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { ensureCCW } from '../engine/geo';
import type { Vec2 } from '../engine/types';

export interface DrawHandlers {
  onEdit(ring: Vec2[]): void;
  onDrawn(ring: Vec2[]): void;
  onProgress(corners: Vec2[] | null): void;
}

export interface DrawController {
  showPlot(ring: Vec2[]): void;
  startRedraw(): void;
  isEditing(): boolean;
  isDrawing(): boolean;
}

const PLOT_BLUE = '#2563eb';
const TYPING_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const DRAWING_PLACEHOLDER_COPIES = 3;
const MIN_PLOT_CORNERS = 3;
const DOUBLE_CLICK_ZOOM_RESTORE_MS = 400;

const closedRing = (ring: Vec2[]): Vec2[] => [...ring, ring[0]];
const openRing = (ring: number[][]): Vec2[] => ring.slice(0, -1) as Vec2[];
const samePoint = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1];
const COORDINATE_DECIMALS = 9;

export function tidyRing(ring: Vec2[]): Vec2[] {
  const rounded = ring.map(([lon, lat]) => [Number(lon.toFixed(COORDINATE_DECIMALS)), Number(lat.toFixed(COORDINATE_DECIMALS))] as Vec2);
  return rounded.filter((point, i) => !samePoint(point, rounded[(i + 1) % rounded.length]));
}

function placedCorners(coordinates: number[][]): Vec2[] {
  const open = coordinates.slice(0, -1);
  const onlyFirstPlaced = open.length === DRAWING_PLACEHOLDER_COPIES && samePoint(open[1], open[2]);
  if (onlyFirstPlaced) return [open[0] as Vec2];
  return open.slice(0, -1) as Vec2[];
}

export function createDraw(map: maplibregl.Map, handlers: DrawHandlers): DrawController {
  const polygonMode = new TerraDrawPolygonMode({
    styles: {
      fillColor: PLOT_BLUE,
      fillOpacity: 0.12,
      outlineColor: PLOT_BLUE,
      outlineWidth: 3,
      closingPointColor: PLOT_BLUE,
    },
  });
  const draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter({ map }),
    modes: [
      polygonMode,
      new TerraDrawSelectMode({
        flags: {
          polygon: {
            feature: {
              draggable: true,
              rotateable: false,
              scaleable: false,
              coordinates: { draggable: true, midpoints: false, deletable: false },
            },
          },
        },
        styles: {
          selectedPolygonColor: PLOT_BLUE,
          selectedPolygonFillOpacity: 0.1,
          selectedPolygonOutlineColor: PLOT_BLUE,
          selectedPolygonOutlineWidth: 3,
          selectionPointColor: '#ffffff',
          selectionPointOutlineColor: PLOT_BLUE,
          selectionPointWidth: 6,
          selectionPointOutlineWidth: 2,
        },
      }),
    ],
  });
  draw.start();
  let redrawing = false;
  let syncing = false;
  let placedCount = -1;
  let restoreZoomTimer = 0;

  const plotFeature = () => draw.getSnapshot().find((f) => f.geometry.type === 'Polygon');
  const plotRing = (): Vec2[] | null => {
    const feature = plotFeature();
    return feature ? openRing((feature.geometry as GeoJSON.Polygon).coordinates[0]) : null;
  };

  const reportProgress = (corners: Vec2[] | null) => {
    const count = corners ? corners.length : -1;
    if (count === placedCount) return;
    placedCount = count;
    handlers.onProgress(corners);
  };

  const restoreDoubleClickZoom = () => {
    clearTimeout(restoreZoomTimer);
    restoreZoomTimer = window.setTimeout(() => map.doubleClickZoom.enable(), DOUBLE_CLICK_ZOOM_RESTORE_MS);
  };

  const showPlot = (ring: Vec2[]) => {
    restoreDoubleClickZoom();
    redrawing = false;
    syncing = true;
    draw.clear();
    const id = crypto.randomUUID();
    const [added] = draw.addFeatures([
      {
        id,
        type: 'Feature',
        properties: { mode: 'polygon' },
        geometry: { type: 'Polygon', coordinates: [closedRing(tidyRing(ring))] },
      },
    ]);
    draw.setMode('select');
    if (added?.valid) draw.selectFeature(id);
    syncing = false;
    reportProgress(null);
  };

  draw.on('change', (_ids, type) => {
    if (syncing) return;
    if (draw.getMode() === 'polygon') {
      const feature = plotFeature();
      reportProgress(feature ? placedCorners((feature.geometry as GeoJSON.Polygon).coordinates[0]) : []);
      return;
    }
    if (redrawing || type !== 'update' || draw.getMode() !== 'select') return;
    const ring = plotRing();
    if (ring) handlers.onEdit(ring);
  });

  const completePlot = (ring: Vec2[]) => {
    const oriented = ensureCCW(tidyRing(ring));
    showPlot(oriented);
    handlers.onDrawn(oriented);
  };

  draw.on('finish', (_id, context) => {
    if (context.mode !== 'polygon') return;
    const ring = plotRing();
    if (ring) completePlot(ring);
  });

  map.on('dblclick', (event) => {
    if (draw.getMode() !== 'polygon') return;
    event.preventDefault();
    const feature = plotFeature();
    if (!feature) return;
    const corners = tidyRing(placedCorners((feature.geometry as GeoJSON.Polygon).coordinates[0]));
    if (corners.length >= MIN_PLOT_CORNERS) completePlot(corners);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Backspace' || draw.getMode() !== 'polygon' || placedCount < 1) return;
    if (TYPING_TAGS.has((event.target as HTMLElement).tagName)) return;
    event.preventDefault();
    polygonMode.undo();
  });

  return {
    showPlot,
    startRedraw() {
      redrawing = true;
      clearTimeout(restoreZoomTimer);
      map.doubleClickZoom.disable();
      draw.clear();
      draw.setMode('polygon');
      reportProgress([]);
    },
    isEditing: () => draw.getMode() === 'select',
    isDrawing: () => draw.getMode() === 'polygon',
  };
}
