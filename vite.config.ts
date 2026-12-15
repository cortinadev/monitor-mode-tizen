import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const projectRoot = import.meta.dirname;
const appRoot = resolve(projectRoot, 'app');
const packageJson = JSON.parse(readFileSync(resolve(projectRoot, 'package.json'), 'utf8')) as {
  version: string;
};

/**
 * Single source of the compilation target for JS and CSS.
 *
 * Chromium 85 is the engine of Tizen 6.5 (2022 TVs) per Samsung's web engine table, and matches
 * required_version="6.5" in app/config.xml. Samsung lists the QN90F generation (2025) as
 * Tizen 9.0 / Chromium M120, but that is NOT confirmed on the owner's unit: keep this
 * conservative until the real versions are read on the TV, then raise it together with
 * required_version.
 *
 * Syntax is lowered to this target; runtime APIs are not polyfilled. tsconfig.app.json limits
 * the ES library to ES2021 (all available in Chromium 85) as a type-level guard. DOM APIs are not
 * guarded by the compiler: check support before using recent ones.
 */
const BROWSER_TARGET = 'chrome85';

/** Copies app/config.xml (outside Vite's public dir) into the package root. */
function tizenManifest(): Plugin {
  const source = resolve(appRoot, 'config.xml');
  return {
    name: 'tizen-manifest',
    apply: 'build',
    buildStart() {
      this.addWatchFile(source);
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'config.xml', source: readFileSync(source) });
    },
  };
}

/**
 * Turns Vite's module script into a classic deferred script.
 *
 * The bundle is a single IIFE, so it does not need module semantics. The packaged app is loaded
 * from local files, where `type="module"` and `crossorigin` can make the TV runtime refuse the
 * script. `defer` keeps the "DOM is parsed" guarantee that module scripts had.
 * scripts/verify-dist.mjs fails the build if the result is not what this intends.
 */
function classicScriptHtml(): Plugin {
  return {
    name: 'classic-script-html',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html
          .replace(/<script\b([^>]*)>/g, (_tag, attrs: string) => {
            const cleaned = attrs
              .replace(/\s+type=(["'])module\1/g, '')
              .replace(/\s+crossorigin(=(["'])[^"']*\2)?/g, '');
            return cleaned.includes(' src=') && !/\sdefer\b/.test(cleaned)
              ? `<script defer${cleaned}>`
              : `<script${cleaned}>`;
          })
          .replace(/<link\b([^>]*)>/g, (_tag, attrs: string) => {
            return `<link${attrs.replace(/\s+crossorigin(=(["'])[^"']*\2)?/g, '')}>`;
          });
      },
    },
  };
}

export default defineConfig({
  root: appRoot,
  // Relative URLs: the package is served from the app's local directory, not from a web root.
  base: './',
  publicDir: resolve(appRoot, 'public'),
  // Vite loads .env files from app/ only. The repo-root .env.local holds the TV IP and the
  // certificate profile for scripts/tv.sh and must never reach the bundle.
  envDir: appRoot,
  plugins: [tizenManifest(), classicScriptHtml()],
  // Shown in the diagnostics panel. The build time tells apart TV installs that share a version.
  // Types: app/src/build-info.d.ts.
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC'),
  },
  build: {
    outDir: resolve(projectRoot, 'dist'),
    emptyOutDir: true,
    target: BROWSER_TARGET,
    cssTarget: BROWSER_TARGET,
    // No module preload polyfill: the output is a classic script with no chunks to preload.
    modulePreload: false,
    cssCodeSplit: false,
    sourcemap: false,
    rolldownOptions: {
      output: {
        format: 'iife',
        // One file: dynamic imports are inlined instead of becoming chunks.
        codeSplitting: false,
        // Stable names make the package easy to inspect on the TV.
        entryFileNames: 'assets/[name].js',
        assetFileNames: 'assets/[name][extname]',
      },
    },
  },
  test: {
    // Vite's root is app/; tests are resolved from the repository root.
    root: projectRoot,
    include: ['tests/**/*.{test,spec}.ts', 'app/src/**/*.{test,spec}.ts'],
    environment: 'jsdom',
    // Until QA adds the first test, an empty run must not fail CI.
    passWithNoTests: true,
  },
});
