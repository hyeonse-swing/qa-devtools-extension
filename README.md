# @ihyeon QA DevTools Extension (MV3)

Local-first Chrome / Arc / Edge / Firefox Manifest V3 DevTools extension providing a **click-and-export GUI entry point** for the `@ihyeon` QA ecosystem:

- **Record Flow tab:** Record clicks, text/`<textarea>` inputs, `<select>` changes, checkbox/radio toggles, `Enter` submissions, open Shadow DOM interactions (`event.composedPath()`), dynamic SPA route navigations (`pushState` / `replaceState` / `popstate` / `hashchange`), and explicit element assertions (`assertVisible` / `assertText`) and export schema-valid `flow-qa/suite-1` JSON directly for `@ihyeon/flow-qa`.
- **Errors tab:** Capture unhandled exceptions, promise rejections, `console.error`, and `fetch` 4xx/5xx failures on demand and export `browser-error-log/v1` JSON + `{ project, eventId }` references directly for `@ihyeon/error-to-test` and `qa.hyeonse.dev`.
- **100% local & minimal permissions:** Only `activeTab`, `scripting`, and `storage` — zero `<all_urls>` background injection, zero cloud upload, automatic redaction of password/card inputs, bounded memory buffers (500 steps / 200 errors), bilingual EN/KO UI, and dark/light HDS-tokenized styling (`axe-core` WCAG 2.0 A/AA 0 violations on Chromium & Firefox).

> 한국어 문서는 [README.ko.md](https://github.com/hyeonse-swing/qa-devtools-extension/blob/main/README.ko.md)를 참고하세요.

![@ihyeon QA DevTools Record Flow panel preview](https://raw.githubusercontent.com/hyeonse-swing/qa-devtools-extension/main/docs/store-screenshots/01-record-flow-en-light.png)

## Install Locally (Load Unpacked)

```bash
npm ci
npm run build
```

### Chrome / Arc / Edge (Chromium MV3)

1. Open `chrome://extensions` (or `arc://extensions` / `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `dist/extension/`.
4. Open DevTools (`F12` / `Cmd+Opt+I`) and switch to the **`@ihyeon QA`** panel.

### Firefox (`>= 128.0`, Firefox MV3)

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `dist/firefox/manifest.json`.
3. Open DevTools (`F12` / `Cmd+Opt+I`) and switch to the **`@ihyeon QA`** panel.

To build distributable `.zip` archives for both Chromium and Firefox:

```bash
npm run pack:zip       # emits Chromium + Firefox MV3 zips
npm run pack:firefox   # emits Firefox MV3 zip only
```

## Interoperability

- Exported `*.suite.json` → validate & run directly with `npx @ihyeon/flow-qa validate` / `run` (or `qa_run_flow` via `@ihyeon/qa-mcp`).
- Exported `errors.json` → analyze directly with `npx @ihyeon/error-to-test analyze --input errors.json` (or validate in `https://qa.hyeonse.dev/#validator`).

## Distribution, Chrome Web Store & Firefox AMO

- GitHub Releases automatically publish both `qa-devtools-extension-v<version>.zip` (Chromium MV3), `qa-devtools-extension-firefox-v<version>.zip` (Firefox MV3), and `SHA256SUMS` when a new version lands on `main`.
- Chrome Web Store & Firefox AMO submission copy, permission justifications, privacy declarations, and asset checklist: [docs/chrome-web-store.md](docs/chrome-web-store.md).

## License

MIT © Hyeonse Im
