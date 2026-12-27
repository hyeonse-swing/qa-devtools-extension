import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  appendCapturedError,
  appendRecordedStep,
  buildErrorLogExport,
  buildFlowQaSuite,
  formatEventReference,
  hasExplicitAssertion,
  inferLocator,
  isSensitiveInput,
  MAX_CAPTURED_ERRORS,
  MAX_RECORDED_STEPS,
  normalizeCapturedError,
  normalizeRecordedSteps,
  REDACTED_VALUE,
} from '../dist/extension/core/index.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function assertValidPng(filePath, expectedWidth, expectedHeight) {
  const buf = await readFile(filePath);
  assert.ok(buf.length >= 24, `PNG file too small: ${filePath}`);
  assert.deepEqual(buf.subarray(0, 8), PNG_SIGNATURE, `Invalid PNG signature: ${filePath}`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', `Missing IHDR chunk: ${filePath}`);
  assert.equal(buf.readUInt32BE(16), expectedWidth, `Unexpected PNG width in ${filePath}`);
  assert.equal(buf.readUInt32BE(20), expectedHeight, `Unexpected PNG height in ${filePath}`);
}

test('inferLocator follows testId > role+name > label > text > css priority', () => {
  assert.deepEqual(
    inferLocator({ tagName: 'button', testId: 'approve-btn', role: 'button', text: 'Approve' }),
    { by: 'testId', value: 'approve-btn' },
  );
  assert.deepEqual(
    inferLocator({ tagName: 'button', text: 'Approve return' }),
    { by: 'role', value: 'button', name: 'Approve return' },
  );
  assert.deepEqual(
    inferLocator({ tagName: 'input', labelText: 'Email address', inputType: 'email' }),
    { by: 'label', value: 'Email address' },
  );
  assert.deepEqual(
    inferLocator({ tagName: 'p', text: 'Approved successfully' }),
    { by: 'text', value: 'Approved successfully' },
  );
  assert.deepEqual(
    inferLocator({ tagName: 'button', cssSelector: 'qa-action-bar button.icon-help' }),
    { by: 'css', value: 'qa-action-bar button.icon-help' },
  );
});

test('normalizeRecordedSteps merges consecutive fills and masks sensitive inputs', () => {
  assert.equal(isSensitiveInput({ tagName: 'input', inputType: 'password' }), true);
  assert.equal(isSensitiveInput({ tagName: 'input', autocomplete: 'cc-number' }), true);
  assert.equal(isSensitiveInput({ tagName: 'input', nameAttr: 'api_token' }), true);
  assert.equal(isSensitiveInput({ tagName: 'input', nameAttr: 'cardPin' }), true);
  assert.equal(isSensitiveInput({ tagName: 'input', labelText: 'Card PIN' }), true);
  assert.equal(isSensitiveInput({ tagName: 'input', nameAttr: 'search_query' }), false);
  assert.equal(isSensitiveInput({ tagName: 'select', labelText: 'Shipping Method' }), false);
  assert.equal(isSensitiveInput({ tagName: 'input', labelText: 'Author' }), false);

  const steps = normalizeRecordedSteps([
    { kind: 'navigate', path: 'http://127.0.0.1:4173/login' },
    { kind: 'navigate', path: '/login' },
    { kind: 'fill', target: { tagName: 'input', testId: 'email' }, value: 'a' },
    { kind: 'fill', target: { tagName: 'input', testId: 'email' }, value: 'alice@example.com' },
    { kind: 'fill', target: { tagName: 'input', testId: 'pw', inputType: 'password' }, value: 'super-secret-123' },
    { kind: 'click', target: { tagName: 'button', text: 'Sign in' } },
    { kind: 'navigate', path: 'http://127.0.0.1:4173/dashboard?tab=overview#summary' },
    { kind: 'navigate', path: '/dashboard?tab=overview#summary' },
    { kind: 'assertText', target: { tagName: 'h1', testId: 'welcome' }, expected: 'Welcome', match: 'contains' },
  ], MAX_RECORDED_STEPS, true);

  assert.equal(steps.length, 6);
  assert.deepEqual(steps[0], { type: 'open', path: '/login' });
  assert.deepEqual(steps[1], { type: 'fill', locator: { by: 'testId', value: 'email' }, value: 'alice@example.com' });
  assert.deepEqual(steps[2], { type: 'fill', locator: { by: 'testId', value: 'pw' }, value: REDACTED_VALUE });
  assert.deepEqual(steps[3], { type: 'click', locator: { by: 'role', value: 'button', name: 'Sign in' } });
  assert.deepEqual(steps[4], { type: 'open', path: '/dashboard?tab=overview#summary' });
  assert.equal(hasExplicitAssertion(steps), true);

  const suite = buildFlowQaSuite({ suiteId: 'Login Flow!', caseTitle: 'Login check', steps });
  assert.equal(suite.schemaVersion, 'flow-qa/suite-1');
  assert.equal(suite.platform, 'web');
  assert.equal(suite.id, 'login-flow');
  assert.equal(suite.cases[0].steps.length, 6);
});

