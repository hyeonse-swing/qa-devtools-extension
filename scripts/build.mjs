import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const tscBin = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');

const chromiumDir = join(root, 'dist', 'extension');
const firefoxDir = join(root, 'dist', 'firefox');

await rm(join(root, 'dist'), { recursive: true, force: true });

// Compile pure core + MV3 extension scripts as native ESM
execFileSync(
  process.execPath,
  [
    tscBin,
    '--target', 'ES2022',
    '--module', 'ES2022',
    '--moduleResolution', 'Bundler',
    '--lib', 'ES2022,DOM',
    '--strict',
    '--skipLibCheck',
    '--rootDir', join(root, 'src'),
    '--outDir', chromiumDir,
    join(root, 'src', 'core', 'index.ts'),
    join(root, 'src', 'extension', 'background.ts'),
    join(root, 'src', 'extension', 'content-recorder.ts'),
    join(root, 'src', 'extension', 'page-route-tap.ts'),
    join(root, 'src', 'extension', 'page-error-tap.ts'),
    join(root, 'src', 'extension', 'devtools.ts'),
    join(root, 'src', 'extension', 'panel.ts'),
  ],
  { cwd: root, stdio: 'inherit' },
);

// Copy static MV3 manifest, icons & HTML/CSS into dist/extension/
await mkdir(chromiumDir, { recursive: true });
await cp(join(root, 'public'), chromiumDir, { recursive: true });

// Build Firefox MV3 package in dist/firefox/ with background.scripts & gecko settings
await cp(chromiumDir, firefoxDir, { recursive: true });
const chromiumManifest = JSON.parse(await readFile(join(chromiumDir, 'manifest.json'), 'utf8'));
const firefoxManifest = {
  ...chromiumManifest,
  background: {
    scripts: ['extension/background.js'],
    type: 'module',
  },
  browser_specific_settings: {
    gecko: {
      id: 'qa-devtools@hyeonse.dev',
      strict_min_version: '128.0',
    },
  },
};
await writeFile(join(firefoxDir, 'manifest.json'), `${JSON.stringify(firefoxManifest, null, 2)}\n`, 'utf8');
