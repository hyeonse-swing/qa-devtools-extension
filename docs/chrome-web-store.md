# Chrome Web Store & Firefox AMO Submission Pack (`v0.1.4`)

Ready-to-submit listing copy, policy disclosures, permission justifications, bundled icon specs, Firefox MV3 / AMO notes, and launch verification checklist for **`@ihyeon QA DevTools — Flow Recorder & Error Inspector`**.

---

## 1. Store Listing Metadata

| Field | Value |
| --- | --- |
| **Extension Name (EN)** | `@ihyeon QA DevTools — Flow Recorder & Error Inspector` |
| **Extension Name (KO)** | `@ihyeon QA DevTools — 플로우 녹화 & 오류 인스펙터` |
| **Short Name** | `@ihyeon QA` |
| **Version** | `0.1.4` (`Manifest V3` — Chromium & Firefox `>= 128.0`) |
| **Primary Category** | `Developer Tools` |
| **Languages** | `English`, `한국어 (Korean)` |
| **Official Homepage** | `https://qa.hyeonse.dev` |
| **Source Repository** | `https://github.com/hyeonse-swing/qa-devtools-extension` |
| **Support / Issues URL** | `https://github.com/hyeonse-swing/qa-devtools-extension/issues` |
| **Security & Privacy Policy** | `https://github.com/hyeonse-swing/qa-devtools-extension/blob/main/SECURITY.md` |

---

## 2. Short Descriptions (<= 132 characters)

### English (122 chars)

```text
Record Shadow DOM & SPA flows as flow-qa/suite-1 JSON and capture page errors as browser-error-log/v1 locally in DevTools.
```

### 한국어 (99 chars)

```text
Shadow DOM·SPA 플로우를 flow-qa/suite-1 JSON으로 녹화하고 페이지 오류를 browser-error-log/v1로 로컬 내보내기하는 DevTools 확장
```

---

## 3. Detailed Descriptions

### English

```text
@ihyeon QA DevTools is a 100% local Manifest V3 DevTools panel that turns real browser sessions into structured, reproducible QA artifacts — with zero cloud upload and minimal permissions.

KEY FEATURES

1. Flow Recorder (flow-qa/suite-1 JSON)
- Record clicks, text/textarea inputs, <select> choices, checkbox/radio toggles, Enter key submissions, route transitions, and explicit element assertions (assertVisible / assertText) directly from browser DevTools.
- Open Shadow DOM support via event.composedPath() resolves the deepest interactive element across nested shadow roots and prioritizes resilient locators (testId > role+name > label > text > css).
- Dynamic SPA routing support captures history.pushState, history.replaceState, popstate, and hashchange transitions with automatic deduplication of identical consecutive routes.
- Consecutive typing events into the same field are automatically merged, sensitive inputs (password, OTP, credit-card, token/secret fields) are automatically masked to ***REDACTED***, and bounded ring buffers (500 steps / 200 errors) protect long sessions from memory growth.
- Export schema-valid flow-qa/suite-1 JSON ready for @ihyeon/flow-qa and @ihyeon/qa-mcp.

2. Browser Error Inspector (browser-error-log/v1 JSON)
- Capture uncaught JavaScript errors, unhandled promise rejections, console.error calls, and fetch 4xx/5xx network failures strictly while error watching is active.
- Automatically strips URL query strings, request bodies, headers, and cookies to avoid accidental token or PII leakage.
- Export browser-error-log/v1 JSON and one-click { project, eventId } references for @ihyeon/error-to-test and qa.hyeonse.dev.

3. Privacy-First, Minimal Permissions & Accessible UI
- Uses only activeTab and scripting — no <all_urls>, no host_permissions, and no always-on content scripts.
- Runs 100% locally in browser memory; nothing is transmitted to external servers.
- Bilingual EN / KO interface with light & dark themes verified with axe-core (WCAG 2.0 A/AA, 0 violations).

HOW TO USE
1. Open Chrome DevTools (F12 or Cmd+Opt+I).
2. Switch to the "@ihyeon QA" panel tab.
3. Click "Start Recording" or "Watch Errors" on the inspected tab, then copy or download the JSON output.
```

