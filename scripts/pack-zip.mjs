import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const zipPath = join(root, `qa-devtools-extension-v${pkg.version}.zip`);

if (process.platform === 'win32') {
  execFileSync(
    'powershell',
    ['-NoProfile', '-Command', `Compress-Archive -Path '${join(root, 'dist', 'extension', '*')}' -DestinationPath '${zipPath}' -Force`],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('zip', ['-r', '-q', zipPath, '.'], {
    cwd: join(root, 'dist', 'extension'),
    stdio: 'inherit',
  });
}
console.log(`Packed MV3 extension archive: ${zipPath}`);
