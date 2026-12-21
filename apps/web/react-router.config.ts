import type { Config } from '@react-router/dev/config';

export default {
  // Public pages are rendered on the server so they are complete before any script runs
  // (docs/adr/0002-react-vite-rendering.md).
  ssr: true,
} satisfies Config;
