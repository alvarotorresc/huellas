// Markers that would sit on top of each other become one with a number. It works
// in screen pixels, so it holds at every zoom.

export interface ScreenPoint {
  id: string;
  x: number;
  y: number;
}

export interface Group {
  /** In the order given: put first whatever should name the group. */
  ids: string[];
  x: number;
  y: number;
}

function merge(into: Group, other: Group): void {
  const total = into.ids.length + other.ids.length;
  into.x = (into.x * into.ids.length + other.x * other.ids.length) / total;
  into.y = (into.y * into.ids.length + other.y * other.ids.length) / total;
  into.ids.push(...other.ids);
}

/** Groups until no two markers of `width` by `height` overlap. */
export function groupOverlapping(points: ScreenPoint[], width: number, height: number): Group[] {
  let groups: Group[] = points.map(({ id, x, y }) => ({ ids: [id], x, y }));
  let merged = true;
  // Merging moves the middle of a group, which can bring it onto another.
  while (merged) {
    merged = false;
    const next: Group[] = [];
    for (const group of groups) {
      const target = next.find(
        (other) => Math.abs(other.x - group.x) < width && Math.abs(other.y - group.y) < height,
      );
      if (target) {
        merge(target, group);
        merged = true;
      } else {
        next.push(group);
      }
    }
    groups = next;
  }
  return groups;
}
