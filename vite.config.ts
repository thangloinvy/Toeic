import { readFileSync } from 'node:fs';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const pkg = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
) as { version?: string };

function getSupabaseOrigin(): string | null {
  const raw =
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // No valid Supabase URL in build env (e.g., demo build).
  }
  return null;
}

function supabasePreconnectPlugin() {
  const origin = getSupabaseOrigin();
  return {
    name: 'fc-supabase-preconnect',
    transformIndexHtml() {
      if (!origin) return [];
      return [
        {
          tag: 'link',
          attrs: { rel: 'preconnect', href: origin, crossorigin: '' },
          injectTo: 'head' as const,
        },
        {
          tag: 'link',
          attrs: { rel: 'dns-prefetch', href: origin },
          injectTo: 'head' as const,
        },
      ];
    },
  };
}

export default defineConfig({
  envPrefix: ['VITE_', 'NEXT_PUBLIC_'],
  plugins: [react(), tailwindcss(), supabasePreconnectPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  define: {
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __APP_VERSION__: JSON.stringify(pkg.version ?? '1.0.0'),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom|scheduler|react-is|use-sync-external-store)[\\/]/,
              priority: 40,
            },
            {
              name: 'supabase',
              test: /node_modules[\\/]@supabase[\\/]/,
              priority: 30,
            },
            {
              name: 'icons',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 25,
            },
            {
              name: 'charts',
              test: /node_modules[\\/](recharts|victory-vendor|d3-|internmap)/,
              priority: 20,
            },
            {
              name: 'audition-vrm',
              test: /node_modules[\\/]@pixiv[\\/]three-vrm(?:-animation)?[\\/]/,
              priority: 17,
            },
            {
              name: 'three-stage',
              test: /node_modules[\\/]three[\\/]/,
              priority: 18,
            },
            {
              // Structure Clinic also runs in live workspaces. Keep its imports
              // independent of the fixtures loaded by demoStore.
              name: 'demo-seeds',
              test: /src[\\/]data[\\/](demoSeed|day02HuySeed|ellisIslandSeed)\.ts$/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
