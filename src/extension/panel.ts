import {
  buildErrorLogExport,
  buildFlowQaSuite,
  formatEventReference,
  hasExplicitAssertion,
  normalizeCapturedError,
  normalizeRecordedSteps,
  type BrowserErrorEventV1,
  type CapturedErrorInput,
  type FlowQaStep,
  type RawRecordedEvent,
} from '../core/index.js';

declare const chrome: any;

type Locale = 'en' | 'ko';

const COPY = {
  en: {
    privacy: '100% Local',
    tabRecord: 'Record Flow',
    tabErrors: 'Errors',
    startRec: 'Start Recording',
    stopRec: 'Stop Recording',
    pickAssert: 'Pick Assertion',
    pickingAssert: 'Click Page Element...',
    addSampleAssert: '+ Add Assertion',
    clear: 'Clear',
    suiteId: 'Suite ID',
    caseTitle: 'Case Title',
    stepsHeading: 'Recorded Steps',
    suiteHeading: 'flow-qa/suite-1 JSON',
    copyJson: 'Copy JSON',
    copied: 'Copied',
    download: 'Download',
    watchErrors: 'Watch Errors',
    stopErrors: 'Stop Watching',
    copyErrors: 'Copy errors.json',
    project: 'Project Name',
    copyRef: 'Copy Ref',
    noSteps: 'No steps recorded yet. Click Start Recording or add a step.',
    noErrors: 'No errors captured yet. Click Watch Errors to tap the active tab.',
    assertWarning: 'Add at least one explicit assertion (assertVisible / assertText / assertUrl) so Flow QA can run this case.',
  },
  ko: {
    privacy: '100% 로컬 처리',
    tabRecord: '플로우 녹화',
    tabErrors: '오류 인스펙터',
    startRec: '녹화 시작',
    stopRec: '녹화 중지',
    pickAssert: '요소 Assertion 선택',
    pickingAssert: '페이지 요소를 클릭하세요...',
    addSampleAssert: '+ Assertion 추가',
    clear: '초기화',
    suiteId: '스위트 ID',
    caseTitle: '케이스 제목',
    stepsHeading: '녹화된 단계',
    suiteHeading: 'flow-qa/suite-1 JSON',
    copyJson: 'JSON 복사',
    copied: '복사됨',
    download: '다운로드',
    watchErrors: '오류 감시 시작',
    stopErrors: '오류 감시 중지',
    copyErrors: 'errors.json 복사',
    project: '프로젝트 이름',
    copyRef: '참조 복사',
    noSteps: '녹화된 단계가 없습니다. 녹화 시작을 누르거나 단계를 추가하세요.',
    noErrors: '수집된 오류가 없습니다. 오류 감시 시작을 눌러 현재 탭을 점검하세요.',
    assertWarning: 'Flow QA 실행을 위해 최소 1개의 명시적 assertion(assertVisible / assertText / assertUrl)을 추가하세요.',
  },
} as const;

let locale: Locale = 'en';
let darkTheme = false;
let recording = false;
let picking = false;
let watchingErrors = false;
let steps: FlowQaStep[] = [];
let errors: BrowserErrorEventV1[] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const port =
  typeof chrome !== 'undefined' && chrome.runtime?.connect
    ? chrome.runtime.connect({ name: 'ihyeon-qa-devtools' })
    : null;
const inspectedTabId =
  typeof chrome !== 'undefined' && chrome.devtools?.inspectedWindow
    ? chrome.devtools.inspectedWindow.tabId
    : null;

if (port && typeof inspectedTabId === 'number') {
  port.postMessage({ type: 'init', tabId: inspectedTabId });
  port.onMessage.addListener((msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'qa:recorded-event' && msg.event) {
      pushRawEvent(msg.event as RawRecordedEvent);
    } else if (msg.type === 'qa:picker-done') {
      picking = false;
      render();
    } else if (msg.type === 'qa:captured-error' && msg.error) {
      pushCapturedError(msg.error as CapturedErrorInput);
    }
  });
}

