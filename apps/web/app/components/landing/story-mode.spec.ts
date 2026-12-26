import { describe, expect, it } from 'vitest';
import { hasAmbientMotion, storyMode, type StoryModeInput } from './story-mode';

const USUAL: StoryModeInput = {
  short: false,
  reduced: false,
  guardTripped: false,
  forced: 'full',
};

describe('the mode of the story', () => {
  it.each<[string, Partial<StoryModeInput>, string]>([
    ['nothing stands against it', {}, 'live'],
    ['the window is too low', { short: true }, 'plain'],
    ['the window is too low, whatever is forced', { short: true, forced: 'steps' }, 'plain'],
    ['plain is forced', { forced: 'plain', reduced: true }, 'plain'],
    ['less motion is asked for', { reduced: true }, 'steps'],
    ['less motion is asked for, whatever is forced', { reduced: true, forced: 'still' }, 'steps'],
    ['steps are forced', { forced: 'steps' }, 'steps'],
    ['the guard tripped', { guardTripped: true }, 'steps'],
    ['the guard tripped, in a run without it', { guardTripped: true, forced: 'still' }, 'live'],
  ])('when %s', (_, given, mode) => {
    expect(storyMode({ ...USUAL, ...given })).toBe(mode);
  });

  it('has ambient motion only when live and full', () => {
    expect(hasAmbientMotion('live', 'full')).toBe(true);
    expect(hasAmbientMotion('live', 'still')).toBe(false);
    expect(hasAmbientMotion('steps', 'full')).toBe(false);
  });
});
