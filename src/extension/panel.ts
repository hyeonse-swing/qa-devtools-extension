import {
  appendCapturedError,
  appendRecordedStep,
  buildErrorLogExport,
  buildFlowQaSuite,
  formatEventReference,
  hasExplicitAssertion,
  MAX_CAPTURED_ERRORS,
  MAX_RECORDED_STEPS,
  normalizeCapturedError,
  type BrowserErrorEventV1,
  type CapturedErrorInput,
  type FlowQaStep,
  type RawRecordedEvent,
} from '../core/index.js';

const extApi: any = (globalThis as any).browser ?? (globalThis as any).chrome;

type Locale = 'en' | 'ko';

type ExportSnapshot = {
  action: 'copy' | 'download';
  filename: string;
  content: string;
  trigger: HTMLButtonElement;
};

const COPY = {
  en: {
    privacy: '100% Local',
    includeDetails: 'Include detailed capture data',
    privacyNote: 'Off by default. Detailed capture includes page text, URLs, input values, messages, and stacks. Use synthetic data. Turning it off clears captures.',
    permissionNote: 'On the inspected tab, click the extension icon in the browser toolbar to grant temporary access. Then start capture here.',
    captureUnavailable: 'This tab could not be accessed. Use a normal webpage and click the extension icon in the browser toolbar, then start capture again.',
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
    copied: 'Copied to clipboard.',
    copyFailed: 'Could not copy. Select the JSON in the preview and copy it manually.',
    errorsHeading: 'Captured Errors',
    errorsPreview: 'errors.json preview',
    reviewTitle: 'Review this JSON export',
    reviewNote: 'The export can contain private data. Read the exact snapshot below. Cancel if it should stay in the panel.',
    reviewCancel: 'Cancel',
    reviewCopy: 'Confirm copy',
    reviewDownload: 'Confirm download',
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
    includeDetails: '상세 데이터 기록',
    privacyNote: '기본으로 꺼져 있습니다. 상세 기록에는 화면 문구, 주소, 입력값, 오류 메시지와 스택이 담깁니다. 합성 데이터로만 사용하세요. 끄면 기록을 지웁니다.',
    permissionNote: '검사할 탭에서 브라우저 도구 모음의 확장 아이콘을 눌러 임시 접근을 허용한 뒤 여기서 기록을 시작하세요.',
    captureUnavailable: '이 탭에 접근할 수 없습니다. 일반 웹페이지에서 브라우저 도구 모음의 확장 아이콘을 누른 뒤 기록을 다시 시작하세요.',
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
    copied: '클립보드에 복사했습니다.',
    copyFailed: '복사하지 못했습니다. 미리보기에서 JSON을 선택해 직접 복사하세요.',
    errorsHeading: '수집된 오류',
    errorsPreview: 'errors.json 미리보기',
    reviewTitle: '내보낼 JSON 확인',
    reviewNote: '이 파일에 개인정보가 포함될 수 있습니다. 아래에는 내보낼 내용 전체가 표시됩니다. 패널에만 남기려면 취소하세요.',
    reviewCancel: '취소',
    reviewCopy: '확인 후 복사',
    reviewDownload: '확인 후 다운로드',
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
let includeDetails = false;
let captureUnavailable = false;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let connected = true;
let steps: FlowQaStep[] = [];
let errors: BrowserErrorEventV1[] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const reviewDialog = $<HTMLDialogElement>('export-review');
let pendingExport: ExportSnapshot | null = null;

const port =
  extApi?.runtime?.connect
    ? extApi.runtime.connect({ name: 'ihyeon-qa-devtools' })
    : null;
const inspectedTabId =
  typeof extApi?.devtools?.inspectedWindow?.tabId === 'number'
    ? extApi.devtools.inspectedWindow.tabId
    : null;

if (port && typeof inspectedTabId === 'number') {
  port.postMessage({ type: 'init', tabId: inspectedTabId });
  port.onDisconnect.addListener(() => {
    connected = false;
    recording = picking = watchingErrors = false;
    captureUnavailable = true;
    render();
  });
  window.addEventListener('pagehide', () => {
    if (connected) port.disconnect();
  }, { once: true });
  port.onMessage.addListener((msg: any) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'qa:recorded-event' && msg.event && (recording || picking)) {
      pushRawEvent(msg.event as RawRecordedEvent);
    } else if (msg.type === 'qa:picker-done') {
      picking = false;
      render();
    } else if (msg.type === 'qa:captured-error' && msg.error && watchingErrors) {
      pushCapturedError(msg.error as CapturedErrorInput);
    } else if (msg.type === 'qa:capture-unavailable') {
      recording = picking = watchingErrors = false;
      captureUnavailable = true;
      render();
    }
  });
}

