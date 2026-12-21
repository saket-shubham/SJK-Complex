import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  environments: {
    ssr: {
      build: {
        rollupOptions: {
          // The server bundle starts at our own module, which wraps React Router's handler so
          // that server.ts can pass request details (API address, request reference) into it.
          input: './server/render.ts',
        },
      },
    },
  },
  // Development only. Vite prepares the packages that browser code imports before the first
  // page view. React Router lists its own; ours go here. A package missing from this list
  // still works, but the first page view after a fresh install reloads itself once.
  optimizeDeps: {
    include: ['@tanstack/react-query', 'zod'],
  },
  plugins: [tailwindcss(), reactRouter()],
  resolve: {
    tsconfigPaths: true,
  },
});
