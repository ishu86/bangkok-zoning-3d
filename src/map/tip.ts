export interface TipContent {
  title?: string;
  rows?: [label: string, value: string][];
  body?: string;
  hint?: string;
}

export interface Tip {
  show(content: TipContent, clientX: number, clientY: number, variant?: 'coach' | 'hover'): void;
  hide(): void;
}

const CURSOR_OFFSET_PX = 18;
const VIEWPORT_MARGIN_PX = 8;

export function createTip(): Tip {
  const element = document.createElement('div');
  element.id = 'map-tip';
  element.setAttribute('role', 'tooltip');
  element.hidden = true;
  document.body.appendChild(element);
  let renderedKey = '';
  let width = 0;
  let height = 0;

  const render = (content: TipContent, variant: string) => {
    const key = JSON.stringify([content, variant]);
    if (key === renderedKey) return;
    renderedKey = key;
    element.replaceChildren();
    element.dataset.variant = variant;
    if (content.title) element.append(textNode('strong', 'tip-title', content.title));
    if (content.body) element.append(textNode('span', 'tip-body', content.body));
    if (content.rows) {
      const list = document.createElement('dl');
      list.className = 'tip-rows';
      for (const [label, value] of content.rows) list.append(textNode('dt', '', label), textNode('dd', '', value));
      element.append(list);
    }
    if (content.hint) element.append(textNode('span', 'tip-hint', content.hint));
    width = element.offsetWidth;
    height = element.offsetHeight;
  };

  return {
    show(content, clientX, clientY, variant = 'hover') {
      if (element.hidden) {
        element.hidden = false;
        renderedKey = '';
      }
      render(content, variant);
      const flipX = clientX + CURSOR_OFFSET_PX + width > window.innerWidth - VIEWPORT_MARGIN_PX;
      const flipY = clientY + CURSOR_OFFSET_PX + height > window.innerHeight - VIEWPORT_MARGIN_PX;
      const x = flipX ? clientX - CURSOR_OFFSET_PX - width : clientX + CURSOR_OFFSET_PX;
      const y = flipY ? clientY - CURSOR_OFFSET_PX - height : clientY + CURSOR_OFFSET_PX;
      element.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
    },
    hide() {
      if (!element.hidden) element.hidden = true;
    },
  };
}

function textNode(tag: string, className: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
