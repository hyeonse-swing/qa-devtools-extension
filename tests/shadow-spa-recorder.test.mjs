import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { hasExplicitAssertion, REDACTED_VALUE } from '../dist/extension/core/index.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extDir = path.join(repoRoot, 'dist', 'extension');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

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
    assert.ok(['open', 'click', 'fill', 'assertVisible', 'assertText', 'assertUrl'].includes(step.type));
    if (step.type === 'open' || step.type === 'assertUrl') {
      assert.equal(typeof step.path, 'string');
      assert.ok(step.path.startsWith('/'));
      if (step.type === 'open' && i > 0 && tc.steps[i - 1].type === 'open') {
        assert.notEqual(
          tc.steps[i - 1].path,
          step.path,
          `Duplicate consecutive open step for path ${step.path}`,
        );
      }
    } else {
      assert.ok(step.locator && VALID_LOCATOR_TYPES.has(step.locator.by), `Invalid locator: ${JSON.stringify(step)}`);
      assert.equal(typeof step.locator.value, 'string');
      assert.ok(step.locator.value.length > 0);
    }
  }
}

test('built content-recorder captures open Shadow DOM interactions + SPA history routing and exports valid flow-qa/suite-1 JSON with 0 panel axe violations', async () => {
  const server = http.createServer(async (req, res) => {
    try {
      const reqPath = (req.url ?? '/').split('?')[0];
      if (reqPath.startsWith('/ext/')) {
        const rel = reqPath.slice('/ext/'.length) || 'panel.html';
        const file = path.join(extDir, rel);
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
  const browser = await chromium.launch();

  try {
    const spaPage = await browser.newPage();
    await spaPage.goto(`${baseUrl}/spa`);

    // Install lightweight chrome.runtime message bridge before injecting the built recorder script
    await spaPage.evaluate(() => {
      const listeners = [];
      const captured = [];
      window.__capturedMessages = captured;
      window.__dispatchExtensionMessage = msg => {
        for (const fn of listeners) fn(msg);
      };
      window.chrome = {
        runtime: {
          sendMessage(msg) {
            captured.push(msg);
          },
          onMessage: {
            addListener(fn) {
              listeners.push(fn);
            },
          },
        },
      };
    });

    // Inject the actual built classic script bundle (must execute cleanly without module wrapper)
    await spaPage.addScriptTag({
      path: path.join(extDir, 'extension', 'content-recorder.js'),
    });

    // Start recording
    await spaPage.evaluate(() => {
      window.__dispatchExtensionMessage({ type: 'qa:recorder-start' });
    });

    // 1. Type into Shadow DOM input linked via ShadowRoot-local <label for="promo-code">
    const promoInput = spaPage.locator('qa-checkout-shell #promo-code');
    await promoInput.pressSequentially('SAVE20');

    // 2. Type into Shadow DOM password input (must be redacted)
    const pinInput = spaPage.locator('qa-checkout-shell [data-testid="card-pin"]');
    await pinInput.fill('9876');

    // 3. Click icon-only button inside nested open Shadow DOM (exercises css fallback locator)
    const iconBtn = spaPage.locator('qa-checkout-shell qa-action-bar button.icon-help');
    await iconBtn.click();

    // 4. Click inner <span> inside nested open Shadow DOM <button data-testid="shadow-continue">
    //    which resolves to the button testId and triggers history.pushState('/checkout/review')
    await spaPage.locator('qa-checkout-shell qa-action-bar [data-testid="shadow-continue"] span').click();
    await spaPage.waitForFunction(() => location.pathname === '/checkout/review');

    // 5. Click role+name button inside new route's Shadow DOM component
    //    which triggers replaceState('/checkout/review?confirmed=1') + duplicate pushState('/checkout/done')
    await spaPage.locator('qa-review-card button').click();
    await spaPage.waitForFunction(() => location.pathname === '/checkout/done');

    // 6. Exercise hashchange and popstate route tracking
    await spaPage.evaluate(() => {
      location.hash = '#receipt';
    });
    await spaPage.waitForFunction(() => location.hash === '#receipt');

    await spaPage.goBack();
    await spaPage.waitForFunction(() => location.pathname === '/checkout/done' && location.hash === '');

    // 7. Pick assertion inside Shadow DOM via assertion picker
    await spaPage.evaluate(() => {
      window.__dispatchExtensionMessage({ type: 'qa:toggle-picker', enabled: true });
    });
    await spaPage.locator('qa-review-card [data-testid="order-status"]').click();

    // 8. Stop recording and verify subsequent SPA route changes are ignored
    await spaPage.evaluate(() => {
      window.__dispatchExtensionMessage({ type: 'qa:recorder-stop' });
      history.pushState({}, '', '/after-stop');
    });

    // Wait briefly so any delayed checkRoute timers settle
    await spaPage.waitForTimeout(100);

    const capturedMessages = await spaPage.evaluate(() => window.__capturedMessages);
    const pickerDoneCount = capturedMessages.filter(m => m.type === 'qa:picker-done').length;
    assert.equal(pickerDoneCount, 1, 'Expected assertion picker to emit qa:picker-done once');

    const rawEvents = capturedMessages
      .filter(m => m.type === 'qa:recorded-event' && m.event)
      .map(m => m.event);
    assert.ok(rawEvents.length >= 10, `Expected at least 10 raw recorded events, got ${rawEvents.length}`);

    // Open the real DevTools panel and stream all captured raw events into it
    const panelPage = await browser.newPage();
    await panelPage.goto(`${baseUrl}/ext/panel.html`);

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

    // Verify Shadow DOM locators & deduplicated SPA steps
    assert.deepEqual(steps[0], { type: 'open', path: '/spa' });
    assert.deepEqual(steps[1], {
      type: 'fill',
      locator: { by: 'label', value: 'Promo Code' },
      value: 'SAVE20',
    });
    assert.deepEqual(steps[2], {
      type: 'fill',
      locator: { by: 'testId', value: 'card-pin' },
      value: REDACTED_VALUE,
    });

    // Icon-only nested shadow button fell back to a resolvable CSS selector
    assert.equal(steps[3].type, 'click');
    assert.equal(steps[3].locator.by, 'css');
    assert.match(steps[3].locator.value, /qa-checkout-shell.*qa-action-bar.*button\.icon-help/);

    // Clicking inner <span> resolved to the nested shadow <button data-testid="shadow-continue">
    assert.deepEqual(steps[4], {
      type: 'click',
      locator: { by: 'testId', value: 'shadow-continue' },
    });

    // Dynamic SPA history.pushState -> /checkout/review
    assert.deepEqual(steps[5], { type: 'open', path: '/checkout/review' });

    // Role + accessible name button inside Shadow DOM
    assert.deepEqual(steps[6], {
      type: 'click',
      locator: { by: 'role', value: 'button', name: 'Confirm Order' },
    });

    // replaceState, deduplicated pushState, hashchange, and popstate
    assert.deepEqual(steps[7], { type: 'open', path: '/checkout/review?confirmed=1' });
    assert.deepEqual(steps[8], { type: 'open', path: '/checkout/done' });
    assert.deepEqual(steps[9], { type: 'open', path: '/checkout/done#receipt' });
    assert.deepEqual(steps[10], { type: 'open', path: '/checkout/done' });

    // Assertion picked inside Shadow DOM
    assert.deepEqual(steps[11], {
      type: 'assertText',
      locator: { by: 'testId', value: 'order-status' },
      expected: 'Order confirmed',
      match: 'contains',
    });

    // Route change after qa:recorder-stop must NOT be recorded
    assert.equal(steps.length, 12);
    assert.equal(
      steps.some(s => s.type === 'open' && s.path === '/after-stop'),
      false,
    );

    // Verify generated CSS selector actually pierces Shadow DOM back to the exact element in Playwright
    await spaPage.goto(`${baseUrl}/spa`);
    assert.equal(await spaPage.locator(steps[3].locator.value).count(), 1);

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
        `${label} axe violations: ${JSON.stringify(result.violations.map(v => ({ id: v.id, impact: v.impact })), null, 2)}`,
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

test('page-route-tap.js + content-recorder.js deduplicate SPA history transitions without double events', async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html lang="en"><body><main>SPA Route Tap Test</main></body></html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const browser = await chromium.launch();

  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${port}/start`);

    await page.evaluate(() => {
      const listeners = [];
      const captured = [];
      window.__capturedMessages = captured;
      window.__dispatchExtensionMessage = msg => {
        for (const fn of listeners) fn(msg);
      };
      window.chrome = {
        runtime: {
          sendMessage(msg) {
            captured.push(msg);
          },
          onMessage: {
            addListener(fn) {
              listeners.push(fn);
            },
          },
        },
      };
    });

    await page.addScriptTag({ path: path.join(extDir, 'extension', 'content-recorder.js') });
    await page.addScriptTag({ path: path.join(extDir, 'extension', 'page-route-tap.js') });

    await page.evaluate(() => {
      window.__dispatchExtensionMessage({ type: 'qa:recorder-start' });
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
  } finally {
    await browser.close();
    server.close();
  }
});
