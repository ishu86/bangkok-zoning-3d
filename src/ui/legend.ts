import type { AppState } from './state';

const STORAGE_KEY = 'legend-open';

export function mountLegend(root: HTMLElement, state: AppState, onToggle: () => void) {
  const swatch = (className: string) => `<i class="sw ${className}"></i>`;
  const item = (icon: string, label: string) => `<li>${icon}<span>${label}</span></li>`;
  const toggle = (key: 'showZones' | 'showOrdinances', icon: string, label: string, hint = '') =>
    `<li><button type="button" class="lg-toggle" data-layer="${key}" aria-pressed="${state[key]}"${hint && ` title="${hint}"`}>${icon}<span>${label}</span></button></li>`;
  root.innerHTML = `
    <ul id="lg-full">
      ${item(swatch('sw-plot'), 'Plot')}
      ${item(swatch('sw-road'), 'Road edge')}
      ${item(swatch('sw-setback'), 'Setback line')}
      ${item(swatch('sw-envelope'), 'Buildable')}
      ${toggle('showZones', swatch('sw-zone'), 'Zone ย.8')}
      ${toggle('showOrdinances', swatch('sw-ordinance'), 'Special area', 'Zone ย.8 with extra rules, shown in violet')}
      <li><button type="button" class="lg-hide" aria-label="Hide key">×</button></li>
    </ul>
    <button type="button" class="lg-chip" aria-controls="lg-full">Key</button>`;
  const full = root.querySelector<HTMLElement>('#lg-full')!;
  const chip = root.querySelector<HTMLButtonElement>('.lg-chip')!;
  const setOpen = (open: boolean) => {
    full.hidden = !open;
    chip.hidden = open;
    chip.setAttribute('aria-expanded', String(open));
    localStorage.setItem(STORAGE_KEY, String(open));
  };
  setOpen(localStorage.getItem(STORAGE_KEY) !== 'false');
  chip.addEventListener('click', () => {
    setOpen(true);
    full.querySelector<HTMLButtonElement>('.lg-hide')!.focus();
  });
  root.querySelector('.lg-hide')!.addEventListener('click', () => {
    setOpen(false);
    chip.focus();
  });
  root.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-layer]');
    if (!button) return;
    const key = button.dataset.layer as 'showZones' | 'showOrdinances';
    state[key] = !state[key];
    button.setAttribute('aria-pressed', String(state[key]));
    onToggle();
  });
}
