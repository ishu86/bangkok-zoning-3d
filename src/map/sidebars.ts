export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const SIDEBAR_SELECTOR = '#inputs, #results';

export function sidebarBoxes(): DOMRect[] {
  return Array.from(document.querySelectorAll(SIDEBAR_SELECTOR), (element) => element.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0);
}

export const pointUnder = (boxes: DOMRect[], x: number, y: number) => boxes.some((box) => x > box.left && x < box.right && y > box.top && y < box.bottom);

export const boxUnder = (boxes: DOMRect[], rect: ScreenBox) =>
  boxes.some((box) => rect.left < box.right && box.left < rect.right && rect.top < box.bottom && box.top < rect.bottom);
