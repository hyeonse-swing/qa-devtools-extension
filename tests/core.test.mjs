import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildErrorLogExport,
  buildFlowQaSuite,
  formatEventReference,
  hasExplicitAssertion,
  inferLocator,
  isSensitiveInput,
  normalizeCapturedError,
  normalizeRecordedSteps,
  REDACTED_VALUE,
} from '../dist/extension/core/index.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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
  assert.equal(isSensitiveInput({ tagName: 'input', nameAttr: 'search_query' }), false);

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
  ]);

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
    { project: 'return-desk', eventId: 'evt_503_1' },
  );

  assert.equal(ev.schemaVersion, 1);
  assert.equal(ev.type, 'http');
  assert.equal(ev.page, 'https://demo.example.com/returns/RET-2421');
  assert.equal(ev.network?.url, 'https://demo.example.com/api/returns/RET-2421/approve');
  assert.equal(ev.network?.status, 503);
  assert.equal(ev.sdkVersion, '0.1.1-devtools');

  const exp = buildErrorLogExport([ev]);
  assert.equal(exp.schemaVersion, 1);
  assert.equal(exp.events.length, 1);

  assert.deepEqual(JSON.parse(formatEventReference(ev)), {
    project: 'return-desk',
    eventId: 'evt_503_1',
  });
});

test('MV3 manifest.json enforces minimal permissions and references existing dist files', async () => {
  const extDir = path.join(repoRoot, 'dist', 'extension');
  const pkg = JSON.parse(await readFile(path.join(repoRoot, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(path.join(extDir, 'manifest.json'), 'utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'storage']);

  for (const rel of [
    manifest.devtools_page,
    manifest.background.service_worker,
    manifest.action.default_popup,
    'panel.html',
    'panel.css',
    'extension/devtools.js',
    'extension/panel.js',
    'extension/content-recorder.js',
    'extension/page-route-tap.js',
    'extension/page-error-tap.js',
  ]) {
    assert.ok(existsSync(path.join(extDir, rel)), `Missing dist/extension/${rel}`);
  }

  // Scripts injected via chrome.scripting.executeScript must be classic scripts (no ES export statements)
  for (const injected of [
    'extension/content-recorder.js',
    'extension/page-route-tap.js',
    'extension/page-error-tap.js',
  ]) {
    const code = await readFile(path.join(extDir, injected), 'utf8');
    assert.equal(/\bexport\s*\{/.test(code), false, `${injected} must not emit ES export syntax`);
  }
});
