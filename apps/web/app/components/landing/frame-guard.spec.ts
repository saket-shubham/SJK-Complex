import { describe, expect, it } from 'vitest';
import { createFrameGuard, GUARD_FRAMES, GUARD_MS, GUARD_PAUSE_MS } from './frame-guard';

function run() {
  let time = 0;
  const guard = createFrameGuard(() => time);
  /** So many frames, each so many ms after the one before. The last verdict. */
  const frames = (count: number, ms: number) => {
    let verdict = false;
    for (let index = 0; index < count; index += 1) {
      time += ms;
      verdict = guard.frame();
    }
    return verdict;
  };
  return { guard, frames };
}

describe('the frame guard', () => {
  it('trips once enough frames in a row are too slow on average, and not before', () => {
    const { frames } = run();
    expect(frames(GUARD_FRAMES, GUARD_MS + 1)).toBe(false);
    expect(frames(1, GUARD_MS + 1)).toBe(true);
  });

  it('lets frames at the limit pass, and a few slow ones among quick ones', () => {
    expect(run().frames(200, GUARD_MS)).toBe(false);
    const { frames } = run();
    frames(100, 16);
    expect(frames(5, 200)).toBe(false);
  });

  it('counts afresh after a rest and after a pause', () => {
    const rested = run();
    rested.frames(GUARD_FRAMES, 60);
    rested.guard.rest();
    expect(rested.frames(GUARD_FRAMES, 60)).toBe(false);

    const paused = run();
    paused.frames(GUARD_FRAMES, 60);
    expect(paused.frames(1, GUARD_PAUSE_MS + 1)).toBe(false);
    expect(paused.frames(GUARD_FRAMES - 1, 60)).toBe(false);
  });
});
