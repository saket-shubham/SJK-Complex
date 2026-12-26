// @vitest-environment node
// What is written to a label and to an assembly line: one value for one property, in em of the
// scene, to three decimals. The stylesheet's opening and the page's script both take these.
import { describe, expect, it } from 'vitest';
import { CHIP_TRANSFORMS, LENGTH_PROPERTY, guideStyle, labelStyle } from './label-style.ts';
import {
  CHIP_GAP,
  GUIDE_COUNT,
  LABELS,
  leaderOf,
  poseAt,
  type GuidePose,
  type LabelPose,
} from './pose.ts';

const label = (over: Partial<LabelPose>): LabelPose => ({
  id: 'a0',
  opacity: 1,
  visible: true,
  dot: [0, 0],
  chip: [0, 0],
  length: 0,
  angle: 0,
  place: 'centre',
  struck: false,
  ...over,
});

describe('labelStyle', () => {
  it('puts the label on its point and the words at the end of the leader, in em', () => {
    const style = labelStyle(
      label({
        dot: [-3.14159, 2],
        chip: [1.23456, -2.5],
        length: 2.78849,
        angle: -63.7186,
        opacity: 0.375,
      }),
    );
    expect(style).toEqual({
      transform: 'translate(-3.142em,2em)',
      opacity: 0.375,
      visibility: 'visible',
      length: '2.788',
      turn: 'rotate(-63.719deg)',
      end: 'translate(1.235em,-2.5em)',
    });
  });

  it('takes the leader the pose worked out, whatever the place of the words', () => {
    const chip = [3, -4] as const;
    const style = labelStyle(label({ chip, ...leaderOf(chip) }));
    expect(style.length).toBe('5');
    expect(style.turn).toBe('rotate(-53.13deg)');
    expect(style.end).toBe('translate(3em,-4em)');
  });

  it('hides a label that is not shown, and writes no number a stylesheet cannot read', () => {
    const style = labelStyle(label({ visible: false, opacity: 0, dot: [1e-9, -1e-9] }));
    expect(style.visibility).toBe('hidden');
    expect(style.opacity).toBe(0);
    expect(style.transform).toMatch(/^translate\(-?0em,-?0em\)$/);
  });
});

describe('guideStyle', () => {
  it('lays the line from the part towards where it will sit', () => {
    const guide: GuidePose = {
      line: [
        [0, 0, 0],
        [1, 1, 1],
      ],
      from: [2.00049, -1.5],
      to: [5, 2.5],
      length: 5,
      angle: 53.1301,
      visible: true,
    };
    expect(guideStyle(guide)).toEqual({
      transform: 'translate(2em,-1.5em) rotate(53.13deg)',
      length: '5',
      visibility: 'visible',
    });
    expect(guideStyle({ ...guide, visible: false }).visibility).toBe('hidden');
  });
});

describe('what the two write at any moment of the story', () => {
  const NUMBER = String.raw`-?\d+(?:\.\d{1,3})?`;
  const PLACE = new RegExp(`^translate\\(${NUMBER}em,${NUMBER}em\\)$`);
  const TURN = new RegExp(`^rotate\\(${NUMBER}deg\\)$`);
  const LENGTH = new RegExp(`^\\d+(?:\\.\\d{1,3})?$`);
  const GUIDE = new RegExp(`^translate\\(${NUMBER}em,${NUMBER}em\\) rotate\\(${NUMBER}deg\\)$`);

  it.each(['wide', 'compact'] as const)('is plain text of em and degrees (%s)', (camera) => {
    for (let step = 0; step <= 40; step += 1) {
      const pose = poseAt(step / 8, camera);
      expect(pose.labels).toHaveLength(LABELS.length);
      expect(pose.guides).toHaveLength(GUIDE_COUNT);
      for (const style of pose.labels.map(labelStyle)) {
        expect(style.transform).toMatch(PLACE);
        expect(style.end).toMatch(PLACE);
        expect(style.turn).toMatch(TURN);
        expect(style.length).toMatch(LENGTH);
        expect(style.opacity).toBeGreaterThanOrEqual(0);
        expect(style.opacity).toBeLessThanOrEqual(1);
      }
      for (const style of pose.guides.map(guideStyle)) {
        expect(style.transform).toMatch(GUIDE);
        expect(style.length).toMatch(LENGTH);
      }
    }
  });
});

describe('where the words stand at the end of their leader', () => {
  it('is a share of their own size, and the gap of the design', () => {
    expect(LENGTH_PROPERTY).toBe('--kps-len');
    expect(CHIP_GAP).toBe(6);
    expect(CHIP_TRANSFORMS).toEqual({
      centre: 'translate(-50%,-100%)',
      right: 'translate(6px,-50%)',
      left: 'translate(calc(-100% - 6px),-50%)',
    });
    expect(Object.isFrozen(CHIP_TRANSFORMS)).toBe(true);
  });
});
