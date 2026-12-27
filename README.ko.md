# @ihyeon QA DevTools Extension (MV3)

`@ihyeon` QA 생태계에 **클릭으로 바로 쓰는 DevTools GUI 입구**를 제공하는 로컬 전용 Chrome / Arc / Edge / Firefox Manifest V3 확장 프로그램입니다.

> English documentation: [README.md](https://github.com/hyeonse-swing/qa-devtools-extension/blob/main/README.md)

![@ihyeon QA DevTools 한국어 다크 모드 플로우 녹화 패널 미리보기](https://raw.githubusercontent.com/hyeonse-swing/qa-devtools-extension/main/docs/store-screenshots/02-record-flow-ko-dark.png)

## 핵심 기능

- **플로우 녹화 탭:** 클릭·텍스트/`<textarea>` 입력·`<select>` 선택·체크박스/라디오 토글·`Enter` 제출·Open Shadow DOM(`event.composedPath()`) 상호작용·동적 SPA 라우트 이동(`pushState` / `replaceState` / `popstate` / `hashchange`)·요소 Assertion(`assertVisible` / `assertText`)을 실시간 녹화하고 `@ihyeon/flow-qa`에서 바로 검증·실행할 수 있는 `flow-qa/suite-1` JSON으로 내보냅니다. 연속 입력 자동 병합, 비밀번호/카드 입력 `***REDACTED***` 마스킹, 메모리 링 버퍼 상한(500 단계 / 200 오류)을 기본 지원합니다.
- **오류 인스펙터 탭:** `error`, `unhandledrejection`, `console.error`, `fetch` 4xx/5xx 실패를 수집해 `@ihyeon/error-to-test`에 바로 넣을 수 있는 `browser-error-log/v1` JSON과 `{ project, eventId }` 참조를 생성합니다(요청 본문·헤더·쿠키·쿼리스트링 자동 제외).
- **최소 권한 & 100% 로컬 처리:** `<all_urls>` 상시 주입 없이 `activeTab`, `scripting` 권한만 사용하며, 사용자가 녹화/감시를 켠 탭에만 주입됩니다. 한·영 UI, 다크/라이트 테마, Chromium·Firefox 양쪽에서 `axe-core` WCAG 2.0 A/AA 위반 0건을 검증했습니다.

## 검사할 탭에 임시 접근 허용

검사할 웹페이지에서 브라우저 도구 모음이나 확장 메뉴의 확장 아이콘을 누르세요. 팝업을 닫고 개발자 도구의 **@ihyeon QA** 패널에서 녹화나 오류 감시를 시작하세요. 개발자 도구를 여는 동작만으로는 권한이 부여되지 않습니다. 접근이 거부되면 일반 웹페이지에서 확장 아이콘을 다시 누르세요. 다른 사이트로 이동하면 이전 권한은 해제됩니다.

## 기록과 공유 범위

기본 설정은 주소의 쿼리·해시와 입력·선택값, 화면 텍스트, 오류 메시지·스택을 담지 않습니다. 스위트는 구조 기반 선택자와 주소 경로를 사용하고, 오류는 유형·사이트 origin·HTTP 상태를 남깁니다. 경로와 origin도 업무 정보를 포함할 수 있으므로 공유 전에 미리보기를 검토하세요. 마스킹한 입력값은 테스트용 값으로 바꾼 뒤 실행하세요.

원본 문구와 입력값이 필요한 합성 테스트에서는 녹화 전에 **상세 데이터 기록**을 직접 켜세요. 비밀번호와 인식한 민감 필드는 이 모드에서도 마스킹합니다. 상세 모드를 끄면 패널 기록을 지웁니다. 기록을 중지하거나 패널을 닫으면 리스너와 페이지 훅을 해제합니다.

오류 인스펙터에서는 `errors.json` 전체를 미리 볼 수 있고, 상세 모드로 수집한 스택도 함께 표시합니다. 상세 모드에서 복사하거나 다운로드하면 실제 내보낼 JSON이 검토 창에 고정됩니다. 검토하는 동안 새로 들어온 기록은 여기에 추가되지 않습니다. 내용을 확인한 뒤 내보내거나 취소 버튼 또는 Escape로 닫을 수 있습니다. 기본 모드에서는 한 번 눌러 복사하거나 다운로드합니다.

## 로컬 설치 (압축 해제된 확장 로드)

```bash
npm ci
npm run build
```

### Chrome / Arc / Edge (Chromium MV3)

1. `chrome://extensions`에서 **개발자 모드** 활성화
2. **압축해제된 확장 프로그램을 로드합니다** 클릭 → `dist/extension/` 선택
3. DevTools(`Cmd+Opt+I` / `F12`) → **`@ihyeon QA`** 탭 열기

### Firefox (`>= 128.0`, Firefox MV3)

1. `about:debugging#/runtime/this-firefox` 열기
2. **임시 부가 기능 로드…** 클릭 → `dist/firefox/manifest.json` 선택
3. DevTools(`Cmd+Opt+I` / `F12`) → **`@ihyeon QA`** 탭 열기

## 배포, Chrome Web Store & Firefox AMO 제출

- `main` 브랜치에 새 버전이 반영되면 GitHub Actions가 Chromium용 `qa-devtools-extension-v<version>.zip`, Firefox용 `qa-devtools-extension-firefox-v<version>.zip`, 그리고 `SHA256SUMS`를 GitHub Release로 자동 발행합니다.
- Chrome Web Store 및 Firefox AMO 제출용 영문/국문 설명, 단일 목적 선언, 권한별 사유, 개인정보/무텔레메트리 선언 및 체크리스트: [docs/chrome-web-store.md](docs/chrome-web-store.md).

## 라이선스

MIT © Hyeonse Im
