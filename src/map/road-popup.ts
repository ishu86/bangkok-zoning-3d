import * as maplibregl from 'maplibre-gl';
import type { Vec2 } from '../engine/types';

export interface RoadPopupHandlers {
  onConfirm(): void;
  onPickAnother(): void;
}

export interface RoadPopup {
  show(plot: Vec2[], edge: number): void;
  hide(): void;
  showPrompt(): void;
  hidePrompt(): void;
}

const POPUP_OFFSET_PX = 14;

export function createRoadPopup(map: maplibregl.Map, handlers: RoadPopupHandlers): RoadPopup {
  const content = document.createElement('div');
  content.className = 'road-question';
  content.innerHTML =
    '<strong class="road-question-title">Is this the road side?</strong>' +
    '<div class="road-question-actions">' +
    '<button type="button" class="road-yes">Yes</button>' +
    '<button type="button" class="road-other">Other edge</button>' +
    '</div>';
  const popup = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    closeOnMove: false,
    className: 'road-popup',
    offset: POPUP_OFFSET_PX,
    maxWidth: '260px',
  }).setDOMContent(content);

  const prompt = document.createElement('div');
  prompt.className = 'map-prompt';
  prompt.setAttribute('role', 'status');
  prompt.setAttribute('aria-live', 'polite');
  prompt.hidden = true;
  prompt.textContent = 'Click the road edge';
  document.body.appendChild(prompt);

  content.querySelector('.road-yes')!.addEventListener('click', () => {
    popup.remove();
    handlers.onConfirm();
  });
  content.querySelector('.road-other')!.addEventListener('click', () => {
    popup.remove();
    handlers.onPickAnother();
  });

  return {
    show(plot, edge) {
      queueMicrotask(() => (content.querySelector('.road-yes') as HTMLButtonElement).focus());
      const a = plot[edge];
      const b = plot[(edge + 1) % plot.length];
      popup.setLngLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).addTo(map);
    },
    hide: () => popup.remove(),
    showPrompt() {
      prompt.hidden = false;
    },
    hidePrompt() {
      prompt.hidden = true;
    },
  };
}