### 한국어

```text
@ihyeon QA DevTools는 외부 서버 전송 없이 브라우저 내부에서만 동작하는 100% 로컬 Manifest V3 DevTools 확장 프로그램입니다. 실제 브라우저 세션을 재현 가능한 QA 산출물 JSON으로 바로 내보낼 수 있습니다.

핵심 기능

1. 플로우 녹화 (flow-qa/suite-1 JSON)
- 브라우저 DevTools 패널에서 클릭, 텍스트/textarea 입력, <select> 선택, 체크박스·라디오 토글, Enter 키 제출, 라우트 이동, 요소 Assertion(assertVisible / assertText)을 실시간으로 녹화합니다.
- event.composedPath() 기반 Open Shadow DOM 지원으로 중첩된 Shadow Root 내부의 실제 상호작용 요소를 정확히 찾고, 안정적인 로케이터 우선순위(testId > role+name > label > text > css)를 생성합니다.
- history.pushState, history.replaceState, popstate, hashchange를 추적해 동적 SPA 라우트 이동을 중복 없이 깔끔한 open 단계로 기록합니다.
- 동일 입력 필드의 연속 타이핑을 자동 병합하며, 비밀번호·OTP·카드번호·토큰 등 민감 필드는 자동으로 ***REDACTED***로 마스킹하고, 링 버퍼 상한(단계 500개 / 오류 200개)으로 장시간 녹화 시 메모리 사용을 안전하게 제한합니다.
- @ihyeon/flow-qa 및 @ihyeon/qa-mcp에서 바로 실행할 수 있는 flow-qa/suite-1 JSON으로 복사/다운로드합니다.

2. 오류 인스펙터 (browser-error-log/v1 JSON)
- 사용자가 감시를 켠 동안에만 미처리 JavaScript 예외, unhandledrejection, console.error, fetch 4xx/5xx 실패를 수집합니다.
- URL 쿼리스트링, 요청 본문, 헤더, 쿠키를 기본 제외하여 토큰이나 민감 정보 유출을 방지합니다.
- @ihyeon/error-to-test 및 qa.hyeonse.dev에서 바로 분석할 수 있는 browser-error-log/v1 JSON과 { project, eventId } 참조를 원클릭으로 복사/다운로드합니다.

3. 최소 권한 · 100% 로컬 처리 · 접근성 검증
- <all_urls>나 상시 주입 content script 없이 activeTab과 scripting 권한만 사용합니다.
- 모든 데이터는 브라우저 메모리에만 머무르며 외부 서버로 전송되지 않습니다.
- 한국어/영어 전환과 라이트/다크 테마를 지원하며 axe-core WCAG 2.0 A/AA 위반 0건을 검증했습니다.

사용 방법
1. Chrome DevTools(F12 또는 Cmd+Opt+I)를 엽니다.
2. "@ihyeon QA" 탭을 선택합니다.
3. 검사 중인 탭에서 "녹화 시작" 또는 "오류 감시 시작"을 누른 뒤 결과 JSON을 복사하거나 다운로드합니다.
```

---

## 4. Single-Purpose Statement

### English

> Provide a local-only Chrome DevTools panel for web developers and QA engineers to record user interaction flows as `flow-qa/suite-1` JSON and inspect runtime page errors as `browser-error-log/v1` JSON on the currently inspected tab.

### 한국어

> 웹 개발자와 QA 엔지니어가 현재 검사 중인 탭의 사용자 상호작용 플로우를 `flow-qa/suite-1` JSON으로 녹화하고 런타임 페이지 오류를 `browser-error-log/v1` JSON으로 점검·내보내기할 수 있는 로컬 전용 Chrome DevTools 패널을 제공합니다.

---

## 5. Per-Permission Justification (`public/manifest.json`)

`public/manifest.json` declares **only two permissions** (`activeTab`, `scripting`), **no `host_permissions`**, and **no static `content_scripts`**:

