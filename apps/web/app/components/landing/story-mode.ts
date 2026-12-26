import type { StorySwitch } from './story-switch';

// How the cabinet story runs in this window, for this visitor. Pure: what the browser says
// is handed in, and the hook of the page follows the media queries.

/**
 * plain   nothing is driven: the page as the server sent it
 * steps   the key frame of the current chapter, without movement between them
 * live    the scroll drives the scene
 */
export type StoryMode = 'plain' | 'steps' | 'live';

/** What the server draws, and the browser before its scripts run. */
export const SERVER_STORY_MODE: StoryMode = 'plain';

export interface StoryModeInput {
  /** `SHORT_QUERY` matches: the window is too low for a pinned scene. */
  short: boolean;
  /** The visitor asked for less motion. */
  reduced: boolean;
  /** The frame guard gave up on the live story in this session. */
  guardTripped: boolean;
  forced: StorySwitch;
}

export function storyMode({ short, reduced, guardTripped, forced }: StoryModeInput): StoryMode {
  if (short || forced === 'plain') return 'plain';
  if (reduced || forced === 'steps') return 'steps';
  // `still` runs without the guard, so an earlier verdict of it does not count there either.
  if (guardTripped && forced === 'full') return 'steps';
  return 'live';
}

/** Whether the idle float, the pointer's turn and the frame guard run: in `full` only. */
export function hasAmbientMotion(mode: StoryMode, forced: StorySwitch): boolean {
  return mode === 'live' && forced === 'full';
}
