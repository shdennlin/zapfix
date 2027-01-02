import { describe, expect, it } from 'vitest';
import { extendBy, flexGaps, gridGaps } from '../src/core/gaps.js';

const a = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const row = { column: false, mirrored: false, wrap: false, main: 20, cross: 10 };

describe('the gaps of a flex container', () => {
  const content = a(0, 0, 400, 100);
  it('lie between the items of a row, as high as the row', () => {
    expect(flexGaps([a(0, 0, 50, 40), a(70, 0, 120, 30), a(140, 0, 200, 30)], content, row)).toEqual([a(50, 0, 70, 40), a(120, 0, 140, 40)]);
  });
  it('lie between the items of a column', () => {
    expect(flexGaps([a(0, 0, 50, 40), a(0, 60, 80, 90)], content, { ...row, column: true })).toEqual([a(0, 40, 80, 60)]);
  });
  it('are only the gap, also when justify-content puts the items further apart', () => {
    expect(flexGaps([a(0, 0, 50, 40), a(350, 0, 400, 40)], content, row)).toEqual([a(190, 0, 210, 40)]);
  });
  it('lie between the lines too when the items wrap', () => {
    expect(flexGaps([a(0, 0, 190, 40), a(210, 0, 400, 40), a(0, 50, 190, 90)], content, { ...row, wrap: true })).toEqual([a(190, 0, 210, 40), a(0, 40, 400, 50)]);
  });
  it('are found in a reversed row', () => {
    expect(flexGaps([a(350, 0, 400, 40), a(280, 0, 330, 40)], content, { ...row, mirrored: true, wrap: true })).toEqual([a(330, 0, 350, 40)]);
  });
  it('are none without a gap or a second item', () => {
    expect(flexGaps([a(0, 0, 50, 40), a(50, 0, 90, 40)], content, { ...row, main: 0, cross: 0 })).toEqual([]);
    expect(flexGaps([a(0, 0, 50, 40)], content, row)).toEqual([]);
  });
});

describe('the gaps of a grid', () => {
  const content = a(10, 10, 230, 120);
  const tracks = { columns: [100, 100], rows: [50, 50], columnGap: 20, rowGap: 10, justify: 'normal', align: 'normal', mirrored: false };
  it('lie between its tracks, from edge to edge', () => {
    expect(gridGaps(content, tracks)).toEqual([a(110, 10, 130, 120), a(10, 60, 230, 70)]);
  });
  it('move with tracks that are centred or spread', () => {
    const wide = a(0, 0, 320, 50);
    const one = { ...tracks, rows: [50], rowGap: 0 };
    expect(gridGaps(wide, { ...one, justify: 'center' })).toEqual([a(150, 0, 170, 50)]);
    expect(gridGaps(wide, { ...one, justify: 'end' })).toEqual([a(200, 0, 220, 50)]);
    expect(gridGaps(a(0, 0, 320, 50), { ...one, justify: 'space-between' })).toEqual([a(150, 0, 170, 50)]);
  });
  it('are counted from the right when the page is', () => {
    expect(gridGaps(a(0, 0, 320, 50), { ...tracks, rows: [50], mirrored: true })).toEqual([a(200, 0, 220, 50)]);
  });
});

describe('the place the note box keeps free', () => {
  it('grows by the gaps next to the element, and not by others', () => {
    const el = a(100, 0, 150, 40);
    expect(extendBy(el, [a(80, 0, 100, 40), a(150, 0, 170, 40), a(300, 0, 320, 40)])).toEqual(a(80, 0, 170, 40));
    expect(extendBy(el, [a(0, 40, 400, 60)])).toEqual(a(100, 0, 150, 60));
  });
});
