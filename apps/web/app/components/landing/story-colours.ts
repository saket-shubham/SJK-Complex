import './landing.css';

// The colours that only the cabinet story uses, for the swatches on /design-system.
//
// They are plain properties of the palette's class (`.palette-peacock` in app.css), not tokens
// of the theme, so no utility of the site's stylesheet paints with them. Each has a class in
// landing.css instead, which reads the property. story-colours.spec.ts holds the three
// together: the property and its value in app.css, the class in landing.css, and this list.

export interface StoryColour {
  /** The property's name in app.css, without the two dashes. */
  readonly name: string;
  /** Its value, as the swatch states it. */
  readonly hex: string;
  /** The class of landing.css that paints a swatch in it. */
  readonly swatch: string;
}

export const STORY_COLOURS: readonly StoryColour[] = [
  { name: 'kps-peacock', hex: '#00525B', swatch: 'kps-swatch-peacock' },
  { name: 'kps-rail-bg', hex: '#00464E', swatch: 'kps-swatch-rail-bg' },
  { name: 'kps-soft', hex: '#D5EAE7', swatch: 'kps-swatch-soft' },
  { name: 'kps-deep', hex: '#00323A', swatch: 'kps-swatch-deep' },
  { name: 'kps-steel', hex: '#9FB4B6', swatch: 'kps-swatch-steel' },
  { name: 'kps-ply', hex: '#B98D57', swatch: 'kps-swatch-ply' },
  { name: 'kps-ply-line', hex: '#8A6238', swatch: 'kps-swatch-ply-line' },
  { name: 'kps-ply-pale', hex: '#F1DFBD', swatch: 'kps-swatch-ply-pale' },
];
