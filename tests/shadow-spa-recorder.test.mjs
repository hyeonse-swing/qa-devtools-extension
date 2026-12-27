import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from 'playwright';
import { hasExplicitAssertion, REDACTED_VALUE } from '../dist/extension/core/index.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
};

const BROWSER_TARGETS = [
  {
    name: 'chromium',
    launcher: chromium,
    distDir: path.join(repoRoot, 'dist', 'extension'),
    namespace: 'chrome',
  },
  {
    name: 'firefox',
    launcher: firefox,
    distDir: path.join(repoRoot, 'dist', 'firefox'),
    namespace: 'browser',
  },
];

const SYNTHETIC_SPA_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Synthetic Shadow DOM SPA</title>
</head>
<body>
  <main id="app-root"></main>
  <script>
    class QaActionBar extends HTMLElement {
      connectedCallback() {
        if (this.shadowRoot) return;
        const root = this.attachShadow({ mode: 'open' });
        root.innerHTML = \`
          <div class="bar">
            <button type="button" class="icon-help"></button>
            <button type="button" data-testid="shadow-continue">
              <span>Continue to Review</span>
            </button>
          </div>
        \`;
        root.querySelector('[data-testid="shadow-continue"]').addEventListener('click', () => {
          history.pushState({ step: 'review' }, '', '/checkout/review');
          renderRoute();
        });
      }
    }

    class QaCheckoutShell extends HTMLElement {
      connectedCallback() {
        if (this.shadowRoot) return;
        const root = this.attachShadow({ mode: 'open' });
        root.innerHTML = \`
          <section class="shell">
            <h1>Checkout</h1>
            <label for="promo-code">Promo Code</label>
            <input id="promo-code" type="text" />
            <label for="card-pin">Card PIN</label>
            <input id="card-pin" data-testid="card-pin" type="password" />
            <label for="shipping-method">Shipping Method</label>
            <select id="shipping-method">
              <option value="standard">Standard</option>
              <option value="express">Express</option>
            </select>
            <label for="delivery-note">Delivery Note</label>
            <textarea id="delivery-note"></textarea>
            <label for="accept-terms">Accept Terms</label>
            <input id="accept-terms" type="checkbox" />
            <label for="gift-wrap">Gift Wrap</label>
            <input id="gift-wrap" type="radio" name="wrap" value="gift" />
            <qa-action-bar></qa-action-bar>
          </section>
        \`;
      }
    }

    class QaReviewCard extends HTMLElement {
      connectedCallback() {
        if (this.shadowRoot) return;
        const root = this.attachShadow({ mode: 'open' });
        root.innerHTML = \`
          <section class="review">
            <h2>Review Order</h2>
            <button type="button">Confirm Order</button>
            <p data-testid="order-status">Order confirmed</p>
          </section>
        \`;
        root.querySelector('button').addEventListener('click', () => {
          history.replaceState({ confirmed: true }, '', '/checkout/review?confirmed=1');
          history.pushState({ step: 'done' }, '', '/checkout/done');
          // Duplicate consecutive pushState to the same path must be deduplicated
          history.pushState({ step: 'done-dup' }, '', '/checkout/done');
          renderRoute();
        });
      }
    }

    customElements.define('qa-action-bar', QaActionBar);
    customElements.define('qa-checkout-shell', QaCheckoutShell);
    customElements.define('qa-review-card', QaReviewCard);

    function renderRoute() {
      const mount = document.getElementById('app-root');
      const p = location.pathname;
      if (p.startsWith('/checkout/review') || p.startsWith('/checkout/done')) {
        if (!mount.querySelector('qa-review-card')) {
          mount.innerHTML = '<qa-review-card></qa-review-card>';
        }
      } else {
        if (!mount.querySelector('qa-checkout-shell')) {
          mount.innerHTML = '<qa-checkout-shell></qa-checkout-shell>';
        }
      }
    }

    window.addEventListener('popstate', renderRoute);
    renderRoute();
  </script>
</body>
</html>`;

const VALID_LOCATOR_TYPES = new Set(['testId', 'role', 'label', 'text', 'css']);

function assertValidFlowQaSuite(suite) {
  assert.equal(suite.schemaVersion, 'flow-qa/suite-1');
  assert.equal(suite.platform, 'web');
  assert.equal(typeof suite.id, 'string');
  assert.ok(suite.id.length > 0);
  assert.equal(typeof suite.title, 'string');
  assert.ok(Array.isArray(suite.requirements) && suite.requirements.length >= 1);
  assert.ok(Array.isArray(suite.cases) && suite.cases.length >= 1);

  const tc = suite.cases[0];
  assert.equal(typeof tc.id, 'string');
  assert.equal(typeof tc.title, 'string');
  assert.ok(Array.isArray(tc.requirementIds) && tc.requirementIds.length >= 1);
  assert.ok(Array.isArray(tc.steps) && tc.steps.length >= 1);

  for (let i = 0; i < tc.steps.length; i += 1) {
    const step = tc.steps[i];
    assert.ok(['open', 'act', 'click', 'fill', 'assertVisible', 'assertText', 'assertUrl'].includes(step.type));
    if (step.type === 'open') {
      assert.equal(typeof step.path, 'string');
      assert.ok(step.path.startsWith('/'));
      if (i > 0 && tc.steps[i - 1].type === 'open') {
        assert.notEqual(
          tc.steps[i - 1].path,
          step.path,
          `Duplicate consecutive open step for path ${step.path}`,
        );
      }
    } else if (step.type === 'assertUrl') {
      assert.equal(typeof step.expected, 'string');
      assert.ok(step.expected.length > 0);
    } else if (step.type === 'act') {
      assert.equal(typeof step.instruction, 'string');
      assert.ok(step.instruction.trim().length > 0);
    } else {
      assert.ok(step.locator && VALID_LOCATOR_TYPES.has(step.locator.by), `Invalid locator: ${JSON.stringify(step)}`);
      assert.equal(typeof step.locator.value, 'string');
      assert.ok(step.locator.value.length > 0);
    }
  }
}

for (const { name, launcher, distDir, namespace } of BROWSER_TARGETS) {
  test(`[${name}] built content-recorder captures Shadow DOM, select/textarea/checkbox/radio/Enter, and SPA history routing with 0 panel axe violations`, async () => {
    const server = http.createServer(async (req, res) => {
      try {
        const reqPath = (req.url ?? '/').split('?')[0];
        if (reqPath.startsWith('/ext/')) {
          const rel = reqPath.slice('/ext/'.length) || 'panel.html';
          const file = path.join(distDir, rel);
          const data = await readFile(file);
          const ext = path.extname(file);
          res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
          res.end(data);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(SYNTHETIC_SPA_HTML);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });

    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const browser = await launcher.launch();

    try {
      const spaPage = await browser.newPage();
      await spaPage.goto(`${baseUrl}/spa`);

      // Install WebExtension runtime bridge (window.chrome on Chromium, window.browser on Firefox)
      await spaPage.evaluate(ns => {
        const listeners = new Set();
        const captured = [];
        window.__capturedMessages = captured;
        window.__dispatchExtensionMessage = msg => {
          for (const fn of [...listeners]) fn(msg);
        };
        window[ns] = {
          runtime: {
            sendMessage(msg) {
              captured.push(msg);
            },
            onMessage: {
              addListener(fn) {
                listeners.add(fn);
              },
              removeListener(fn) {
                listeners.delete(fn);
              },
            },
          },
        };
      }, namespace);

      // Inject the actual built classic script bundle (must execute cleanly without module wrapper)
      await spaPage.addScriptTag({
        path: path.join(distDir, 'extension', 'content-recorder.js'),
      });

      // Start recording
      await spaPage.evaluate(() => {
        window.__dispatchExtensionMessage({ type: 'qa:recorder-start', includeDetails: true });
      });

      // 1. Type into Shadow DOM input linked via ShadowRoot-local <label for="promo-code"> and press Enter
      const promoInput = spaPage.locator('qa-checkout-shell #promo-code');
      await promoInput.pressSequentially('SAVE20');
      await promoInput.press('Enter');

      // 2. Type into Shadow DOM password input (must be redacted)
      const pinInput = spaPage.locator('qa-checkout-shell [data-testid="card-pin"]');
      await pinInput.fill('9876');

      // 3. Change <select> inside Shadow DOM (must emit fill with selected value)
      const shippingSelect = spaPage.locator('qa-checkout-shell #shipping-method');
      await shippingSelect.selectOption('express');

      // 4. Type into <textarea> inside Shadow DOM including a newline (Enter in textarea must NOT emit press/act)
      const noteArea = spaPage.locator('qa-checkout-shell #delivery-note');
      await noteArea.click();
      await noteArea.pressSequentially('Ring bell');
      await noteArea.press('Enter');
      await noteArea.pressSequentially('Gate 2');

      // 5. Toggle checkbox via label click + select radio directly (must record single click each, zero fill events)
      await spaPage.locator('qa-checkout-shell label[for="accept-terms"]').click();
      await spaPage.locator('qa-checkout-shell #gift-wrap').click();

      // 6. Click icon-only button inside nested open Shadow DOM (exercises css fallback locator)
      const iconBtn = spaPage.locator('qa-checkout-shell qa-action-bar button.icon-help');
      await iconBtn.click();

      // 7. Click inner <span> inside nested open Shadow DOM <button data-testid="shadow-continue">
      //    which resolves to the button testId and triggers history.pushState('/checkout/review')
      await spaPage.locator('qa-checkout-shell qa-action-bar [data-testid="shadow-continue"] span').click();
      await spaPage.waitForFunction(() => location.pathname === '/checkout/review');

      // 8. Click role+name button inside new route's Shadow DOM component
      //    which triggers replaceState('/checkout/review?confirmed=1') + duplicate pushState('/checkout/done')
      await spaPage.locator('qa-review-card button').click();
      await spaPage.waitForFunction(() => location.pathname === '/checkout/done');

      // 9. Exercise hashchange and popstate route tracking
      await spaPage.evaluate(() => {
        location.hash = '#receipt';
      });
      await spaPage.waitForFunction(() => location.hash === '#receipt');

      await spaPage.goBack();
      await spaPage.waitForFunction(() => location.pathname === '/checkout/done' && location.hash === '');

      // 10. Pick assertion inside Shadow DOM via assertion picker
      await spaPage.evaluate(() => {
        window.__dispatchExtensionMessage({ type: 'qa:toggle-picker', enabled: true });
      });
      await spaPage.locator('qa-review-card [data-testid="order-status"]').click();

      // 11. Stop recording and verify subsequent SPA route changes are ignored
      await spaPage.evaluate(() => {
        window.__dispatchExtensionMessage({ type: 'qa:recorder-stop' });
        history.pushState({}, '', '/after-stop');
      });

      // Wait briefly so any delayed checkRoute timers settle
      await spaPage.waitForTimeout(100);

      const capturedMessages = await spaPage.evaluate(() => window.__capturedMessages);
      const pickerDoneCount = capturedMessages.filter(m => m.type === 'qa:picker-done').length;
      assert.equal(pickerDoneCount, 1, `[${name}] Expected assertion picker to emit qa:picker-done once`);

      const rawEvents = capturedMessages
        .filter(m => m.type === 'qa:recorded-event' && m.event)
        .map(m => m.event);
      assert.ok(rawEvents.length >= 14, `[${name}] Expected at least 14 raw recorded events, got ${rawEvents.length}`);

      // Verify checkbox/radio produced ZERO fill events
      const toggleFills = rawEvents.filter(
        ev =>
          ev.kind === 'fill' &&
          (ev.target?.inputType === 'checkbox' || ev.target?.inputType === 'radio'),
      );
      assert.equal(toggleFills.length, 0, `[${name}] Checkbox/radio must never emit fill events`);

      // Open the real DevTools panel and stream all captured raw events into it
      const panelPage = await browser.newPage();
      await panelPage.goto(`${baseUrl}/ext/panel.html`);
      await panelPage.locator('#include-details').check();

      await panelPage.evaluate(events => {
        const api = window.__qaPanelTestApi;
        for (const ev of events) {
          api.pushRawEvent(ev);
        }
      }, rawEvents);

      const suite = await panelPage.evaluate(() => JSON.parse(window.__qaPanelTestApi.getSuiteJson()));
      assertValidFlowQaSuite(suite);

      const steps = suite.cases[0].steps;
      assert.equal(hasExplicitAssertion(steps), true);

      // Verify exact normalized steps
      assert.deepEqual(steps[0], { type: 'open', path: '/spa' });
      assert.deepEqual(steps[1], {
        type: 'fill',
        locator: { by: 'label', value: 'Promo Code' },
        value: 'SAVE20',
      });
      assert.deepEqual(steps[2], {
        type: 'act',
        instruction: 'Press Enter in "Promo Code"',
      });
      assert.deepEqual(steps[3], {
        type: 'fill',
        locator: { by: 'testId', value: 'card-pin' },
        value: REDACTED_VALUE,
      });
      assert.deepEqual(steps[4], {
        type: 'fill',
        locator: { by: 'label', value: 'Shipping Method' },
        value: 'express',
      });
      assert.deepEqual(steps[5], {
        type: 'click',
        locator: { by: 'label', value: 'Delivery Note' },
      });
      assert.deepEqual(steps[6], {
        type: 'fill',
        locator: { by: 'label', value: 'Delivery Note' },
        value: 'Ring bell\nGate 2',
      });
      assert.deepEqual(steps[7], {
        type: 'click',
        locator: { by: 'role', value: 'checkbox', name: 'Accept Terms' },
      });
      assert.deepEqual(steps[8], {
        type: 'click',
        locator: { by: 'role', value: 'radio', name: 'Gift Wrap' },
      });

      // Icon-only nested shadow button fell back to a resolvable CSS selector
      assert.equal(steps[9].type, 'click');
      assert.equal(steps[9].locator.by, 'css');
      assert.match(steps[9].locator.value, /qa-checkout-shell.*qa-action-bar.*button\.icon-help/);

      // Clicking inner <span> resolved to the nested shadow <button data-testid="shadow-continue">
      assert.deepEqual(steps[10], {
        type: 'click',
        locator: { by: 'testId', value: 'shadow-continue' },
      });

      // Dynamic SPA history.pushState -> /checkout/review
      assert.deepEqual(steps[11], { type: 'open', path: '/checkout/review' });

      // Role + accessible name button inside Shadow DOM
      assert.deepEqual(steps[12], {
        type: 'click',
        locator: { by: 'role', value: 'button', name: 'Confirm Order' },
      });

      // replaceState, deduplicated pushState, hashchange, and popstate
      assert.deepEqual(steps[13], { type: 'open', path: '/checkout/review?confirmed=1' });
      assert.deepEqual(steps[14], { type: 'open', path: '/checkout/done' });
      assert.deepEqual(steps[15], { type: 'open', path: '/checkout/done#receipt' });
      assert.deepEqual(steps[16], { type: 'open', path: '/checkout/done' });

      // Assertion picked inside Shadow DOM
      assert.deepEqual(steps[17], {
        type: 'assertText',
        locator: { by: 'testId', value: 'order-status' },
        expected: 'Order confirmed',
        match: 'contains',
      });

      // Route change after qa:recorder-stop must NOT be recorded
      assert.equal(steps.length, 18);
      assert.equal(
        steps.some(s => s.type === 'open' && s.path === '/after-stop'),
        false,
      );

      // Verify generated CSS selector actually pierces Shadow DOM back to the exact element in Playwright
      await spaPage.goto(`${baseUrl}/spa`);
      assert.equal(await spaPage.locator(steps[9].locator.value).count(), 1);

      // Verify axe-core WCAG 2.0 A/AA 0 violations on the populated panel (Light EN & Dark KO)
      const axeSource = await readFile(path.join(repoRoot, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');
      await panelPage.addScriptTag({ content: axeSource });

      const assertZeroViolations = async label => {
        const result = await panelPage.evaluate(async () =>
          window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }),
        );
        assert.equal(
          result.violations.length,
          0,
          `[${name}] ${label} axe violations: ${JSON.stringify(result.violations.map(v => ({ id: v.id, impact: v.impact })), null, 2)}`,
        );
      };

      await assertZeroViolations('Populated Panel Light EN');
      await panelPage.click('#lang-ko');
      await panelPage.click('#theme-toggle');
      await assertZeroViolations('Populated Panel Dark KO');
    } finally {
      await browser.close();
      server.close();
    }
  });

  test(`[${name}] page-route-tap.js + content-recorder.js deduplicate SPA history transitions without double events`, async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html lang="en"><body><main>SPA Route Tap Test</main></body></html>');
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const browser = await launcher.launch();

    try {
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${port}/start`);

      await page.evaluate(ns => {
        const listeners = new Set();
        const captured = [];
        window.__capturedMessages = captured;
        window.__dispatchExtensionMessage = msg => {
          for (const fn of [...listeners]) fn(msg);
        };
        window[ns] = {
          runtime: {
            sendMessage(msg) {
              captured.push(msg);
            },
            onMessage: {
              addListener(fn) {
                listeners.add(fn);
              },
              removeListener(fn) {
                listeners.delete(fn);
              },
            },
          },
        };
      }, namespace);

      await page.addScriptTag({ path: path.join(distDir, 'extension', 'content-recorder.js') });
      await page.addScriptTag({ path: path.join(distDir, 'extension', 'page-route-tap.js') });

      await page.evaluate(() => {
        window.__dispatchExtensionMessage({ type: 'qa:recorder-start', includeDetails: true });
        history.pushState({}, '', '/items');
        history.pushState({}, '', '/items');
        history.replaceState({}, '', '/items?sort=asc');
        history.replaceState({}, '', '/items?sort=asc');
        location.hash = '#top';
      });

      await page.waitForTimeout(50);

      const paths = await page.evaluate(() =>
        window.__capturedMessages
          .filter(m => m.type === 'qa:recorded-event' && m.event?.kind === 'navigate')
          .map(m => m.event.path),
      );

      assert.deepEqual(paths, ['/start', '/items', '/items?sort=asc', '/items?sort=asc#top']);
      await page.evaluate(() => {
        window.__dispatchExtensionMessage({ type: 'qa:stop-all' });
        window.__ihyeonQaStopRouteTap();
      });
      await page.addScriptTag({ path: path.join(distDir, 'extension', 'content-recorder.js') });
      await page.addScriptTag({ path: path.join(distDir, 'extension', 'page-error-tap.js') });
      const originalHooks = await page.evaluate(() => {
        window.__captureBeforeStop = {
          console: console.error,
          history: history.pushState,
          fetch: window.fetch,
        };
        window.__dispatchExtensionMessage({ type: 'qa:errors-start' });
        window.__dispatchExtensionMessage({ type: 'qa:recorder-start' });
        history.pushState({}, '', '/safe?name=SYNTHETIC_PRIVATE#SYNTHETIC_PRIVATE');
        console.error('SYNTHETIC_PRIVATE');
        return !!window.__ihyeonQaRecorderInstalled && !!window.__ihyeonQaErrorTap;
      });
      assert.equal(originalHooks, true);
      await page.waitForFunction(() => window.__capturedMessages.some(m => m.type === 'qa:captured-error'));
      const minimal = await page.evaluate(() => window.__capturedMessages.slice(4));
      assert.ok(!JSON.stringify(minimal).includes('SYNTHETIC_PRIVATE'));
      assert.equal(minimal.at(-1).error.type, 'console');
      const afterStop = await page.evaluate(() => {
        const beforeCount = window.__capturedMessages.length;
        // Simulate the same stop calls used on disconnect by the background script.
        window.__dispatchExtensionMessage({ type: 'qa:stop-all' });
        window.__ihyeonQaErrorTap.stop();
        history.pushState({}, '', '/after-stop');
        console.error('SYNTHETIC_AFTER_STOP');
        return {
          beforeCount,
          recorderRemoved: !window.__ihyeonQaRecorderInstalled,
          errorTapRemoved: !window.__ihyeonQaErrorTap,
          consoleRestored: window.__captureBeforeStop.console !== console.error,
          historyRestored: window.__captureBeforeStop.history === history.pushState,
          fetchRestored: window.__captureBeforeStop.fetch !== window.fetch,
        };
      });
      assert.equal(afterStop.recorderRemoved, true);
      assert.equal(afterStop.errorTapRemoved, true);
      assert.equal(afterStop.consoleRestored, true);
      assert.equal(afterStop.historyRestored, true);
      assert.equal(afterStop.fetchRestored, true);
      await page.waitForTimeout(50);
      assert.equal(await page.evaluate(() => window.__capturedMessages.length), afterStop.beforeCount);
    } finally {
      await browser.close();
      server.close();
    }
  });
}
