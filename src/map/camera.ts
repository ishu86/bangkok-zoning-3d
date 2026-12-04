import type * as maplibregl from 'maplibre-gl';
import type { StepChoice } from '../engine/steps';

const TILT_3D_DEG = 60;
const FLAT_PITCH_DEG = 5;
const EASE_MS = 500;

const STEP_LABEL: Record<StepChoice, string> = { plot: 'Plot', gaps: 'Gaps', height: 'Height', special: 'Special area', design: 'Design' };
const STEP_KEYS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export interface CameraHooks {
  reset(): void;
  step(choice: StepChoice): void;
}

export function mountCameraBar(root: HTMLElement, stepsRoot: HTMLElement, map: maplibregl.Map, hooks: CameraHooks) {
  root.innerHTML = `
    <div class="cam-buttons">
      <div class="cam-view" role="group" aria-label="Map view">
        <button type="button" data-cam="flat" aria-pressed="false" title="Flat map, seen from above">2D</button>
        <button type="button" data-cam="tilt" aria-pressed="true" title="Tilted map, buildings in 3D. Ctrl+drag or two-finger drag to rotate and tilt">3D</button>
      </div>
      <button type="button" data-cam="reset" title="Back to the plot">Reset</button>
    </div>`;
  stepsRoot.innerHTML = `
    <div class="cam-steps" role="radiogroup" aria-label="How the rules shape it" hidden></div>
    <p class="cam-caption" aria-live="polite" hidden></p>`;

  const button = (name: string) => root.querySelector<HTMLButtonElement>(`[data-cam="${name}"]`)!;
  const flat = button('flat');
  const tilt = button('tilt');

  const showPitch = () => {
    const tilted = map.getPitch() > FLAT_PITCH_DEG;
    flat.setAttribute('aria-pressed', String(!tilted));
    tilt.setAttribute('aria-pressed', String(tilted));
  };

  root.addEventListener('click', (event) => {
    const action = (event.target as HTMLElement).closest<HTMLElement>('[data-cam]')?.dataset.cam;
    if (action === 'flat') map.easeTo({ pitch: 0, duration: EASE_MS });
    else if (action === 'tilt') map.easeTo({ pitch: TILT_3D_DEG, duration: EASE_MS });
    else if (action === 'reset') hooks.reset();
  });

  const steps = stepsRoot.querySelector<HTMLElement>('.cam-steps')!;
  const caption = stepsRoot.querySelector<HTMLElement>('.cam-caption')!;
  let shownChoices = '';

  steps.addEventListener('click', (event) => {
    const choice = (event.target as HTMLElement).closest<HTMLElement>('[data-step]')?.dataset.step;
    if (choice) hooks.step(choice as StepChoice);
  });

  steps.addEventListener('keydown', (event) => {
    const move = STEP_KEYS[event.key];
    if (!move) return;
    const chips = [...steps.querySelectorAll<HTMLButtonElement>('[data-step]')];
    const current = chips.findIndex((chip) => chip === document.activeElement);
    const next = chips[(current + move + chips.length) % chips.length];
    event.preventDefault();
    next.focus();
    hooks.step(next.dataset.step as StepChoice);
  });

  map.on('pitch', showPitch);
  showPitch();

  return {
    showSteps(choices: StepChoice[] | null, selected: StepChoice, text: string) {
      steps.hidden = !choices;
      caption.hidden = !choices || !text;
      caption.textContent = text;
      if (!choices) return;
      const key = choices.join();
      if (key !== shownChoices) {
        shownChoices = key;
        steps.innerHTML = choices.map((choice) => `<button type="button" role="radio" data-step="${choice}">${STEP_LABEL[choice]}</button>`).join('');
      }
      for (const chip of steps.querySelectorAll<HTMLButtonElement>('[data-step]')) {
        const on = chip.dataset.step === selected;
        chip.setAttribute('aria-checked', String(on));
        chip.tabIndex = on ? 0 : -1;
      }
    },
  };
}
