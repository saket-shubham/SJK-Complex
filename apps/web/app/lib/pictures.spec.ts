import { describe, expect, it } from 'vitest';
import { pictureNote } from './pictures';

const image = { url: '/api/v1/media/a.png', alt: 'A bolt', width: 40, height: 30 };
const NONE = {};
const OWN = { image };
const SAMPLE = { image: { ...image, standIn: true } };

describe('what a list says about its pictures', () => {
  it('says that drawings are drawings while no product has a photograph', () => {
    expect(pictureNote([NONE, NONE])).toBe(
      'The pictures are the category drawing, not photographs.',
    );
  });

  it('explains a sample picture and a missing photograph only where there is one', () => {
    expect(pictureNote([SAMPLE, SAMPLE])).toMatch(/Sample picture.*may differ from the product\.$/);
    expect(pictureNote([SAMPLE, NONE])).toMatch(/Sample picture.*shows the category drawing\.$/);
    expect(pictureNote([OWN, NONE])).toBe(
      'A product without a photograph shows the category drawing.',
    );
    expect(pictureNote([OWN])).toBe('');
  });
});
