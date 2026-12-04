import type { HeightRoadMode, Vec2 } from '../engine/types';
import { esc, m2, parseArea, raiNganWah, signedPct } from './format';
import { DEFAULT_ROAD_WIDTH_M, type AppState } from './state';

export interface InputHooks {
  onChange(): void;
  onRoadsChange(): void;
  onRedraw(): void;
  onScaleToDeed(): void;
  onRoadEdge(edge: number): void;
}

export interface InputsView {
  refresh(plot: Vec2[] | null, edgeLengths: number[], areaM2: number | null): void;
  setBonusNote(text: string): void;
  setDrawing(drawing: boolean): void;
}

const DEED_MISMATCH_THRESHOLD = 0.02;
const MAX_ROAD_WIDTH_M = 100;
const PLOT_HINT_EDITING = 'Drag corners to reshape.';
const PLOT_FIELD_DRAWING = 'Click each corner on the map';
const PLOT_HINT_DRAWING = 'Click each corner. Double-click the last one to finish. Esc cancels.';

const HEIGHT_MODES: { value: HeightRoadMode; label: string }[] = [
  { value: 'nearest', label: 'Nearest road' },
  { value: 'wider', label: 'Widest road' },
];

const BONUS_ROUTES: { text: string; clause: string }[] = [
  { text: 'Affordable housing', clause: 'ข้อ ๕๒' },
  { text: 'Rainwater tank: +5% per 1 m³ per 50 m² of plot', clause: 'ข้อ ๕๕' },
  { text: 'Green building (TGBI 1 to 4): +5% to +20%', clause: 'ข้อ ๕๖' },
];

const segmented = <T extends string>(name: string, label: string, options: { value: T; label: string }[], current: T) =>
  `<div class="segmented" role="radiogroup" aria-label="${label}">${options
    .map((o) => `<label class="seg"><input type="radio" name="${name}" value="${o.value}"${o.value === current ? ' checked' : ''} /><span>${o.label}</span></label>`)
    .join('')}</div>`;

const bonusRoutes = BONUS_ROUTES.map((r) => `<li>${r.text} <span class="tech nowrap">· ${r.clause}</span></li>`).join('');

