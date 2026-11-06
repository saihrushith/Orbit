import { describe, expect, it } from 'vitest';
import { cellSelected, colTouched, copyBlock, isWholeRows, jumpTarget, makeRange, pasteTargets, rowTouched, selectedCells, wholeRowIndexes } from './gridSelection.js';

describe('ranges', () => {
  it('normalises any two corners and tests cells, rows and columns across several ranges', () => {
    const a = makeRange(3, 4, 1, 2);
    expect(a).toEqual({ r1: 1, r2: 3, c1: 2, c2: 4 });
    const ranges = [a, makeRange(8, 0, 8, 0)];
    expect(cellSelected(ranges, 2, 3)).toBe(true);
    expect(cellSelected(ranges, 8, 0)).toBe(true);
    expect(cellSelected(ranges, 5, 3)).toBe(false);
    expect(rowTouched(ranges, 8)).toBe(true);
    expect(colTouched(ranges, 1)).toBe(false);
  });
  it('lists each selected cell once where ranges overlap', () => {
    expect(selectedCells([makeRange(0, 0, 1, 1), makeRange(1, 1, 2, 2)]).length).toBe(7);
  });
  it('finds whole rows (full width) across ranges, each row once', () => {
    const ranges = [makeRange(2, 0, 3, 4), makeRange(3, 0, 5, 4), makeRange(9, 1, 9, 2)];
    expect(isWholeRows(ranges[0], 5)).toBe(true);
    expect(wholeRowIndexes(ranges, 5)).toEqual([2, 3, 4, 5]);
  });
});

describe('copyBlock', () => {
  const text = (r, c) => `${r}${c}`;
  it('copies one range, and several that share rows (side by side) or columns (stacked)', () => {
    expect(copyBlock([makeRange(0, 0, 1, 1)], text)).toEqual([['00', '01'], ['10', '11']]);
    expect(copyBlock([makeRange(0, 3, 1, 3), makeRange(0, 0, 1, 0)], text)).toEqual([['00', '03'], ['10', '13']]);
    expect(copyBlock([makeRange(5, 0, 5, 1), makeRange(2, 0, 2, 1)], text)).toEqual([['20', '21'], ['50', '51']]);
  });
  it('refuses ranges that do not line up', () => {
    expect(copyBlock([makeRange(0, 0, 1, 1), makeRange(4, 4, 5, 6)], text)).toBeNull();
  });
});

describe('jumpTarget (Ctrl+Arrow)', () => {
  const grid = [['a', 'b', '', 'c'], ['', '', '', ''], ['d', '', '', '']];
  const at = (r, c) => grid[r][c];
  it('runs to the end of a filled run, then to the next filled cell, then to the edge', () => {
    expect(jumpTarget(at, 3, 4, { r: 0, c: 0 }, 0, 1)).toEqual({ r: 0, c: 1 });   // a b ... stops at b
    expect(jumpTarget(at, 3, 4, { r: 0, c: 1 }, 0, 1)).toEqual({ r: 0, c: 3 });   // gap, next filled is c
    expect(jumpTarget(at, 3, 4, { r: 0, c: 0 }, 1, 0)).toEqual({ r: 2, c: 0 });   // empty below, next filled is d
    expect(jumpTarget(at, 3, 4, { r: 1, c: 1 }, 1, 0)).toEqual({ r: 2, c: 1 });   // nothing filled ahead: the edge
    expect(jumpTarget(at, 3, 4, { r: 0, c: 3 }, 0, 1)).toEqual({ r: 0, c: 3 });   // already at the edge
  });
});

describe('pasteTargets', () => {
  it('puts a copied row of three cells into those three cells, no new rows', () => {
    const out = pasteTargets([['a', 'b', 'c']], [makeRange(2, 1, 2, 1)], 10, 6);
    expect(out.writes).toEqual([{ r: 2, c: 1, value: 'a' }, { r: 2, c: 2, value: 'b' }, { r: 2, c: 3, value: 'c' }]);
    expect(out.clippedRows + out.clippedCols).toBe(0);
    expect(out.to).toEqual({ r: 2, c: 3 });
  });
  it('one value fills every selected cell, in every selected range', () => {
    const out = pasteTargets([['x']], [makeRange(0, 0, 1, 0), makeRange(5, 2, 5, 2)], 10, 6);
    expect(out.writes.map(w => [w.r, w.c, w.value])).toEqual([[0, 0, 'x'], [1, 0, 'x'], [5, 2, 'x']]);
  });
  it('a block repeats to fill a selection that is a whole multiple of it', () => {
    const out = pasteTargets([['1', '2']], [makeRange(0, 0, 1, 3)], 10, 6);
    expect(out.writes).toHaveLength(8);
    expect(out.writes.filter(w => w.r === 1).map(w => w.value)).toEqual(['1', '2', '1', '2']);
  });
  it('clips what falls past the last row or column instead of adding rows, and says how much', () => {
    const out = pasteTargets([['a', 'b'], ['c', 'd'], ['e', 'f']], [makeRange(8, 4, 8, 4)], 10, 6);
    expect(out.writes.map(w => [w.r, w.c])).toEqual([[8, 4], [8, 5], [9, 4], [9, 5]]);
    expect(out.clippedRows).toBe(1);
    expect(pasteTargets([['a', 'b', 'c']], [makeRange(0, 5, 0, 5)], 10, 6).clippedCols).toBe(2);
  });
});