test('normalizeRecordedSteps handles select, press Enter -> act, assertUrl expected, and ring-buffer caps', () => {
  const steps = normalizeRecordedSteps([
    { kind: 'navigate', path: '/checkout' },
    { kind: 'select', target: { tagName: 'select', labelText: 'Shipping Method' }, value: 'standard' },
    { kind: 'select', target: { tagName: 'select', labelText: 'Shipping Method' }, value: 'express' },
    { kind: 'fill', target: { tagName: 'textarea', labelText: 'Delivery Note' }, value: 'Leave at door' },
    { kind: 'click', target: { tagName: 'input', inputType: 'checkbox', labelText: 'Accept Terms' } },
    { kind: 'press', target: { tagName: 'input', testId: 'coupon-input' }, key: 'Enter' },
    { kind: 'assertUrl', path: 'https://demo.example.com/checkout/done?ok=1' },
  ], MAX_RECORDED_STEPS, true);

  assert.deepEqual(steps, [
    { type: 'open', path: '/checkout' },
    { type: 'fill', locator: { by: 'label', value: 'Shipping Method' }, value: 'express' },
    { type: 'fill', locator: { by: 'label', value: 'Delivery Note' }, value: 'Leave at door' },
    { type: 'click', locator: { by: 'role', value: 'checkbox', name: 'Accept Terms' } },
    { type: 'act', instruction: 'Press Enter in [data-testid="coupon-input"]' },
    { type: 'assertUrl', expected: '/checkout/done?ok=1' },
  ]);
  assert.equal(hasExplicitAssertion(steps), true);

  // Bounded ring-buffer cap for steps (500)
  assert.equal(MAX_RECORDED_STEPS, 500);
  let buffered = [];
  for (let i = 1; i <= MAX_RECORDED_STEPS + 35; i += 1) {
    buffered = appendRecordedStep(buffered, {
      kind: 'click',
      target: { tagName: 'button', testId: `step-${i}` },
    }, MAX_RECORDED_STEPS, true);
  }
  assert.equal(buffered.length, MAX_RECORDED_STEPS);
  assert.deepEqual(buffered[0], { type: 'click', locator: { by: 'testId', value: 'step-36' } });
  assert.deepEqual(buffered[buffered.length - 1], {
    type: 'click',
    locator: { by: 'testId', value: `step-${MAX_RECORDED_STEPS + 35}` },
  });

  // Bounded ring-buffer cap for error events (200)
  assert.equal(MAX_CAPTURED_ERRORS, 200);
  let errorBuffer = [];
  for (let i = 1; i <= MAX_CAPTURED_ERRORS + 25; i += 1) {
    errorBuffer = appendCapturedError(
      errorBuffer,
      normalizeCapturedError(
        { type: 'javascript', message: `Error #${i}`, pageUrl: 'https://demo.example.com/' },
        { project: 'cap-test', eventId: `evt_${i}` },
      ),
    );
  }
  assert.equal(errorBuffer.length, MAX_CAPTURED_ERRORS);
  assert.equal(errorBuffer[0].eventId, 'evt_26');
  assert.equal(errorBuffer[errorBuffer.length - 1].eventId, `evt_${MAX_CAPTURED_ERRORS + 25}`);
});

test('error normalization strips query params and formats browser-error-log/v1 export and reference', () => {
  const ev = normalizeCapturedError(
    {
      type: 'network',
      message: 'POST /api/returns/RET-2421/approve failed (503)',
      pageUrl: 'https://demo.example.com/returns/RET-2421?token=secret123',
      requestUrl: 'https://demo.example.com/api/returns/RET-2421/approve?key=secret',
      method: 'post',
      statusCode: 503,
    },
    { project: 'return-desk', eventId: 'evt_503_1', includeDetails: true },
  );

  assert.equal(ev.schemaVersion, 1);
  assert.equal(ev.type, 'http');
  assert.equal(ev.page, 'https://demo.example.com/returns/RET-2421');
  assert.equal(ev.network?.url, 'https://demo.example.com/api/returns/RET-2421/approve');
  assert.equal(ev.network?.status, 503);
  assert.equal(ev.sdkVersion, '0.1.3-devtools');

  const exp = buildErrorLogExport([ev]);
  assert.equal(exp.schemaVersion, 1);
  assert.equal(exp.events.length, 1);

  assert.deepEqual(JSON.parse(formatEventReference(ev)), {
    project: 'return-desk',
    eventId: 'evt_503_1',
  });
});

