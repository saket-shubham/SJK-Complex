import { CHIP_GAP, type LabelPlace } from './scene/pose';

// Where the words of the scene's labels stand at one size of the window. The design gives
// every label an offset from the point it names; at a size it was not drawn for, the words
// could leave the stage or lie on the text. Pure. Every length is in px.

type Point = readonly [x: number, y: number];

export interface FreeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface LabelToFit {
  /** Where the point it names lands, in the coordinates of the free rectangle. */
  dot: Point;
  /** From the dot to the end of the leader, as designed. */
  offset: Point;
  /** How the words stand at that end. */
  place: LabelPlace;
  /** The measured size of the words' box. */
  width: number;
  height: number;
}

export interface FittedLabel {
  /** From the dot to the end of the leader, moved as far as was needed. */
  chip: Point;
  /** The leader's length, and its angle in degrees, clockwise from "to the right". */
  length: number;
  angle: number;
}

/** The left edge of the words, seen from the end of the leader. */
function leftOf({ place, width }: LabelToFit): number {
  if (place === 'centre') return -width / 2;
  return place === 'right' ? CHIP_GAP : -CHIP_GAP - width;
}

/** The box of the words when the leader ends at `end`. */
function boxAt(label: LabelToFit, [x, y]: Point): FreeRect {
  const left = x + leftOf(label);
  const top = y - (label.place === 'centre' ? label.height : label.height / 2);
  return { left, top, right: left + label.width, bottom: top + label.height };
}

/** How far a span has to move to lie between two limits. It is known to fit. */
function shift(from: number, to: number, min: number, max: number): number {
  if (from < min) return min - from;
  return to > max ? max - to : 0;
}

function overlap(a: FreeRect, b: FreeRect): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/**
 * The labels of one chapter, each moved the least that puts its words inside `free`, with its
 * leader worked out again. `null` when that cannot be done: words that are larger than the
 * rectangle, or two that lie on each other. The chapter's labels are then not shown.
 */
export function fitLabels(labels: readonly LabelToFit[], free: FreeRect): FittedLabel[] | null {
  const boxes: FreeRect[] = [];
  const fitted: FittedLabel[] = [];
  for (const label of labels) {
    if (label.width > free.right - free.left || label.height > free.bottom - free.top) return null;
    const end: Point = [label.dot[0] + label.offset[0], label.dot[1] + label.offset[1]];
    const drawn = boxAt(label, end);
    const dx = shift(drawn.left, drawn.right, free.left, free.right);
    const dy = shift(drawn.top, drawn.bottom, free.top, free.bottom);
    const box = boxAt(label, [end[0] + dx, end[1] + dy]);
    if (boxes.some((other) => overlap(other, box))) return null;
    boxes.push(box);
    const chip: Point = [label.offset[0] + dx, label.offset[1] + dy];
    fitted.push({
      chip,
      length: Math.hypot(...chip),
      angle: (Math.atan2(chip[1], chip[0]) * 180) / Math.PI,
    });
  }
  return fitted;
}
