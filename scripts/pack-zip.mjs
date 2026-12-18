import { execFileSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

const targetFlagIdx = process.argv.indexOf('--target');
const requestedTarget = targetFlagIdx >= 0 ? process.argv[targetFlagIdx + 1] : 'all';

const TARGETS = {
  chromium: {
    sourceDir: join(root, 'dist', 'extension'),
    zipPath: join(root, `qa-devtools-extension-v${pkg.version}.zip`),
    label: 'Chromium MV3',
  },
  firefox: {
    sourceDir: join(root, 'dist', 'firefox'),
    zipPath: join(root, `qa-devtools-extension-firefox-v${pkg.version}.zip`),
    label: 'Firefox MV3',
  },
};

const selectedKeys =
  requestedTarget === 'all'
    ? ['chromium', 'firefox']
    : requestedTarget in TARGETS
      ? [requestedTarget]
      : null;

if (!selectedKeys) {
  console.error(`Unknown --target "${requestedTarget}". Expected chromium, firefox, or all.`);
  process.exit(1);
}

for (const key of selectedKeys) {
  const { sourceDir, zipPath, label } = TARGETS[key];
  await rm(zipPath, { force: true });

  if (process.platform === 'win32') {
    execFileSync(
      'powershell',
      ['-NoProfile', '-Command', `Compress-Archive -Path '${join(sourceDir, '*')}' -DestinationPath '${zipPath}' -Force`],
      { stdio: 'inherit' },
    );
  } else {
    execFileSync('zip', ['-r', '-q', zipPath, '.'], {
      cwd: sourceDir,
      stdio: 'inherit',
    });
  }
  console.log(`Packed ${label} extension archive: ${zipPath}`);
}
