// The frame guard: notices a device on which the live story is too slow to be pleasant.
// Pure: the clock is handed in.

/** So many scrolling frames in a row are looked at together. */
export const GUARD_FRAMES = 40;
/** The story is too slow when they take longer than this on average, in ms. */
export const GUARD_MS = 40;
/** A longer silence between two frames is a page that was away, not a slow frame. */
export const GUARD_PAUSE_MS = 1000;

export interface FrameGuard {
  /** Call it once in every frame of a scroll. True when the story is too slow. */
  frame(): boolean;
  /** Call it when a scroll has ended: the wait for the next one is not a frame. */
  rest(): void;
}

export function createFrameGuard(now: () => number): FrameGuard {
  let last: number | null = null;
  // The moments of the frames of this scroll, at most one more than are looked at.
  let times: number[] = [];
  const rest = () => {
    last = null;
    times = [];
  };
  return {
    rest,
    frame() {
      const time = now();
      if (last !== null && time - last > GUARD_PAUSE_MS) rest();
      last = time;
      times.push(time);
      if (times.length > GUARD_FRAMES + 1) times.shift();
      const first = times[0] ?? time;
      return times.length > GUARD_FRAMES && (time - first) / GUARD_FRAMES > GUARD_MS;
    },
  };
}
