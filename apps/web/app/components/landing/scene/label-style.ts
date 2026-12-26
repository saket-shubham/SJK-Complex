// What is written to a leader label and to an assembly line of the cabinet scene.
//
// The pose (`pose.ts`) says where a label's point lands, where its words stand and how long its
// leader is, in em and not rounded. This file turns that into the values that are written: by
// the scene generator into the stylesheet, for the opening, and by the page's script through
// `style-writer.ts`, for every later moment. Both use these functions, so the stylesheet and
// the script can never write two different things for the same pose.
//
// The elements they are written to (`scene.generated.css` holds their classes):
//
//   root   class kps-lb, data-lb="<id>"   `transform`, `opacity`, `visibility`
//   line   class kps-lb-line              `LENGTH_PROPERTY` and `transform`
//   end    class kps-lb-end               `transform`; the words are inside it
//   guide  class kps-gl, data-gl="<n>"    `LENGTH_PROPERTY`, `transform`, `visibility`
//
// Everything is in em of the scene, so a label stays on the part it names whatever the size of
// the scene. Pure, and run by Node as it stands (the generator imports it): erasable TypeScript
// only, imports with the `.ts` extension.
import { CHIP_GAP, round3, type GuidePose, type LabelPlace, type LabelPose } from './pose.ts';

/**
 * The custom property that holds the length of a leader or of a guide: a plain number, of em.
 * The stylesheet makes the element that many em wide. A length cannot be written any other way
 * through `style-writer.ts`, and a line made longer by a scale would stretch its dashes.
 */
export const LENGTH_PROPERTY = '--kps-len';

const em = (length: number): string => `${String(round3(length))}em`;
const turned = (degrees: number): string => `rotate(${String(round3(degrees))}deg)`;

/** What one label is given. Each value is one property of one element. */
export interface LabelStyle {
  /** The root's `transform`: it puts the label on the point it names. */
  readonly transform: string;
  /** The root's `opacity`, 0 to 1. */
  readonly opacity: number;
  /** The root's `visibility`. */
  readonly visibility: 'visible' | 'hidden';
  /** The line's `LENGTH_PROPERTY`. */
  readonly length: string;
  /** The line's `transform`: it turns the leader towards its words. */
  readonly turn: string;
  /** The `transform` of the leader's end, where the words stand. */
  readonly end: string;
}

export function labelStyle(label: LabelPose): LabelStyle {
  return {
    transform: `translate(${em(label.dot[0])},${em(label.dot[1])})`,
    opacity: label.opacity,
    visibility: label.visible ? 'visible' : 'hidden',
    length: String(round3(label.length)),
    turn: turned(label.angle),
    end: `translate(${em(label.chip[0])},${em(label.chip[1])})`,
  };
}

/** What one assembly line is given. */
export interface GuideStyle {
  /** Its `transform`: from where the part is, turned towards where it will sit. */
  readonly transform: string;
  /** Its `LENGTH_PROPERTY`. */
  readonly length: string;
  readonly visibility: 'visible' | 'hidden';
}

export function guideStyle(guide: GuidePose): GuideStyle {
  return {
    transform: `translate(${em(guide.from[0])},${em(guide.from[1])}) ${turned(guide.angle)}`,
    length: String(round3(guide.length)),
    visibility: guide.visible ? 'visible' : 'hidden',
  };
}

/**
 * How the words stand at the end of their leader: the `transform` of the chip itself. Centred
 * words stand on the end with their lower edge. Words beside it are centred on it by their
 * height and keep `CHIP_GAP` px off it.
 *
 * These are shares of the chip's own size, where the design counts 26 px for a chip: so the
 * words stand right at any size of text. A label's place does not change while the story runs,
 * so the stylesheet holds these and the script need not write them.
 */
export const CHIP_TRANSFORMS: Readonly<Record<LabelPlace, string>> = Object.freeze({
  centre: 'translate(-50%,-100%)',
  right: `translate(${String(CHIP_GAP)}px,-50%)`,
  left: `translate(calc(-100% - ${String(CHIP_GAP)}px),-50%)`,
});
