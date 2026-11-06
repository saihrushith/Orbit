// Selection maths for the ATS sheet grid, so it behaves like Google Sheets: several ranges at once (Ctrl / Cmd), Shift to extend, whole rows and
// columns, Ctrl+arrow jumps. Everything here works on positions (row index, column index) and has no React in it.
// A range is { r1, r2, c1, c2 } with r1 <= r2 and c1 <= c2.

export const makeRange = (rA, cA, rB, cB) => ({ r1: Math.min(rA, rB), r2: Math.max(rA, rB), c1: Math.min(cA, cB), c2: Math.max(cA, cB) });
export const rangeHas = (rg, r, c) => r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2;
export const cellSelected = (ranges, r, c) => ranges.some(rg => rangeHas(rg, r, c));
export const rowTouched = (ranges, r) => ranges.some(rg => r >= rg.r1 && r <= rg.r2);
export const colTouched = (ranges, c) => ranges.some(rg => c >= rg.c1 && c <= rg.c2);
export const isWholeRows = (rg, colCount) => colCount > 0 && rg.c1 === 0 && rg.c2 === colCount - 1;
export const isWholeColumns = (rg, rowCount) => rowCount > 0 && rg.r1 === 0 && rg.r2 === rowCount - 1;

// Every selected cell once, even where ranges overlap, in row then column order.
export function selectedCells(ranges) {
  const seen = new Set();
  const cells = [];
  for (const rg of ranges) {
    for (let r = rg.r1; r <= rg.r2; r += 1) {
      for (let c = rg.c1; c <= rg.c2; c += 1) {
        const key = `${r}|${c}`;
        if (!seen.has(key)) { seen.add(key); cells.push([r, c]); }
      }
    }
  }
  return cells.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

// The rows touched by ranges that span every column (what Delete removes), each once.
export function wholeRowIndexes(ranges, colCount) {
  const rows = new Set();
  for (const rg of ranges) if (isWholeRows(rg, colCount)) for (let r = rg.r1; r <= rg.r2; r += 1) rows.add(r);
  return [...rows].sort((a, b) => a - b);
}

// Sheets copies several ranges only when they line up: the same rows side by side, or the same columns one under another.
// Returns the rows of text to put on the clipboard, or null when the ranges do not line up.
export function copyBlock(ranges, textAt) {
  if (!ranges.length) return null;
  const block = (rg) => { const out = []; for (let r = rg.r1; r <= rg.r2; r += 1) { const row = []; for (let c = rg.c1; c <= rg.c2; c += 1) row.push(textAt(r, c)); out.push(row); } return out; };
  if (ranges.length === 1) return block(ranges[0]);
  const sameRows = ranges.every(rg => rg.r1 === ranges[0].r1 && rg.r2 === ranges[0].r2);
  if (sameRows) {
    const ordered = [...ranges].sort((a, b) => a.c1 - b.c1);
    const parts = ordered.map(block);
    return parts[0].map((_, i) => parts.flatMap(p => p[i]));
  }
  const sameCols = ranges.every(rg => rg.c1 === ranges[0].c1 && rg.c2 === ranges[0].c2);
  if (sameCols) return [...ranges].sort((a, b) => a.r1 - b.r1).flatMap(block);
  return null;
}

// Ctrl+Arrow: where the cursor lands. From a filled cell with a filled neighbour it runs to the last cell of that filled run; otherwise to the next
// filled cell; with none ahead, to the edge of the sheet. `textAt(r, c)` gives the text of a cell.
export function jumpTarget(textAt, rowCount, colCount, from, dRow, dCol) {
  const filled = (r, c) => String(textAt(r, c) ?? '') !== '';
  const inside = (r, c) => r >= 0 && c >= 0 && r < rowCount && c < colCount;
  let { r, c } = from;
  const nr = r + dRow, nc = c + dCol;
  if (!inside(nr, nc)) return { r, c };
  if (filled(r, c) && filled(nr, nc)) {
    while (inside(r + dRow, c + dCol) && filled(r + dRow, c + dCol)) { r += dRow; c += dCol; }
    return { r, c };
  }
  r = nr; c = nc;
  while (!filled(r, c) && inside(r + dRow, c + dCol)) { r += dRow; c += dCol; }
  return { r, c };
}

// Paste, like Sheets: one copied value fills every selected cell; a block goes in from the top-left of the selection (the cells it covers are
// overwritten, no rows are added) and repeats to fill a selection that is a whole multiple of it. What does not fit on the sheet is clipped and counted.
// `table` is rows of text; returns { writes: [{ r, c, value }], clippedRows, clippedCols, to } where `to` is the far corner of the pasted block.
export function pasteTargets(table, ranges, rowCount, colCount) {
  const width = Math.max(1, ...table.map(row => row.length));
  const block = table.map(row => Array.from({ length: width }, (_, i) => row[i] ?? ''));
  const height = block.length;
  const none = { writes: [], clippedRows: 0, clippedCols: 0, to: null };
  if (!ranges.length || !height) return none;
  if (height === 1 && width === 1) {
    const writes = selectedCells(ranges).map(([r, c]) => ({ r, c, value: block[0][0] }));
    return { ...none, writes, to: writes.length ? { r: writes[writes.length - 1].r, c: writes[writes.length - 1].c } : null };
  }
  const rg = ranges[ranges.length - 1];
  const rangeH = rg.r2 - rg.r1 + 1, rangeW = rg.c2 - rg.c1 + 1;
  const tiled = (rangeH > height || rangeW > width) && rangeH % height === 0 && rangeW % width === 0;
  const spanH = tiled ? rangeH : height, spanW = tiled ? rangeW : width;
  const writes = [];
  let maxR = rg.r1, maxC = rg.c1;
  for (let i = 0; i < spanH; i += 1) {
    for (let j = 0; j < spanW; j += 1) {
      const r = rg.r1 + i, c = rg.c1 + j;
      if (r >= rowCount || c >= colCount) continue;
      writes.push({ r, c, value: block[i % height][j % width] });
      maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
    }
  }
  return { writes, clippedRows: Math.max(0, rg.r1 + spanH - rowCount), clippedCols: Math.max(0, rg.c1 + spanW - colCount), to: { r: maxR, c: maxC } };
}