| Permission | Declared in `manifest.json` | Justification for Chrome Web Store Review |
| --- | --- | --- |
| `activeTab` | Yes | Grants temporary access when the user clicks the extension icon in the browser toolbar on the inspected webpage. Starting a capture in DevTools is a separate explicit action. Eliminates any need for `<all_urls>` or broad `host_permissions`. |
| `scripting` | Yes | Used exclusively with `chrome.scripting.executeScript` to inject bundled, local-only scripts (`extension/content-recorder.js`, `extension/page-route-tap.js`, and `extension/page-error-tap.js`) on demand into the active inspected tab when recording or error capture is started. Never executes remote code or `eval`. |
| `host_permissions` | **None** | Intentionally omitted to follow least-privilege MV3 design. |
| `content_scripts` | **None** | Intentionally omitted; zero code runs on web pages until the user explicitly starts recording or error watching from DevTools. |
| **Remote Code** | **None** | 100% of JavaScript, HTML, and CSS is compiled and bundled locally inside the uploaded `.zip` package. |

---

## 6. Privacy & Zero-Telemetry Declaration

Use these exact disclosures in the Chrome Web Store **Privacy practices** tab:

- **How is data processed?** At the user’s request, recorded interactions and captured errors are processed locally in memory. Users can copy or download the JSON. The extension has no server or upload mechanism.
- **Zero telemetry / analytics / network calls:** The extension makes zero outbound HTTP/WebSocket requests, loads zero third-party analytics SDKs, and has zero backend servers.
- **Built-in data minimization & redaction:**
  - Minimal capture keeps route paths, structural locators, error types, origins, and status codes. It excludes queries, fragments, input values, page text, raw error messages, and stacks.
  - Detailed capture requires explicit opt-in. Copying or downloading detailed JSON requires confirming the exact preview. Turning detailed capture off clears captures. Stopping capture or closing the panel removes observation hooks.
  - Inputs with `type="password"`, sensitive `autocomplete` hints (`current-password`, `new-password`, `one-time-code`, `cc-number`, `cc-csc`, `cc-exp`), or secret-like names/labels (`password`, `token`, `secret`, `cvv`, `card`, `otp`, `pin`, `auth`, `ssn`) are replaced locally with `***REDACTED***`.
  - Captured network error events strip URL query parameters, request bodies, headers, and cookies by default.
- **Chrome Web Store User Data Policy certifications:**
  - I do not sell or transfer user data to third parties.
  - I do not use or transfer user data for purposes unrelated to the item's single purpose.
  - I do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## 7. Required Store Assets & Dimensions

| Asset | Required? | Exact Dimensions | Format & Rules | Notes for This Extension |
| --- | --- | --- | --- | --- |
| **Store & Extension Icons** | Required (**Bundled**) | `16×16`, `48×48`, `128×128 px` | PNG with transparency (128px uses 96×96 artwork centered with 16px padding) | **Already bundled** in `public/icons/icon-{16,48,128}.png`, declared in `icons` & `action.default_icon` in both Chromium and Firefox manifests, and verified by automated PNG header/dimension tests. |
| **Screenshots** | Required (1–5) (**Ready**) | `1280 × 800 px` | 24-bit RGB PNG (no alpha) | **Already generated** in `docs/store-screenshots/`: (1) `01-record-flow-en-light.png` (EN Light, Shadow DOM & SPA steps + `flow-qa/suite-1` JSON), (2) `02-record-flow-ko-dark.png` (KO Dark), (3) `03-errors-inspector-en-light.png` (Errors tab + `browser-error-log/v1` export & Ref copy). |
| **Small Promo Tile** | Optional (required for featuring) | `440 × 280 px` | PNG or 24-bit JPEG (no alpha) | Clean HDS typography + `@ihyeon QA DevTools` badge, no text clipped near edges. |
| **Marquee Promo Tile** | Optional | `1400 × 560 px` | PNG or 24-bit JPEG (no alpha) | Only needed if nominating for Chrome Web Store featured placement. |

