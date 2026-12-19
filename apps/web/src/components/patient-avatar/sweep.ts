// Connect consecutive rings into a closed volume. Reuse the first vertex
// across the seam so the normals and shape-key offsets agree on both sides.
// Every channel (position, UV, colour, and any morph) receives the same two
// weighted end points. Taking their mean keeps flat soles on the floor.
export function sealRings(
  indices: number[],
  positions: number[],
  fields: { values: number[]; size: number }[],
  columns: number,
  rows: number,
  reverse: boolean,
) {
  const top = positions.length / 3;
  const first = top - columns * (rows + 1);
  const bottom = top + 1;
  for (const { values, size } of [{ values: positions, size: 3 }, ...fields]) {
    if (values.length !== top * size)
      throw Error("inconsistent_ring_attributes");
    for (const start of [first, first + rows * columns]) {
      for (let k = 0; k < size; k++) {
        let sum = 0;
        for (let i = 0; i < columns; i++) sum += values[(start + i) * size + k];
        values.push(sum / columns);
      }
    }
  }
  const tri = (a: number, b: number, c: number) => {
    if (reverse) indices.push(a, c, b);
    else indices.push(a, b, c);
  };
  for (let i = 0; i < columns; i++) {
    let a = first + i,
      b = first + ((i + 1) % columns);
    tri(top, a, b);
    for (let j = 0; j < rows; j++) {
      tri(a, b + columns, b);
      tri(a, a + columns, b + columns);
      a += columns;
      b += columns;
    }
    tri(bottom, b, a);
  }
}
