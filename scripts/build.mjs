import { execFileSync } from 'node:child_process';
import { cp, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const tscBin = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');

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
    '--outDir', join(root, 'dist', 'extension'),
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

// Copy static MV3 manifest & HTML/CSS into dist/extension/
await mkdir(join(root, 'dist', 'extension'), { recursive: true });
await cp(join(root, 'public'), join(root, 'dist', 'extension'), { recursive: true });
