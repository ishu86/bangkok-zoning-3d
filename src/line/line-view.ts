import './line-view.css';
import type { Design, FloorUse, MultiPoly, RegimeEnvelope, Ring, Vec2 } from '../engine/types';
import { m2, storeys } from '../ui/format';
import type { AppState } from '../ui/state';
import { project, ringPath, wallPaths } from './iso';

const VIEW_WIDTH = 500;
const VIEW_HEIGHT = 460;
const VIEW_PADDING = 20;
const PLINTH_THICKNESS_M = 2;
const PLATE_GAP_FRACTION = 0.2;
const ENVELOPE_CONTOURS = 6;
const ENVELOPE_HEADROOM = 1.25;
const ENVELOPE_MIN_HEADROOM_M = 6;
const LIFT_FRACTION_OF_HEIGHT = 0.22;
const LIFT_MIN_M = 8;
const SPRING_STIFFNESS = 170;
const SPRING_DAMPING = 18;
const STAGGER_PER_FLOOR = 0.08;
const REST_DISTANCE_M = 0.02;
const MAX_FRAME_SECONDS = 1 / 30;
const SWALLOW_MS = 600;

const USE_WORDS: Record<FloorUse, string> = {
  residential: 'Homes',
  office: 'Offices',
  hotel: 'Hotel rooms',
  parking: 'Parking',
  lobby: 'Lobby',
};