function pushRawEvent(event: RawRecordedEvent) {
  const next = normalizeRecordedSteps([event]);
  if (next.length === 0) return;
  const candidate = next[0];
  const prev = steps[steps.length - 1];
  if (candidate.type === 'open' && prev && prev.type === 'open' && prev.path === candidate.path) {
    return;
  }
  if (
    candidate.type === 'fill' &&
    prev &&
    prev.type === 'fill' &&
    prev.locator.by === candidate.locator.by &&
    prev.locator.value === candidate.locator.value &&
    (prev.locator.name ?? '') === (candidate.locator.name ?? '')
  ) {
    prev.value = candidate.value;
  } else {
    steps.push(candidate);
  }
  render();
}

function pushCapturedError(raw: CapturedErrorInput) {
  const project = $<HTMLInputElement>('input-project').value || 'devtools-capture';
  errors.push(normalizeCapturedError(raw, { project }));
  render();
}

function currentSuiteJson(): string {
  const suite = buildFlowQaSuite({
    suiteId: $<HTMLInputElement>('input-suite-id').value,
    caseTitle: $<HTMLInputElement>('input-case-title').value,
    steps,
  });
  return `${JSON.stringify(suite, null, 2)}\n`;
}

function currentErrorsJson(): string {
  return `${JSON.stringify(buildErrorLogExport(errors), null, 2)}\n`;
}