function pushRawEvent(event: RawRecordedEvent) {
  const nextSteps = appendRecordedStep(steps, event, MAX_RECORDED_STEPS, includeDetails);
  if (nextSteps.length === steps.length && nextSteps.every((step, i) => step === steps[i])) {
    return;
  }
  steps = nextSteps;
  render();
}

function pushCapturedError(raw: CapturedErrorInput) {
  const project = includeDetails ? $<HTMLInputElement>('input-project').value : 'devtools-capture';
  errors = appendCapturedError(errors, normalizeCapturedError(raw, { project, includeDetails }), MAX_CAPTURED_ERRORS);
  render();
}

function currentSuiteJson(): string {
  const suite = buildFlowQaSuite({
    suiteId: includeDetails ? $<HTMLInputElement>('input-suite-id').value : undefined,
    caseTitle: includeDetails ? $<HTMLInputElement>('input-case-title').value : undefined,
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

async function performExport(snapshot: ExportSnapshot) {
  if (snapshot.action === 'download') {
    downloadJson(snapshot.filename, snapshot.content);
    return;
  }

  const feedback = $('export-status');
  try {
    await navigator.clipboard.writeText(snapshot.content);
    feedback.textContent = COPY[locale].copied;
  } catch {
    feedback.textContent = COPY[locale].copyFailed;
  }
}

function requestExport(snapshot: ExportSnapshot) {
  if (reviewDialog.open) return;
  $('export-status').textContent = '';
  if (!includeDetails) {
    void performExport(snapshot);
    return;
  }

  pendingExport = snapshot;
  const t = COPY[locale];
  $('export-review-title').textContent = `${t.reviewTitle} · ${snapshot.filename}`;
  $('export-review-note').textContent = t.reviewNote;
  $('export-review-content').textContent = snapshot.content;
  $('export-cancel').textContent = t.reviewCancel;
  $('export-confirm').textContent = snapshot.action === 'copy' ? t.reviewCopy : t.reviewDownload;
  reviewDialog.showModal();
  $('export-review-content').scrollTop = 0;
  $('export-review-content').scrollLeft = 0;
}

function closeReview(confirm: boolean) {
  const snapshot = pendingExport;
  pendingExport = null;
  $('export-review-content').textContent = '';
  reviewDialog.close();
  if (!snapshot) return;
  const focusTarget = snapshot.trigger.isConnected ? snapshot.trigger : $('btn-copy-errors');
  focusTarget.focus();
  if (confirm) void performExport(snapshot);
}

$('export-cancel').addEventListener('click', () => closeReview(false));
$('export-confirm').addEventListener('click', () => closeReview(true));
reviewDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeReview(false);
});

function render() {
  const t = COPY[locale];
  document.documentElement.lang = locale;
  document.documentElement.dataset.theme = darkTheme ? 'dark' : 'light';

  $('privacy-badge').textContent = t.privacy;
  $('include-details-label').textContent = t.includeDetails;
  $('capture-privacy-note').textContent = t.privacyNote;
  $('permission-note').textContent = t.permissionNote;
  $('capture-unavailable').hidden = !captureUnavailable;
  $('capture-unavailable').textContent = captureUnavailable ? t.captureUnavailable : '';
  const capturing = recording || picking || watchingErrors;
  if (port && connected && capturing && heartbeat === null) {
    heartbeat = setInterval(() => {
      try {
        port.postMessage({ type: 'capture-heartbeat' });
      } catch {
        // The disconnect handler resets the capture controls.
      }
    }, 15_000);
  } else if ((!capturing || !connected) && heartbeat !== null) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  $<HTMLInputElement>('include-details').disabled = capturing;
  for (const id of ['btn-record', 'btn-pick-assert', 'btn-watch-errors']) {
    $<HTMLButtonElement>(id).disabled = Boolean(port) && !connected;
  }
  for (const id of ['input-suite-id', 'input-case-title', 'input-project']) {
    $<HTMLInputElement>(id).disabled = !includeDetails;
  }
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
  $('heading-errors-list').textContent = t.errorsHeading;
  $('heading-errors-json').textContent = t.errorsPreview;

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
  $('errors-preview').textContent = currentErrorsJson();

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
      refBtn.addEventListener('click', () => requestExport({
        action: 'copy',
        filename: 'error-reference.json',
        content: formatEventReference(err),
        trigger: refBtn,
      }));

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

$('include-details').addEventListener('change', () => {
  includeDetails = $<HTMLInputElement>('include-details').checked;
  if (!includeDetails) {
    steps = [];
    errors = [];
  }
  render();
});

$('btn-record').addEventListener('click', () => {
  recording = !recording;
  if (!recording) picking = false;
  captureUnavailable = false;
  if (port && typeof inspectedTabId === 'number') {
    port.postMessage({ type: recording ? 'start-recording' : 'stop-recording', includeDetails });
  }
  render();
});

$('btn-pick-assert').addEventListener('click', () => {
  picking = !picking;
  captureUnavailable = false;
  if (port && typeof inspectedTabId === 'number') {
    port.postMessage({ type: 'toggle-assertion-picker', enabled: picking, includeDetails });
  }
  render();
});

$('btn-add-assert').addEventListener('click', () => {
  steps.push({ type: 'assertVisible', locator: { by: 'testId', value: 'page-ready' }, visible: true });
  if (steps.length > MAX_RECORDED_STEPS) {
    steps = steps.slice(steps.length - MAX_RECORDED_STEPS);
  }
  render();
});

$('btn-clear-steps').addEventListener('click', () => { steps = []; render(); });
$('input-suite-id').addEventListener('input', render);
$('input-case-title').addEventListener('input', render);

$('btn-watch-errors').addEventListener('click', () => {
  watchingErrors = !watchingErrors;
  captureUnavailable = false;
  if (port && typeof inspectedTabId === 'number') {
    port.postMessage({ type: watchingErrors ? 'start-error-watch' : 'stop-error-watch', includeDetails });
  }
  render();
});

$('btn-clear-errors').addEventListener('click', () => { errors = []; render(); });
for (const [id, action, filename, previewId, serialize] of [
  ['btn-copy-suite', 'copy', 'recorded-flow.suite.json', 'suite-preview', currentSuiteJson],
  ['btn-download-suite', 'download', 'recorded-flow.suite.json', 'suite-preview', currentSuiteJson],
  ['btn-copy-errors', 'copy', 'errors.json', 'errors-preview', currentErrorsJson],
  ['btn-download-errors', 'download', 'errors.json', 'errors-preview', currentErrorsJson],
] as const) {
  const trigger = $<HTMLButtonElement>(id);
  trigger.addEventListener('click', () => {
    const content = serialize();
    $(previewId).textContent = content;
    requestExport({ action, filename, content, trigger });
  });
}

// Expose deterministic test hook for Playwright panel tests
(window as unknown as Record<string, unknown>).__qaPanelTestApi = {
  pushRawEvent,
  pushCapturedError,
  getSuiteJson: currentSuiteJson,
  getErrorsJson: currentErrorsJson,
};

render();
