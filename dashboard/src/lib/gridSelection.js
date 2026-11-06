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
