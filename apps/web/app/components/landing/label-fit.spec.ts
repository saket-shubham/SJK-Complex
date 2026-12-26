import { describe, expect, it } from 'vitest';
import { fitLabels, type LabelToFit } from './label-fit';

const FREE = { left: 100, top: 10, right: 500, bottom: 300 };
const LABEL: LabelToFit = {
  dot: [300, 150],
  offset: [30, -40],
  place: 'right',
  width: 80,
  height: 26,
};

describe('fitLabels', () => {
  it('leaves words that fit where the design has them', () => {
    const [label] = fitLabels([LABEL], FREE) ?? [];
    expect(label?.chip).toEqual([30, -40]);
    expect(label?.length).toBe(50);
    expect(label?.angle).toBeCloseTo(-53.13, 2);
  });

  it('moves words to the edge they would cross, for each way they stand', () => {
    const chipOf = (label: Partial<LabelToFit>) =>
      fitLabels([{ ...LABEL, ...label }], FREE)?.[0]?.chip;
    // right edge: 300 + x + 6 + 80 = 500
    expect(chipOf({ offset: [200, 0] })).toEqual([114, 0]);
    // left edge: 300 + x - 6 - 80 = 100
    expect(chipOf({ offset: [-190, 0], place: 'left' })).toEqual([-114, 0]);
    // top edge, words over the end: 150 + y - 26 = 10
    expect(chipOf({ offset: [0, -140], place: 'centre' })).toEqual([0, -114]);
    // bottom edge: 150 + y + 13 = 300
    expect(chipOf({ offset: [0, 200] })).toEqual([0, 137]);
  });

  it('gives up when words are too large or lie on each other', () => {
    expect(fitLabels([{ ...LABEL, width: 401 }], FREE)).toBeNull();
    expect(fitLabels([LABEL, { ...LABEL, offset: [60, -30] }], FREE)).toBeNull();
    expect(fitLabels([LABEL, { ...LABEL, offset: [30, -14] }], FREE)).toHaveLength(2);
    expect(fitLabels([], FREE)).toEqual([]);
  });
});
