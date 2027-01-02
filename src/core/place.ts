export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const SPACE = 6;
const EDGE = 8;

/**
 * Where a box of `size` goes so that it does not cover `area`: below it, else to its right, its left, or above.
 * When there is room nowhere it goes as low as the window allows.
 */
export function placeBeside(area: Area, size: { width: number; height: number }, view: { width: number; height: number }): { left: number; top: number } {
  const inside = (v: number, length: number, whole: number) => Math.max(EDGE, Math.min(v, whole - length - EDGE));
  const left = inside(area.left, size.width, view.width);
  const top = inside(area.top, size.height, view.height);
  const below = area.bottom + SPACE;
  if (below + size.height <= view.height - EDGE) return { left, top: Math.max(EDGE, below) };
  if (area.right + SPACE + size.width <= view.width - EDGE) return { left: Math.max(EDGE, area.right + SPACE), top };
  if (area.left - SPACE - size.width >= EDGE) return { left: Math.min(area.left - SPACE, view.width - EDGE) - size.width, top };
  if (area.top - SPACE - size.height >= EDGE) return { left, top: Math.min(area.top - SPACE, view.height - EDGE) - size.height };
  return { left, top: inside(below, size.height, view.height) };
}
