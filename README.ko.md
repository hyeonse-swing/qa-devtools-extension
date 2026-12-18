# @ihyeon QA DevTools Extension (MV3)

`@ihyeon` QA 생태계에 **클릭으로 바로 쓰는 DevTools GUI 입구**를 제공하는 로컬 전용 Chrome / Arc / Edge Manifest V3 확장 프로그램입니다.

> English documentation: [README.md](https://github.com/hyeonse-swing/qa-devtools-extension/blob/main/README.md)

## 핵심 기능

- **플로우 녹화 탭:** 클릭·입력·Open Shadow DOM(`event.composedPath()`) 상호작용·동적 SPA 라우트 이동(`pushState` / `replaceState` / `popstate` / `hashchange`)·요소 Assertion(`assertVisible` / `assertText`)을 실시간 녹화하고 `@ihyeon/flow-qa`에서 바로 검증·실행할 수 있는 `flow-qa/suite-1` JSON으로 내보냅니다. 연속 입력 자동 병합과 비밀번호/카드 입력 `***REDACTED***` 마스킹을 기본 지원합니다.
- **오류 인스펙터 탭:** `error`, `unhandledrejection`, `console.error`, `fetch` 4xx/5xx 실패를 수집해 `@ihyeon/error-to-test`에 바로 넣을 수 있는 `browser-error-log/v1` JSON과 `{ project, eventId }` 참조를 생성합니다(요청 본문·헤더·쿠키·쿼리스트링 자동 제외).
- **최소 권한 & 100% 로컬 처리:** `<all_urls>` 상시 주입 없이 `activeTab`, `scripting`, `storage` 권한만 사용하며, 사용자가 녹화/감시를 켠 탭에만 주입됩니다. 한·영 UI, 다크/라이트 테마, `axe-core` WCAG 2.0 A/AA 위반 0건을 검증했습니다.

## 로컬 설치 (압축 해제된 확장 로드)

```bash
npm ci
npm run build
```

1. `chrome://extensions`에서 **개발자 모드** 활성화
2. **압축해제된 확장 프로그램을 로드합니다** 클릭 → `dist/extension/` 선택
3. DevTools(`Cmd+Opt+I` / `F12`) → **`@ihyeon QA`** 탭 열기

## 배포 & Chrome Web Store 제출

- `main` 브랜치에 새 버전이 반영되면 GitHub Actions가 `qa-devtools-extension-v<version>.zip`과 `SHA256SUMS`를 GitHub Release로 자동 발행합니다.
- Chrome Web Store 제출용 영문/국문 설명, 단일 목적 선언, 권한별 사유, 개인정보/무텔레메트리 선언 및 체크리스트: [docs/chrome-web-store.md](docs/chrome-web-store.md).

## 라이선스

MIT © Hyeonse Im