export interface LineScene {
  plot: Ring;
  design: Design;
  envelope: RegimeEnvelope | undefined;
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function plateMarkup(polygons: MultiPoly, z0: number, z1: number) {
  let wall = '';
  let crease = '';
  let top = '';
  for (const [outer, ...holes] of polygons) {
    const walls = wallPaths(outer, z0, z1);
    wall += walls.fill;
    crease += walls.crease;
    top += ringPath(outer, z1) + holes.map((hole) => ringPath(hole, z1)).join('');
  }
  return `<path class="wall" d="${wall}"/><path class="crease" d="${crease}"/><path class="top" fill-rule="evenodd" d="${top}"/>`;
}

function setbackMarkup(envelope: RegimeEnvelope) {
  const outline = envelope.base.map(([outer]) => ringPath(outer, 0)).join('');
  return `<path class="setback" d="${outline}"/>`;
}

const SHARP_TURN_RAD = 0.5;

function sharpCorners(polygons: MultiPoly): Vec2[] {
  return polygons.flatMap(([outer]) =>
    outer.filter(([x, y], i) => {
      const before = outer[(i - 1 + outer.length) % outer.length];
      const after = outer[(i + 1) % outer.length];
      const turn = Math.abs(Math.atan2(y - before[1], x - before[0]) - Math.atan2(after[1] - y, after[0] - x));
      return turn > SHARP_TURN_RAD && turn < 2 * Math.PI - SHARP_TURN_RAD;
    }),
  );
}

function slopeMarkup(envelope: RegimeEnvelope, topZ: number) {
  let contours = '';
  let links = '';
  let lowerCorners = sharpCorners(envelope.base);
  for (let level = 1; level <= ENVELOPE_CONTOURS; level++) {
    const z = (topZ * level) / ENVELOPE_CONTOURS;
    const previousZ = (topZ * (level - 1)) / ENVELOPE_CONTOURS;
    const section = envelope.sectionAt(z);
    const outlines = section.map(([outer]) => ringPath(outer, z)).join('');
    if (!outlines) break;
    contours += `<path class="slope" d="${outlines}"/>`;
    const corners = sharpCorners(section);
    for (const [x, y] of corners) {
      const nearest = lowerCorners.reduce<Vec2 | null>((best, c) => (best === null || Math.hypot(c[0] - x, c[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? c : best), null);
      if (nearest) links += `M${project(nearest[0], nearest[1], previousZ).map((v) => v.toFixed(1))}L${project(x, y, z).map((v) => v.toFixed(1))}`;
    }
    lowerCorners = corners;
  }
  return `<g class="envelope">${contours}<path class="slope-link" d="${links}"/></g>`;
}

function sceneBounds(scene: LineScene, topZ: number, liftM: number) {
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (ring: Ring, z: number) => {
    for (const [x, y] of ring) {
      const [px, py] = project(x, y, z);
      xs.push(px);
      ys.push(py);
    }
  };
  add(scene.plot, -PLINTH_THICKNESS_M);
  add(scene.plot, topZ + liftM);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export function mountLineView(card: HTMLElement, toggle: HTMLElement, state: AppState, onViewChange: () => void) {
  card.innerHTML = `
    <div class="line-card">
      <h2 class="line-title"></h2>
      <div class="line-stage" tabindex="0" role="group"></div>
      <p class="line-caption" aria-live="polite"></p>
      <ul class="line-uses" aria-label="Colour key"></ul>
      <p class="line-hint">Hover or use ↑/↓ to lift the floors above and see one floor's area. Dashed outlines show the most you may build at each height.</p>
      <p class="line-empty" role="status" hidden>Draw a plot, or pick a building type that fits it, to see its line drawing.</p>
    </div>`;
  toggle.innerHTML = `
    <button type="button" data-view="map">Map</button>
    <button type="button" data-view="line">Drawing</button>`;

  const title = card.querySelector<HTMLElement>('.line-title')!;
  const stage = card.querySelector<HTMLElement>('.line-stage')!;
  const caption = card.querySelector<HTMLElement>('.line-caption')!;
  const hint = card.querySelector<HTMLElement>('.line-hint')!;
  const empty = card.querySelector<HTMLElement>('.line-empty')!;
  const uses = card.querySelector<HTMLElement>('.line-uses')!;
  let buildGeneration = 0;

  let scene: LineScene | null = null;
  let sceneKey = '';
  let floorGroups: SVGGElement[] = [];
  let floorRestY: number[] = [];
  let lift: number[] = [];
  let velocity: number[] = [];
  let liftM = 0;
  let restCaption = '';
  let picked = -1;
  let frame = 0;
  let lastTime = 0;

  const syncView = () => {
    const showing = state.viewMode === 'line';
    card.hidden = !showing;
    document.body.classList.toggle('drawing-view', showing);
    toggle.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.view === state.viewMode)));
  };

  const describePick = () => {
    const floors = scene!.design.floors;
    if (picked < 0) return restCaption;
    const floor = floors[picked];
    return `Floor ${floor.level + 1} of ${storeys(scene!.design)} · ${USE_WORDS[floor.use]} · ${m2(floor.areaM2)}`;
  };

  const applyLift = () => {
    floorGroups.forEach((group, i) => group.setAttribute('transform', `translate(0 ${(-lift[i]).toFixed(2)})`));
  };

  const tick = (time: number) => {
    const seconds = Math.min(MAX_FRAME_SECONDS, lastTime ? (time - lastTime) / 1000 : MAX_FRAME_SECONDS);
    lastTime = time;
    let moving = false;
    for (let i = 0; i < lift.length; i++) {
      const target = picked >= 0 && i > picked ? liftM : 0;
      const stiffness = SPRING_STIFFNESS / (1 + STAGGER_PER_FLOOR * Math.max(0, i - picked - 1));
      velocity[i] += (stiffness * (target - lift[i]) - SPRING_DAMPING * velocity[i]) * seconds;
      lift[i] += velocity[i] * seconds;
      if (Math.abs(target - lift[i]) < REST_DISTANCE_M && Math.abs(velocity[i]) < REST_DISTANCE_M) {
        lift[i] = target;
        velocity[i] = 0;
      } else moving = true;
    }
    applyLift();
    frame = moving ? requestAnimationFrame(tick) : 0;
    if (!moving) lastTime = 0;
  };

  const setPick = (next: number) => {
    if (next === picked || !scene) return;
    picked = next;
    floorGroups.forEach((group, i) => group.classList.toggle('is-picked', i === picked));
    caption.textContent = describePick();
    if (reducedMotion()) {
      lift = lift.map((_, i) => (picked >= 0 && i > picked ? liftM : 0));
      velocity = velocity.map(() => 0);
      applyLift();
    } else if (!frame) frame = requestAnimationFrame(tick);
  };

  const pickAtPointer = (event: PointerEvent) => {
    const svg = stage.querySelector('svg');
    const toView = svg?.getScreenCTM()?.inverse();
    if (!toView || !floorRestY.length) return;
    const { y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(toView);
    let nearest = 0;
    floorRestY.forEach((restY, i) => {
      if (Math.abs(restY - y) < Math.abs(floorRestY[nearest] - y)) nearest = i;
    });
    setPick(nearest);
  };

  stage.addEventListener('pointermove', pickAtPointer);
  stage.addEventListener('pointerdown', pickAtPointer);
  stage.addEventListener('pointerleave', () => setPick(-1));
  stage.addEventListener('blur', () => setPick(-1));
  stage.addEventListener('keydown', (event) => {
    if (!scene) return;
    const top = scene.design.floors.length - 1;
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (step !== undefined) setPick(picked < 0 ? top : Math.max(0, Math.min(top, picked + step)));
    else return;
    event.preventDefault();
  });

  toggle.addEventListener('click', (event) => {
    const view = (event.target as HTMLElement).closest<HTMLElement>('[data-view]')?.dataset.view;
    if (view !== 'map' && view !== 'line') return;
    state.viewMode = view;
    syncView();
    onViewChange();
  });

  const closeView = () => {
    state.viewMode = 'map';
    syncView();
    onViewChange();
  };

  let swallowing = false;
  const SWALLOWED_EVENTS = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'];
  const outsideCardOnMap = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest('#map') && !target.closest('.maplibregl-ctrl');
  for (const type of SWALLOWED_EVENTS) {
    document.addEventListener(
      type,
      (event) => {
        if (state.viewMode === 'line' && type === 'pointerdown' && outsideCardOnMap(event.target)) {
          swallowing = true;
          setTimeout(() => (swallowing = false), SWALLOW_MS);
          closeView();
        }
        if (!swallowing || !outsideCardOnMap(event.target)) return;
        event.stopImmediatePropagation();
        if (type === 'click') swallowing = false;
      },
      true,
    );
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.viewMode === 'line' && !document.querySelector('dialog[open]')) closeView();
  });

