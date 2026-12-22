export interface TimeBox {
  id: string;
  /** Where the box starts and ends on the day's axis (minutes or pixels). */
  start: number;
  end: number;
}

export interface SideBySide {
  /** Which column the box sits in, counted from 0. */
  column: number;
  /** How many columns its group of overlapping boxes needs. */
  columns: number;
}

/**
 * Place boxes that overlap in time next to each other instead of on top of
 * each other. Boxes that only touch (one ends where the next starts) do not
 * overlap. Each run of boxes connected by overlaps forms a group, and every
 * box in a group gets the same number of columns so their widths match.
 */
export function layoutOverlaps(boxes: TimeBox[]): Record<string, SideBySide> {
  const sorted = [...boxes].sort((a, b) => a.start - b.start || b.end - a.end);
  const result: Record<string, SideBySide> = {};

  let group: TimeBox[] = [];
  let groupEnd = -Infinity;
  let columnEnds: number[] = [];
  const closeGroup = () => {
    for (const box of group) result[box.id].columns = columnEnds.length;
  };

  for (const box of sorted) {
    if (box.start >= groupEnd) {
      closeGroup();
      group = [];
      columnEnds = [];
      groupEnd = -Infinity;
    }
    // Reuse the first column whose last box has already ended.
    let column = columnEnds.findIndex((end) => end <= box.start);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(box.end);
    } else {
      columnEnds[column] = box.end;
    }
    result[box.id] = { column, columns: 1 };
    group.push(box);
    groupEnd = Math.max(groupEnd, box.end);
  }
  closeGroup();

  return result;
}
