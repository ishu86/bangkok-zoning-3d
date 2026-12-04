import { EXAMPLES } from '../map/examples';
import './examples.css';

export function mountExamples(redraw: HTMLElement, onPick: (id: string) => void) {
  const row = document.createElement('div');
  row.className = 'plot-actions';
  redraw.replaceWith(row);
  row.append(redraw);

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'link';
  toggle.textContent = 'Examples';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'examples-list');
  row.append(toggle);

  const list = document.createElement('ul');
  list.id = 'examples-list';
  list.className = 'examples-list';
  list.hidden = true;
  list.innerHTML = EXAMPLES.map((example) => `<li><button type="button" data-example="${example.id}">${example.label}</button></li>`).join('');
  row.after(list);

  const setOpen = (open: boolean) => {
    list.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };

  toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
  list.addEventListener('click', (event) => {
    const id = (event.target as HTMLElement).closest<HTMLElement>('[data-example]')?.dataset.example;
    if (!id) return;
    setOpen(false);
    toggle.focus();
    onPick(id);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || list.hidden) return;
    setOpen(false);
    toggle.focus();
  });
  document.addEventListener('click', (event) => {
    if (!list.hidden && !row.contains(event.target as Node) && !list.contains(event.target as Node)) setOpen(false);
  });
}
