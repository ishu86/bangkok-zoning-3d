type Side = 'inputs' | 'results';

export interface Insets {
  left: number;
  right: number;
  bottom: number;
}

const STORAGE_KEY = 'sidebars-open-v2';
const PHONE_QUERY = '(max-width: 640px)';
const SIDES: Side[] = ['inputs', 'results'];
const HINT_CLEARANCE_PX = 12;

function readOpen(): Record<Side, boolean> {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return { inputs: saved.inputs !== false, results: saved.results === true };
  } catch {
    return { inputs: true, results: false };
  }
}

export function mountShell(onInset: (insets: Insets) => void) {
  const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const panels: Record<Side, HTMLElement> = { inputs: el('inputs'), results: el('results') };
  const collapse: Record<Side, HTMLElement> = { inputs: el('inputs-collapse'), results: el('results-collapse') };
  const inputsTab = el('inputs-tab');
  const answer = el('answer');
  const bar = el('bar');
  const barOpen = el('bar-open');
  const legend = el('legend');
  const rotateHint = el('rotate-hint');
  const navButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-nav]')];
  const root = document.documentElement;
  const phone = matchMedia(PHONE_QUERY);

  const desktopOpen = readOpen();
  let sheet: Side | null = null;
  let last = '';

  const isOpen = (side: Side) => (phone.matches ? sheet === side : desktopOpen[side]);

  const measure = (): Insets => {
    const barTop = answer.hidden ? innerHeight : answer.getBoundingClientRect().top;
    if (phone.matches) {
      const sheetTop = sheet ? panels[sheet].getBoundingClientRect().top : innerHeight;
      return { left: 0, right: 0, bottom: Math.round(innerHeight - Math.min(barTop, sheetTop)) };
    }
    return {
      left: Math.round((isOpen('inputs') ? panels.inputs : inputsTab).getBoundingClientRect().right),
      right: isOpen('results') ? Math.round(innerWidth - panels.results.getBoundingClientRect().left) : 0,
      bottom: answer.hidden ? 0 : Math.round(innerHeight - barTop),
    };
  };

  const render = () => {
    for (const side of SIDES) panels[side].dataset.open = String(isOpen(side));
    inputsTab.hidden = phone.matches || desktopOpen.inputs;
    inputsTab.setAttribute('aria-expanded', 'false');
    answer.hidden = !phone.matches && desktopOpen.results;
    for (const button of navButtons) button.setAttribute('aria-pressed', String(button.dataset.nav === sheet));
    if (phone.matches) root.style.setProperty('--answer-h', answer.offsetHeight + 'px');
    root.style.setProperty('--bar-clear', phone.matches || answer.hidden ? '0px' : answer.offsetHeight + 8 + 'px');
    const insets = measure();
    root.style.setProperty('--inset-l', insets.left + 'px');
    root.style.setProperty('--inset-r', insets.right + 'px');
    root.style.setProperty('--inset-b', insets.bottom + 'px');
    const hintCollidesWithLegend = legend.getBoundingClientRect().right + HINT_CLEARANCE_PX > rotateHint.getBoundingClientRect().left;
    rotateHint.style.visibility = hintCollidesWithLegend ? 'hidden' : '';
    const key = JSON.stringify(insets);
    if (key === last) return;
    last = key;
    onInset(insets);
  };

  const setOpen = (side: Side, open: boolean) => {
    if (phone.matches) sheet = open ? side : sheet === side ? null : sheet;
    else {
      desktopOpen[side] = open;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(desktopOpen));
    }
    render();
  };

  for (const side of SIDES) {
    collapse[side].addEventListener('click', () => {
      setOpen(side, false);
      (side === 'inputs' ? inputsTab : barOpen).focus();
    });
  }
  inputsTab.addEventListener('click', () => {
    setOpen('inputs', true);
    collapse.inputs.focus();
  });
  const openResults = () => {
    setOpen('results', true);
    if (!phone.matches) collapse.results.focus();
  };
  bar.addEventListener('click', (event) => {
    if (!(event.target as HTMLElement).closest('[data-type], [data-design], [aria-disabled]')) openResults();
  });
  for (const button of navButtons) {
    button.addEventListener('click', () => {
      const side = button.dataset.nav as Side;
      setOpen(side, sheet !== side);
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && phone.matches && sheet && !document.querySelector('dialog[open]')) setOpen(sheet, false);
  });
  phone.addEventListener('change', render);
  addEventListener('resize', render);
  const resized = new ResizeObserver(render);
  resized.observe(bar);
  resized.observe(legend);

  render();
  return { refresh: render };
}