---

## 8. Firefox MV3 & Mozilla Add-ons (AMO) Notes

- **Build output:** `npm run build` automatically produces both `dist/extension/` (Chromium MV3 with `background.service_worker`) and `dist/firefox/` (Firefox MV3 with `background.scripts` + `browser_specific_settings.gecko`).
- **Gecko metadata:** `id: "qa-devtools@hyeonse.dev"`, `strict_min_version: "128.0"` (required for `scripting.executeScript({ world: "MAIN" })`).
- **Cross-browser WebExtension API:** All extension scripts resolve `globalThis.browser ?? globalThis.chrome` cleanly so DevTools panels, background messaging, and injected recorders work identically across Chromium and Firefox.
- **AMO package:** `npm run pack:zip` (or `npm run pack:firefox`) emits `qa-devtools-extension-firefox-v0.1.4.zip` with `manifest.json` and `icons/` at the archive root.
- **AMO review source code note:** All JavaScript is compiled via `tsc` without minification or bundling (`npm ci && npm run build` reproduces `dist/firefox/` deterministically from `src/` and `public/`).
- **Local Firefox smoke test:** Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `dist/firefox/manifest.json`.

---

## 9. Submission Checklist

1. **Automated quality gate**
   - [x] Run `npm run check` (TypeScript strict typecheck, core unit & ring-buffer tests, Chromium & Firefox MV3 manifest/icon checks, dual-browser Chromium + Firefox Shadow DOM/SPA/form Playwright E2E tests, and `axe-core` WCAG 2.0 A/AA 0 violations).
   - [x] Confirm `package.json`, `package-lock.json`, and `public/manifest.json` share the exact target version (`0.1.4`).
2. **Icons & store media**
   - [x] Bundled `16×16`, `48×48`, and `128×128` PNG icons in `public/icons/` and declared `icons` + `action.default_icon` in `public/manifest.json`.
   - [x] Capture 3 screenshots at exact `1280 × 800 px` 24-bit RGB PNG (no alpha channel) in `docs/store-screenshots/` (`01-record-flow-en-light.png`, `02-record-flow-ko-dark.png`, `03-errors-inspector-en-light.png`).
3. **Package & checksum**
   - [x] Run `npm run pack:zip` to produce `qa-devtools-extension-v0.1.4.zip` and `qa-devtools-extension-firefox-v0.1.4.zip`.
   - [x] Verify both archives contain `manifest.json` + `icons/` at the zip root and zero dev/test files.
   - [x] Record SHA-256 (`shasum -a 256 qa-devtools-extension-v0.1.4.zip qa-devtools-extension-firefox-v0.1.4.zip`).
4. **Manual unpacked browser smoke test**
   - [ ] Chromium: load `dist/extension/` via `chrome://extensions` → **Developer mode** → **Load unpacked**.
   - [ ] Firefox: load `dist/firefox/manifest.json` via `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…**.
   - [ ] Verify DevTools **`@ihyeon QA`** panel opens cleanly with zero console errors.
   - [ ] Test Shadow DOM click/input/`<select>`/`<textarea>`/checkbox/`Enter` recording, SPA route deduplication, assertion picker, password redaction (`***REDACTED***`), and Errors tab capture.
5. **Chrome Web Store & Firefox AMO Developer Dashboards**
   - [ ] Upload `qa-devtools-extension-v0.1.4.zip` in Chrome Web Store **Package** and `qa-devtools-extension-firefox-v0.1.4.zip` in Firefox AMO **Submit a New Add-on**.
   - [ ] Paste EN & KO titles, short descriptions, and detailed descriptions in **Store listing**, and upload store icon (`public/icons/icon-128.png`) + screenshots.
   - [ ] Paste Single-Purpose Statement, per-permission justifications (`activeTab`, `scripting`), and Zero-Telemetry declarations in **Privacy practices**.
   - [ ] Confirm **Visibility / Distribution** settings and click **Submit for review**.