test('Chromium & Firefox MV3 manifests enforce minimal permissions, gecko metadata, and valid PNG icons', async () => {
  const pkg = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8'));
  const extDir = path.join(repoRoot, 'dist', 'extension');
  const firefoxDir = path.join(repoRoot, 'dist', 'firefox');

  const chromiumManifest = JSON.parse(await readFile(path.join(extDir, 'manifest.json'), 'utf8'));
  const firefoxManifest = JSON.parse(await readFile(path.join(firefoxDir, 'manifest.json'), 'utf8'));

  const expectedIcons = {
    '16': 'icons/icon-16.png',
    '48': 'icons/icon-48.png',
    '128': 'icons/icon-128.png',
  };

  for (const [label, dir, manifest] of [
    ['Chromium', extDir, chromiumManifest],
    ['Firefox', firefoxDir, firefoxManifest],
  ]) {
    assert.equal(manifest.manifest_version, 3, `${label}: manifest_version`);
    assert.equal(manifest.version, pkg.version, `${label}: version`);
    assert.equal(manifest.host_permissions, undefined, `${label}: no host_permissions`);
    assert.equal(manifest.content_scripts, undefined, `${label}: no static content_scripts`);
    assert.deepEqual(manifest.permissions, ['activeTab', 'scripting'], `${label}: permissions`);
    assert.deepEqual(manifest.icons, expectedIcons, `${label}: icons`);
    assert.deepEqual(manifest.action.default_icon, expectedIcons, `${label}: action.default_icon`);

    for (const rel of [
      manifest.devtools_page,
      manifest.action.default_popup,
      'panel.html',
      'panel.css',
      'extension/background.js',
      'extension/devtools.js',
      'extension/panel.js',
      'extension/content-recorder.js',
      'extension/page-route-tap.js',
      'extension/page-error-tap.js',
    ]) {
      assert.ok(existsSync(path.join(dir, rel)), `Missing ${label} dist file: ${rel}`);
    }

    for (const size of [16, 48, 128]) {
      await assertValidPng(path.join(dir, 'icons', `icon-${size}.png`), size, size);
    }

    // Scripts injected via scripting.executeScript must be classic scripts (no ES export statements)
    for (const injected of [
      'extension/content-recorder.js',
      'extension/page-route-tap.js',
      'extension/page-error-tap.js',
    ]) {
      const code = await readFile(path.join(dir, injected), 'utf8');
      assert.equal(/\bexport\s*\{/.test(code), false, `${label} ${injected} must not emit ES export syntax`);
    }
  }

  // Chromium uses background.service_worker
  assert.deepEqual(chromiumManifest.background, {
    service_worker: 'extension/background.js',
    type: 'module',
  });
  assert.equal(chromiumManifest.browser_specific_settings, undefined);

  // Firefox uses background.scripts + browser_specific_settings.gecko
  assert.deepEqual(firefoxManifest.background, {
    scripts: ['extension/background.js'],
    type: 'module',
  });
  assert.equal(firefoxManifest.background.service_worker, undefined);
  assert.deepEqual(firefoxManifest.browser_specific_settings, {
    gecko: {
      id: 'qa-devtools@hyeonse.dev',
      strict_min_version: '128.0',
    },
  });
});

test('default exports exclude captured inputs, text, query and hash, and error details', () => {
  const marker = 'SYNTHETIC_PRIVATE_DATA';
  const steps = normalizeRecordedSteps([
    { kind: 'navigate', path: '/orders?data=' + marker + '#' + marker },
    { kind: 'fill', target: { tagName: 'input', testId: marker }, value: marker },
    { kind: 'assertText', target: { tagName: 'h1', text: marker }, expected: marker },
  ]);
  assert.deepEqual(steps, [
    { type: 'open', path: '/orders' },
    { type: 'fill', locator: { by: 'css', value: 'input' }, value: REDACTED_VALUE },
    { type: 'assertVisible', locator: { by: 'css', value: 'h1' }, visible: true },
  ]);
  const capture = {
    type: 'network', message: marker, stack: marker, pageUrl: 'https://example.test/' + marker,
    requestUrl: 'https://example.test/' + marker + '?q=' + marker, method: 'GET', statusCode: 503,
  };
  const preview = buildErrorLogExport([normalizeCapturedError(capture, { project: 'synthetic' })]);
  assert.equal(preview.events[0].page, 'https://example.test/');
  assert.equal(preview.events[0].network.status, 503);
  assert.ok(!JSON.stringify(preview).includes(marker));
  assert.equal(normalizeCapturedError(capture, { project: 'synthetic', includeDetails: true }).message, marker);
});