export function mountInputs(root: HTMLElement, state: AppState, hooks: InputHooks): InputsView {
  root.innerHTML = `
    <section class="in-sec">
      <h3><span class="step-no">1</span>Plot</h3>
      <p id="plot-field" class="figure"></p>
      <button id="redraw" type="button" class="primary">Draw a new plot</button>
      <p class="hint small" id="plot-hint">${PLOT_HINT_EDITING}</p>
      <label class="field"><span class="field-label">Title deed area <span class="muted">· optional</span></span>
        <span class="unit-input"><input id="deed" type="text" autocomplete="off" placeholder="2,400 or 1-2-40" aria-describedby="deed-diff" /><span>m²</span></span>
      </label>
      <div id="deed-diff" class="deed-diff" role="status" hidden></div>
    </section>
    <section class="in-sec">
      <h3><span class="step-no">2</span>Road</h3>
      <p class="hint small">Click the road edge on the map, or pick it here.</p>
      <div id="roads"></div>
      <label class="field"><span class="field-label">Road side</span>
        <select id="road-edge"></select>
      </label>
    </section>
    <details class="in-sec more-details">
      <summary>Bonus and road details</summary>
      <label class="field"><span class="field-label">Bonus floor area <output id="bonus-out">${state.farBonusPct}%</output></span>
        <input id="bonus" type="range" min="0" max="20" step="1" value="${state.farBonusPct}" aria-describedby="bonus-routes" />
      </label>
      <p id="bonus-note" class="hint small" role="status" hidden></p>
      <ul id="bonus-routes" class="plain small">${bonusRoutes}</ul>
      <p class="hint small">Routes add up, max +20% (never above 7.2 × plot). <span class="tech nowrap">· ข้อ ๕๗</span></p>
      <div class="field" role="group" aria-labelledby="height-road-label" aria-describedby="height-road-hint"><span id="height-road-label" class="field-label">Road that sets height</span>
        ${segmented('height-mode', 'Road that sets height', HEIGHT_MODES, state.heightRoadMode)}
        <p id="height-road-hint" class="hint small">Only with two road edges. Widest allows taller.</p>
      </div>
      <label class="check"><input id="continuous" type="checkbox" ${state.roadContinuous ? 'checked' : ''} /><span>Road stays 10 m+ wide to the next 10 m+ road <span class="muted">· high-rise needs it</span></span></label>
      <label class="check"><input id="station" type="checkbox" ${state.nearStation ? 'checked' : ''} /><span>Station within 500 m <span class="muted">· hotel over 50 rooms on a road under 16 m</span></span></label>
    </details>`;

  const $ = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;

  const deedInput = $<HTMLInputElement>('#deed');
  const deedDiff = $('#deed-diff');
  let drawing = false;
  const roads = $('#roads');
  const redraw = $<HTMLButtonElement>('#redraw');
  const plotHint = $('#plot-hint');
  const roadEdge = $<HTMLSelectElement>('#road-edge');
  const plotField = $('#plot-field');
  const showPlotField = (value: string) => {
    plotField.textContent = value;
  };
  let renderedEdgeOptions = '';
  let drawnAreaM2 = 0;
  let renderedKey = '';
  let renderedDiff = '';

  const renderDeedDiff = () => {
    const deed = state.deedAreaM2;
    const typed = deedInput.value.trim() !== '';
    deedInput.setAttribute('aria-invalid', String(typed && deed === null));
    let html = '';
    if (typed && deed === null) html = '<p class="deed-error">Use m² or rai-ngan-wah, e.g. 1-2-40.</p>';
    else if (deed !== null && drawnAreaM2 > 0) {
      const gap = (drawnAreaM2 - deed) / deed;
      if (Math.abs(gap) > DEED_MISMATCH_THRESHOLD) {
        html = `<p>Drawing is ${m2(Math.abs(drawnAreaM2 - deed))} (${signedPct(gap)}) ${gap > 0 ? 'over' : 'under'} the deed.</p><button type="button" class="secondary" data-scale>Scale to deed</button>`;
      }
    }
    if (html !== renderedDiff) {
      renderedDiff = html;
      deedDiff.innerHTML = html;
      deedDiff.hidden = html === '';
    }
  };

  $('#redraw').addEventListener('click', hooks.onRedraw);
  deedDiff.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-scale]')) hooks.onScaleToDeed();
  });
  deedInput.addEventListener('input', () => {
    state.deedAreaM2 = parseArea(deedInput.value);
    renderDeedDiff();
  });
  root.addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    if (input.name === 'height-mode') state.heightRoadMode = input.value as HeightRoadMode;
    else if (input.id === 'continuous') state.roadContinuous = input.checked;
    else if (input.id === 'station') state.nearStation = input.checked;
    else return;
    hooks.onChange();
  });
  $<HTMLInputElement>('#bonus').addEventListener('input', (e) => {
    state.farBonusPct = Number((e.target as HTMLInputElement).value);
    $('#bonus-out').textContent = `${state.farBonusPct}%`;
    hooks.onChange();
  });

  roads.addEventListener('input', (e) => {
    const input = e.target as HTMLInputElement;
    const edge = Number(input.dataset.edge);
    const width = Number(input.value);
    const empty = input.value.trim() === '';
    const inRange = width > 0 && width <= MAX_ROAD_WIDTH_M;
    state.roadWidths[edge] = Number.isFinite(width) && !empty ? width : DEFAULT_ROAD_WIDTH_M;
    input.setAttribute('aria-invalid', String(!empty && !inRange));
    const message = roads.querySelector<HTMLElement>('#road-msg-' + edge);
    if (message) {
      message.textContent = empty
        ? 'Empty: assuming ' + DEFAULT_ROAD_WIDTH_M + ' m.'
        : inRange
          ? ''
          : 'Use above 0, up to ' + MAX_ROAD_WIDTH_M + ' m.';
    }
    hooks.onRoadsChange();
  });

  roadEdge.addEventListener('change', () => {
    if (roadEdge.value !== '') hooks.onRoadEdge(Number(roadEdge.value));
  });

  const syncControls = () => {
    root.querySelectorAll<HTMLInputElement>('input[name="height-mode"]').forEach((r) => (r.checked = r.value === state.heightRoadMode));
    $<HTMLInputElement>('#continuous').checked = state.roadContinuous;
    $<HTMLInputElement>('#station').checked = state.nearStation;
    const bonus = $<HTMLInputElement>('#bonus');
    if (bonus.value !== String(state.farBonusPct)) {
      bonus.value = String(state.farBonusPct);
      $('#bonus-out').textContent = `${state.farBonusPct}%`;
    }
    if (document.activeElement !== deedInput && parseArea(deedInput.value) !== state.deedAreaM2) {
      deedInput.value = state.deedAreaM2 === null ? '' : String(Math.round(state.deedAreaM2 * 100) / 100);
    }
  };

  return {
    refresh(plot, edgeLengths, areaM2) {
      syncControls();
      drawnAreaM2 = plot && areaM2 !== null ? areaM2 : 0;
      const edges = Object.keys(state.roadWidths).map(Number).sort((a, b) => a - b);
      const auto = state.autoPickedEdge !== null && edges.includes(state.autoPickedEdge) ? state.autoPickedEdge : null;
      const key = plot ? edges.join(',') + '/' + plot.length + '/' + auto : '';
      roads.querySelectorAll<HTMLInputElement>('input[data-edge]').forEach((input) => {
        const width = state.roadWidths[Number(input.dataset.edge)];
        if (document.activeElement !== input && width !== undefined && Number(input.value) !== width) {
          input.value = String(width);
          input.removeAttribute('aria-invalid');
          roads.querySelector('#road-msg-' + input.dataset.edge)?.replaceChildren();
        }
      });
      if (key !== renderedKey) {
        renderedKey = key;
        roads.innerHTML =
          edges.length === 0
            ? '<p class="empty">No road edge yet.</p>'
            : (auto === null ? '' : `<p class="hint">Picked edge ${auto + 1}. Click another to change.</p>`) +
              edges
                .map(
                  (edge) => `<label class="field" title="Property line to property line across the road"><span class="field-label">Road width${edges.length > 1 ? ` <span class="muted">· edge ${edge + 1}</span>` : ''} <span class="tech">· เขตทาง</span></span>
                    <span class="unit-input"><input type="number" min="1" max="100" step="0.5" data-edge="${edge}" value="${esc(state.roadWidths[edge])}" aria-describedby="road-msg-${edge}" /><span>m</span></span>
                    <span id="road-msg-${edge}" class="field-error block" role="status"></span>
                  </label>`,
                )
                .join('');
      }
      const summary = !plot ? 'No plot yet' : areaM2 === null ? 'Outline crosses itself' : `${m2(areaM2)} · ${raiNganWah(areaM2)} rai`;
      const lengths = plot ? edgeLengths.map((length) => Math.round(length)) : [];
      const edgeOptions = lengths.length
        ? (edges.length ? '' : '<option value="">Pick an edge</option>') + lengths.map((length, i) => `<option value="${i}"${i === edges[0] ? ' selected' : ''}>Edge ${i + 1} · ${length} m</option>`).join('')
        : '<option value="">Draw a plot first</option>';
      if (edgeOptions !== renderedEdgeOptions && document.activeElement !== roadEdge) {
        renderedEdgeOptions = edgeOptions;
        roadEdge.innerHTML = edgeOptions;
        roadEdge.disabled = !lengths.length;
      }
      if (!drawing) showPlotField(summary);
      renderDeedDiff();
    },
    setBonusNote(text) {
      const note = $('#bonus-note');
      note.textContent = text;
      note.hidden = text === '';
    },
    setDrawing(next) {
      drawing = next;
      document.body.classList.toggle('is-drawing', next);
      redraw.hidden = next;
      plotHint.textContent = next ? PLOT_HINT_DRAWING : PLOT_HINT_EDITING;
      if (next) showPlotField(PLOT_FIELD_DRAWING);
    },
  };
}
