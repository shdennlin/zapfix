import { describe, expect, it } from 'vitest';
import { placeBeside } from '../src/core/place.js';

const view = { width: 1000, height: 700 };
const size = { width: 280, height: 200 };
const at = (left: number, top: number, right: number, bottom: number) => placeBeside({ left, top, right, bottom }, size, view);

describe('where the note box goes', () => {
  it('goes below the area, in line with its left edge', () => expect(at(100, 50, 400, 150)).toEqual({ left: 100, top: 156 }));
  it('stays inside the window when the area is near the right edge', () => expect(at(900, 50, 990, 150)).toEqual({ left: 712, top: 156 }));
  it('goes to the right when there is no room below', () => expect(at(100, 300, 400, 600)).toEqual({ left: 406, top: 300 }));
  it('goes to the left when there is none on the right either', () => expect(at(500, 300, 900, 600)).toEqual({ left: 214, top: 300 }));
  it('goes above a wide area at the bottom', () => expect(at(10, 400, 990, 690)).toEqual({ left: 10, top: 194 }));
  it('beside a tall area it is kept inside the window', () => expect(at(100, -200, 400, 900)).toEqual({ left: 406, top: 8 }));
  it('covers an area that leaves no room, but is all in the window', () => expect(at(0, 0, 1000, 700)).toEqual({ left: 8, top: 492 }));
});