function downloadJson(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function render() {
  const t = COPY[locale];
  document.documentElement.lang = locale;
  document.documentElement.dataset.theme = darkTheme ? 'dark' : 'light';

  $('privacy-badge').textContent = t.privacy;
  $('tab-record').textContent = t.tabRecord;
  $('tab-errors').innerHTML = `${t.tabErrors} (<span id="error-count">${errors.length}</span>)`;
  $('lang-en').setAttribute('aria-pressed', String(locale === 'en'));
  $('lang-ko').setAttribute('aria-pressed', String(locale === 'ko'));

  $('btn-record').textContent = recording ? t.stopRec : t.startRec;
  $('btn-pick-assert').textContent = picking ? t.pickingAssert : t.pickAssert;
  $('btn-add-assert').textContent = t.addSampleAssert;
  $('btn-clear-steps').textContent = t.clear;
  $('lbl-suite-id').textContent = t.suiteId;
  $('lbl-case-title').textContent = t.caseTitle;
  $('heading-steps').textContent = t.stepsHeading;
  $('heading-suite-json').textContent = t.suiteHeading;
  $('btn-download-suite').textContent = t.download;

  $('btn-watch-errors').textContent = watchingErrors ? t.stopErrors : t.watchErrors;
  $('btn-clear-errors').textContent = t.clear;
  $('btn-copy-errors').textContent = t.copyErrors;
  $('btn-download-errors').textContent = t.download;
  $('lbl-project').textContent = t.project;

  const warning = $('assert-warning');
  if (steps.length > 0 && !hasExplicitAssertion(steps)) {
    warning.hidden = false;
    warning.textContent = t.assertWarning;
  } else {
    warning.hidden = true;
    warning.textContent = '';
  }

  const stepsList = $('steps-list');
  stepsList.textContent = '';
  if (steps.length === 0) {
    const li = document.createElement('li');
    const p = document.createElement('p');
    p.className = 'qa-empty';
    p.textContent = t.noSteps;
    li.appendChild(p);
    stepsList.appendChild(li);
  } else {
    steps.forEach((step, idx) => {
      const li = document.createElement('li');
      li.className = 'qa-item';
      const info = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'qa-item-title';
      title.textContent = `${idx + 1}. ${step.type}`;
      const meta = document.createElement('div');
      meta.className = 'qa-item-meta';
      meta.textContent = JSON.stringify(step);
      info.append(title, meta);

      const btns = document.createElement('div');
      btns.className = 'qa-actions';
      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'qa-btn';
      upBtn.textContent = '↑';
      upBtn.setAttribute('aria-label', `Move step ${idx + 1} up`);
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => {
        if (idx === 0) return;
        [steps[idx - 1], steps[idx]] = [steps[idx], steps[idx - 1]];
        render();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'qa-btn';
      delBtn.textContent = '×';
      delBtn.setAttribute('aria-label', `Delete step ${idx + 1}`);
      delBtn.addEventListener('click', () => {
        steps.splice(idx, 1);
        render();
      });

      btns.append(upBtn, delBtn);
      li.append(info, btns);
      stepsList.appendChild(li);
    });
  }

  $('suite-preview').textContent = currentSuiteJson();

  const errorsList = $('errors-list');
  errorsList.textContent = '';
  if (errors.length === 0) {
    const li = document.createElement('li');
    const p = document.createElement('p');
    p.className = 'qa-empty';
    p.textContent = t.noErrors;
    li.appendChild(p);
    errorsList.appendChild(li);
  } else {
    for (const err of [...errors].reverse()) {
      const li = document.createElement('li');
      li.className = 'qa-item';
      const info = document.createElement('div');
      const badge = document.createElement('span');
      badge.className = 'qa-item-error';
      badge.textContent = err.type;
      const title = document.createElement('div');
      title.className = 'qa-item-title';
      title.textContent = err.message;
      const meta = document.createElement('div');
      meta.className = 'qa-item-meta';
      meta.textContent = `${err.project} · ${err.eventId} · ${err.page}`;
      info.append(badge, title, meta);

      const refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'qa-btn';
      refBtn.textContent = t.copyRef;
      refBtn.addEventListener('click', async () => {
        await navigator.clipboard?.writeText(formatEventReference(err)).catch(() => {});
        refBtn.textContent = t.copied;
        setTimeout(() => { refBtn.textContent = COPY[locale].copyRef; }, 1200);
      });

      li.append(info, refBtn);
      errorsList.appendChild(li);
    }
  }
}

$('tab-record').addEventListener('click', () => {
  $('tab-record').setAttribute('aria-selected', 'true');
  $('tab-errors').setAttribute('aria-selected', 'false');
  $('view-record').hidden = false;
  $('view-errors').hidden = true;
});

$('tab-errors').addEventListener('click', () => {
  $('tab-record').setAttribute('aria-selected', 'false');
  $('tab-errors').setAttribute('aria-selected', 'true');
  $('view-record').hidden = true;
  $('view-errors').hidden = false;
});

$('lang-en').addEventListener('click', () => { locale = 'en'; render(); });
$('lang-ko').addEventListener('click', () => { locale = 'ko'; render(); });
$('theme-toggle').addEventListener('click', () => { darkTheme = !darkTheme; render(); });

$('btn-record').addEventListener('click', () => {
  recording = !recording;
  if (port && typeof inspectedTabId === 'number') {
    port.postMessage({ type: recording ? 'start-recording' : 'stop-recording', tabId: inspectedTabId });
  }
  render();
});

$('btn-pick-assert').addEventListener('click', () => {
  picking = !picking;
  if (port && typeof inspectedTabId === 'number') {
    port.postMessage({ type: 'toggle-assertion-picker', enabled: picking, tabId: inspectedTabId });
  }
  render();
});

$('btn-add-assert').addEventListener('click', () => {
  steps.push({ type: 'assertVisible', locator: { by: 'testId', value: 'page-ready' }, visible: true });
  render();
});

$('btn-clear-steps').addEventListener('click', () => { steps = []; render(); });
$('input-suite-id').addEventListener('input', render);
$('input-case-title').addEventListener('input', render);

$('btn-copy-suite').addEventListener('click', async () => {
  await navigator.clipboard?.writeText(currentSuiteJson()).catch(() => {});
  $('btn-copy-suite').textContent = COPY[locale].copied;
  setTimeout(() => { $('btn-copy-suite').textContent = COPY[locale].copyJson; }, 1200);
});

$('btn-download-suite').addEventListener('click', () => {
  const id = $<HTMLInputElement>('input-suite-id').value.trim() || 'recorded-flow';
  downloadJson(`${id}.suite.json`, currentSuiteJson());
});

$('btn-watch-errors').addEventListener('click', () => {
  watchingErrors = !watchingErrors;
  if (port && typeof inspectedTabId === 'number') {
    port.postMessage({ type: watchingErrors ? 'start-error-watch' : 'stop-error-watch', tabId: inspectedTabId });
  }
  render();
});

$('btn-clear-errors').addEventListener('click', () => { errors = []; render(); });
$('btn-copy-errors').addEventListener('click', async () => {
  await navigator.clipboard?.writeText(currentErrorsJson()).catch(() => {});
});
$('btn-download-errors').addEventListener('click', () => {
  downloadJson('errors.json', currentErrorsJson());
});

// Expose deterministic test hook for Playwright panel tests
(window as unknown as Record<string, unknown>).__qaPanelTestApi = {
  pushRawEvent,
  pushCapturedError,
  getSuiteJson: currentSuiteJson,
  getErrorsJson: currentErrorsJson,
};

render();