  const build = (next: LineScene) => {
    const { design, plot, envelope } = next;
    const heightM = design.heightM;
    const envelopeTopM = envelope ? Math.min(envelope.maxHeightM, Math.max(heightM * ENVELOPE_HEADROOM, heightM + ENVELOPE_MIN_HEADROOM_M)) : heightM;
    liftM = Math.max(LIFT_MIN_M, heightM * LIFT_FRACTION_OF_HEIGHT);
    const topZ = Math.max(heightM, envelopeTopM);
    const bounds = sceneBounds(next, topZ, liftM);
    const scale = Math.min((VIEW_WIDTH - 2 * VIEW_PADDING) / (bounds.maxX - bounds.minX), (VIEW_HEIGHT - 2 * VIEW_PADDING) / (bounds.maxY - bounds.minY));
    const shiftX = VIEW_WIDTH / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
    const shiftY = VIEW_HEIGHT / 2 - ((bounds.minY + bounds.maxY) / 2) * scale;

    const centreX = plot.reduce((sum, p) => sum + p[0], 0) / plot.length;
    const centreY = plot.reduce((sum, p) => sum + p[1], 0) / plot.length;
    floorRestY = design.floors.map((floor) => project(centreX, centreY, floor.z0 + floor.heightM / 2)[1] * scale + shiftY);

    const setback = envelope ? setbackMarkup(envelope) : '';
    const floors = design.floors
      .map((floor) => {
        const gap = floor.heightM * PLATE_GAP_FRACTION;
        return `<g class="floor use-${floor.use}">${plateMarkup(floor.footprint, floor.z0 + gap, floor.z0 + floor.heightM)}</g>`;
      })
      .join('');
    stage.innerHTML = `
      <svg viewBox="0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}" aria-hidden="true" focusable="false">
        <g transform="matrix(${scale} 0 0 ${scale} ${shiftX.toFixed(1)} ${shiftY.toFixed(1)})">
          <g class="plinth">${plateMarkup([[plot]], -PLINTH_THICKNESS_M, 0)}</g>
          ${setback}
          ${floors}
        </g>
      </svg>`;
    const generation = ++buildGeneration;
    if (envelope) {
      setTimeout(() => {
        if (generation !== buildGeneration) return;
        stage.querySelector('svg > g')?.insertAdjacentHTML('beforeend', slopeMarkup(envelope, envelopeTopM));
      }, 0);
    }
    const usesPresent = [...new Set(design.floors.map((floor) => floor.use))];
    uses.innerHTML = usesPresent.map((use) => `<li><i class="use-swatch use-${use}"></i>${USE_WORDS[use]}</li>`).join('');
    floorGroups = Array.from(stage.querySelectorAll<SVGGElement>('.floor'));
    lift = floorGroups.map(() => 0);
    velocity = floorGroups.map(() => 0);
    picked = -1;

    const totalFloors = storeys(design);
    restCaption = `${totalFloors} floors · ${m2(design.gfaM2)} · ${Math.round(heightM)} m tall`;
    title.textContent = design.name + ' · line drawing';
    caption.textContent = restCaption;
    stage.setAttribute('aria-label', `Line drawing of the ${design.name} design: ${restCaption}. Press the up and down arrow keys to step through the floors. Drawn in the Hairline line style.`);
  };

  const render = (next: LineScene | null) => {
    if (state.viewMode !== 'line') {
      scene = next;
      sceneKey = '';
      return;
    }
    const key = next ? next.design.id + '|' + next.design.gfaM2 + '|' + next.design.floors.length + '|' + JSON.stringify(next.plot) + '|' + next.envelope?.maxHeightM + '|' + JSON.stringify(next.envelope?.base) : '';
    if (key === sceneKey) return;
    sceneKey = key;
    scene = next;
    empty.hidden = !!next;
    for (const element of [title, stage, caption, uses, hint]) element.hidden = !next;
    if (next) build(next);
  };

  syncView();
  return { render };
}
