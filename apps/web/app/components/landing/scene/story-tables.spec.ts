// @vitest-environment node
// Two files name the groups of fittings and the six kinds they belong to: the scene
// (`pose.ts`), which colours them, and the story's data (`site/landing-story.ts`), which gives
// each kind its category of the store. The scene cannot take them from the other file: Node
// runs the scene files as they stand, without the `~/` alias. So the two are kept in step
// here: a choice of chapter 5 must leave out the same fittings in the picture as in the words.
import { describe, expect, it } from 'vitest';
import { FITTING_KINDS, GROUP_KIND as STORY_GROUP_KIND, TONE_GROUPS } from '~/site/landing-story';
import { GROUP_KIND, GROUPS, KINDS, LABELS } from './pose.ts';

describe("the scene's groups and kinds", () => {
  it('are the ones of the story, in its order', () => {
    expect([...GROUPS]).toEqual([...TONE_GROUPS]);
    expect([...KINDS]).toEqual([...FITTING_KINDS]);
    expect(GROUP_KIND).toEqual(STORY_GROUP_KIND);
  });

  it('give chapter 5 one label for each kind', () => {
    const named = LABELS.filter((label) => label.chapter === 5).map((label) => label.kind);
    expect(named).toEqual([...FITTING_KINDS]);
  });
});
