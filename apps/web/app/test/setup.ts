// Runs before every test file in the `app` project.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  // Remove what the test rendered and undo any stubbed globals such as `fetch`.
  cleanup();
  vi.unstubAllGlobals();
});
