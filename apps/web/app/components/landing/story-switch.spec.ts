import { describe, expect, it } from 'vitest';
import {
  readGuardTripped,
  readStorySwitch,
  STORY_SWITCH_KEY,
  writeGuardTripped,
} from './story-switch';

function storageOf(entries: Record<string, string> = {}) {
  const values = new Map(Object.entries(entries));
  return () => ({
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  });
}
const blocked = () => {
  throw new Error('storage is blocked');
};

describe('the story switch', () => {
  it('is what is stored, for people and for programs', () => {
    for (const value of ['plain', 'steps', 'still', 'full']) {
      expect(readStorySwitch(storageOf({ [STORY_SWITCH_KEY]: value }), true)).toBe(value);
      expect(readStorySwitch(storageOf({ [STORY_SWITCH_KEY]: value }), false)).toBe(value);
    }
  });

  it('falls back when it is not set, unknown or cannot be read', () => {
    for (const storage of [storageOf(), storageOf({ [STORY_SWITCH_KEY]: 'fast' }), blocked]) {
      expect(readStorySwitch(storage, false)).toBe('full');
      expect(readStorySwitch(storage, true)).toBe('still');
    }
  });

  it('remembers the verdict of the guard, and does without storage', () => {
    const session = storageOf();
    expect(readGuardTripped(session)).toBe(false);
    writeGuardTripped(session);
    expect(readGuardTripped(session)).toBe(true);
    writeGuardTripped(blocked);
    expect(readGuardTripped(blocked)).toBe(false);
  });
});
