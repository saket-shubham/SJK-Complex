// The switch that forces how the cabinet story runs, for support and for tests:
//
//   localStorage['kp-story'] = 'plain' | 'steps' | 'still' | 'full'
//
// Pure: storage is handed in, so that blocked storage (reading `window.localStorage` itself
// can throw) means "not set" and never an error on the page.

export const STORY_SWITCH_KEY = 'kp-story';
/** Set in the session's storage when the frame guard gave up on the live story. */
export const STORY_GUARD_KEY = 'kp-story-guard';

/**
 * plain   the page as it is without scripts: words beside a still cabinet
 * steps   one still picture for each chapter
 * still   driven by the scroll, without the idle float and without the frame guard
 * full    driven by the scroll, with both
 */
export const STORY_SWITCHES = ['plain', 'steps', 'still', 'full'] as const;
export type StorySwitch = (typeof STORY_SWITCHES)[number];

type StorageGetter = () => Pick<Storage, 'getItem' | 'setItem'>;

function read(storage: StorageGetter, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

/**
 * The switch as it stands. Not set, or set to something else: `full` for people, and `still`
 * for a browser that a program drives, so that its runs are the same each time.
 */
export function readStorySwitch(local: StorageGetter, automated: boolean): StorySwitch {
  const stored = read(local, STORY_SWITCH_KEY);
  return STORY_SWITCHES.find((value) => value === stored) ?? (automated ? 'still' : 'full');
}

export function readGuardTripped(session: StorageGetter): boolean {
  return read(session, STORY_GUARD_KEY) !== null;
}

/** Remembers the guard's verdict for the session, where the browser lets it. */
export function writeGuardTripped(session: StorageGetter): void {
  try {
    session().setItem(STORY_GUARD_KEY, '1');
  } catch {
    // Without storage the verdict holds until the page is loaded again.
  }
}
