import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from 'playwright';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
};

const BROWSER_TARGETS = [
  { name: 'chromium', launcher: chromium, distDir: path.join(repoRoot, 'dist', 'extension') },
  { name: 'firefox', launcher: firefox, distDir: path.join(repoRoot, 'dist', 'firefox') },
];

for (const { name, launcher, distDir } of BROWSER_TARGETS) {
  test(`[${name}] DevTools panel renders Record & Errors tabs in EN/KO and passes axe-core WCAG 2.0 A/AA in light & dark themes`, async () => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqPath = (req.url ?? '/panel.html').split('?')[0];
        const file = path.join(distDir, reqPath === '/' ? 'panel.html' : reqPath);
        const data = await readFile(file);
        const ext = path.extname(file);
        res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const browser = await launcher.launch();

    try {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${port}/popup.html`);
      assert.match(await page.locator('body').innerText(), /toolbar click grants temporary access/);
      assert.match(await page.locator('[lang="ko"]').innerText(), /임시 접근 권한/);
      await page.goto(`http://127.0.0.1:${port}/panel.html`);
      assert.match(await page.locator('#permission-note').innerText(), /click the extension icon/);

      // Verify bundled PNG icons decode cleanly in browser engine
      const iconDims = await page.evaluate(async () => {
        const check = src =>
          new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve({ src, w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = () => reject(new Error(`Failed to decode ${src}`));
            img.src = src;
          });
        return Promise.all([
          check('/icons/icon-16.png'),
          check('/icons/icon-48.png'),
          check('/icons/icon-128.png'),
        ]);
      });
      assert.deepEqual(iconDims, [
        { src: '/icons/icon-16.png', w: 16, h: 16 },
        { src: '/icons/icon-48.png', w: 48, h: 48 },
        { src: '/icons/icon-128.png', w: 128, h: 128 },
      ]);

      // Push synthetic recorded steps via test hook
      await page.evaluate(() => {
        const api = window.__qaPanelTestApi;
        api.pushRawEvent({ kind: 'navigate', path: '/returns' });
        api.pushRawEvent({ kind: 'fill', target: { tagName: 'input', testId: 'note-input' }, value: 'hi' });
        api.pushRawEvent({ kind: 'fill', target: { tagName: 'input', testId: 'note-input' }, value: 'Verified return' });
        api.pushRawEvent({ kind: 'click', target: { tagName: 'button', text: 'Approve' } });
        api.pushRawEvent({ kind: 'assertText', target: { tagName: 'span', testId: 'status' }, expected: 'Approved', match: 'equals' });
        api.pushCapturedError({ type: 'javascript', message: 'TypeError: Cannot read price', pageUrl: 'http://127.0.0.1:4173/checkout' });
        api.pushCapturedError({ type: 'network', message: 'POST /api/approve failed (503)', statusCode: 503, method: 'POST', pageUrl: 'http://127.0.0.1:4173/returns' });
      });

      const suiteJson = await page.evaluate(() => JSON.parse(window.__qaPanelTestApi.getSuiteJson()));
      assert.equal(suiteJson.schemaVersion, 'flow-qa/suite-1');
      assert.equal(suiteJson.cases[0].steps.length, 4);

      const errorsJson = await page.evaluate(() => JSON.parse(window.__qaPanelTestApi.getErrorsJson()));
      assert.equal(errorsJson.schemaVersion, 1);
      assert.equal(errorsJson.events.length, 2);
      assert.ok(!JSON.stringify(suiteJson).includes('Verified return'));
      assert.ok(!JSON.stringify(errorsJson).includes('Cannot read price'));
      await page.locator('#include-details').check();
      await page.evaluate(() => window.__qaPanelTestApi.pushCapturedError({ type: 'console', message: 'SYNTHETIC_DETAIL' }));
      assert.match(await page.evaluate(() => window.__qaPanelTestApi.getErrorsJson()), /SYNTHETIC_DETAIL/);
      await page.locator('#include-details').uncheck();
      assert.equal((await page.evaluate(() => JSON.parse(window.__qaPanelTestApi.getErrorsJson()))).events.length, 0);

      const axeSource = await readFile(path.join(repoRoot, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
      await page.addScriptTag({ content: axeSource });

      const assertZeroViolations = async label => {
        const result = await page.evaluate(async () =>
          window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }),
        );
        assert.equal(
          result.violations.length,
          0,
          `[${name}] ${label} axe violations: ${JSON.stringify(result.violations.map(v => ({ id: v.id, impact: v.impact })), null, 2)}`,
        );
      };

      // Light mode - Record tab (EN)
      await assertZeroViolations('Light Record EN');

      // Switch to Korean + Dark mode - Record tab
      await page.click('#lang-ko');
      assert.match(await page.locator('#permission-note').innerText(), /확장 아이콘/);
      await page.click('#theme-toggle');
      await assertZeroViolations('Dark Record KO');

      // Switch to Errors tab (Dark KO)
      await page.click('#tab-errors');
      await assertZeroViolations('Dark Errors KO');

      // Switch back to Light EN - Errors tab
      await page.click('#lang-en');
      await page.click('#theme-toggle');
      await assertZeroViolations('Light Errors EN');
    } finally {
      await browser.close();
      server.close();
    }
  });
}
