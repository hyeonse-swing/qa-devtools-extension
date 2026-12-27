import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const mime = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.png': 'image/png',
};

for (const [name, engine, output] of [
  ['Chromium', chromium, 'extension'],
  ['Firefox', firefox, 'firefox'],
]) {
  test(`${name}: review and cancellation protect full error and suite export snapshots`, async () => {
    const bundle = path.join(root, 'dist', output);
    const server = http.createServer(async (request, response) => {
      const filename = new URL(request.url, 'http://localhost').pathname.slice(1);
      try {
        const body = await readFile(path.join(bundle, filename));
        response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] });
        response.end(body);
      } catch {
        response.writeHead(404);
        response.end();
      }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 480, height: 700 } });
      await page.addInitScript(() => {
        window.captureTestCopies = [];
        Object.defineProperty(navigator, 'clipboard', {
          value: { async writeText(text) { window.captureTestCopies.push(text); } },
        });
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/panel.html`);
      const downloads = [];
      page.on('download', item => downloads.push(item));

      const dialog = page.getByRole('dialog');
      const review = page.locator('#export-review-content');
      const errorPreview = page.locator('#errors-preview');
      const suitePreview = page.locator('#suite-preview');
      const copies = () => page.evaluate(() => window.captureTestCopies);
      const logError = (message, stack) => page.evaluate(
        ([text, trace]) => window.__qaPanelTestApi.pushCapturedError({
          type: 'javascript', message: text, stack: trace, pageUrl: 'https://example.test/example',
        }), [message, stack],
      );

      // The default preview is masked and remains a one-click export.
      await logError('SYNTHETIC_MESSAGE', 'SYNTHETIC_STACK');
      await page.locator('#tab-errors').click();
      assert.doesNotMatch(await errorPreview.textContent(), /SYNTHETIC|stack/);
      await page.locator('#btn-copy-errors').click();
      assert.equal(await dialog.count(), 0);
      assert.equal((await copies())[0], await errorPreview.textContent());
      const [minimalDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#btn-download-errors').click(),
      ]);
      assert.equal(await dialog.count(), 0);
      assert.equal(await readFile(await minimalDownload.path(), 'utf8'), await errorPreview.textContent());
      const immediateDownloads = downloads.length;
      assert.equal(immediateDownloads, 1);

      await page.locator('#include-details').check();
      await logError('Detailed example <em id="not-a-node">literal</em>', 'SYNTHETIC_STACK');
      const raw = JSON.parse(await errorPreview.textContent());
      assert.equal(raw.events.at(-1).stack, 'SYNTHETIC_STACK');
      assert.equal(await errorPreview.locator('#not-a-node').count(), 0);

      // Escape closes the review and restores focus without exporting.
      await page.locator('#btn-copy-errors').click();
      assert.equal(await dialog.count(), 1);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'export-cancel');
      assert.equal(await review.textContent(), await errorPreview.textContent());
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'export-review-content');
      await page.keyboard.press('Escape');
      assert.equal(await dialog.count(), 0);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-copy-errors');
      assert.equal((await copies()).length, 1);
      assert.equal(downloads.length, immediateDownloads);

      // New captures refresh the live preview but leave the reviewed bytes alone.
      await page.locator('#btn-copy-errors').click();
      const frozen = await review.textContent();
      await logError('CAPTURE_AFTER_REVIEW', 'LATER_STACK');
      assert.match(await errorPreview.textContent(), /LATER_STACK/);
      assert.doesNotMatch(frozen, /LATER_STACK/);
      assert.equal(await review.textContent(), frozen);
      await dialog.getByRole('button', { name: 'Confirm copy' }).click();
      assert.equal((await copies())[1], frozen);

      await page.locator('#btn-download-errors').click();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      assert.equal(downloads.length, immediateDownloads);
      await page.locator('#btn-download-errors').click();
      const errorSnapshot = await review.textContent();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Confirm download' }).click(),
      ]);
      assert.equal(download.suggestedFilename(), 'errors.json');
      assert.equal(await readFile(await download.path(), 'utf8'), errorSnapshot);
      assert.equal(downloads.length, immediateDownloads + 1);

      // The same review applies to the recorder's JSON actions.
      await page.locator('#tab-record').click();
      await page.locator('#input-case-title').fill('Synthetic review case');
      await page.evaluate(() => window.__qaPanelTestApi.pushRawEvent({
        kind: 'fill', target: { tagName: 'input', testId: 'example' }, value: 'SYNTHETIC_INPUT',
      }));
      await page.locator('#btn-copy-suite').click();
      assert.match(await review.textContent(), /SYNTHETIC_INPUT/);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      assert.equal((await copies()).length, 2);
      await page.locator('#btn-copy-suite').click();
      const suiteCopy = await review.textContent();
      assert.equal(suiteCopy, await suitePreview.textContent());
      await dialog.getByRole('button', { name: 'Confirm copy' }).click();
      assert.equal((await copies())[2], suiteCopy);

      await page.locator('#btn-download-suite').click();
      await page.keyboard.press('Escape');
      assert.equal(downloads.length, immediateDownloads + 1);
      await page.locator('#btn-download-suite').click();
      const suiteFile = await review.textContent();
      const [suiteDownload] = await Promise.all([
        page.waitForEvent('download'),
        dialog.getByRole('button', { name: 'Confirm download' }).click(),
      ]);
      assert.equal(suiteDownload.suggestedFilename(), 'recorded-flow.suite.json');
      assert.equal(await readFile(await suiteDownload.path(), 'utf8'), suiteFile);
      assert.equal(downloads.length, immediateDownloads + 2);

      // The labeled, focusable preview is part of the existing bilingual panel.
      await page.locator('#lang-ko').click();
      await page.locator('#btn-copy-suite').click();
      assert.match(await dialog.getAttribute('aria-labelledby'), /export-review-title/);
      assert.match(await dialog.locator('h2').textContent(), /내보낼 JSON 확인/);
      assert.equal(await review.getAttribute('tabindex'), '0');
      const axe = await readFile(path.join(root, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
      await page.addScriptTag({ content: axe });
      const audit = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }));
      assert.deepEqual(audit.violations.map(({ id }) => id), []);
      await dialog.getByRole('button', { name: '취소' }).click();
      assert.equal((await copies()).length, 3);
      assert.equal(downloads.length, immediateDownloads + 2);
    } finally {
      await browser.close();
      server.close();
    }
  });
}
