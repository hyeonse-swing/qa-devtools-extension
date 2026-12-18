export {
  inferLocator,
  isSensitiveInput,
  sameLocator,
  type ElementSnapshot,
  type FlowQaLocator,
} from './locator.js';
export {
  appendRecordedStep,
  buildFlowQaSuite,
  hasExplicitAssertion,
  MAX_RECORDED_STEPS,
  normalizeRecordedSteps,
  REDACTED_VALUE,
  type BuildSuiteOptions,
  type FlowQaStep,
  type FlowQaSuiteDocument,
  type RawRecordedEvent,
} from './recorder.js';
export {
  appendCapturedError,
  buildErrorLogExport,
  formatEventReference,
  MAX_CAPTURED_ERRORS,
  normalizeCapturedError,
  type BrowserErrorEventV1,
  type BrowserErrorExportV1,
  type BrowserErrorType,
  type CapturedErrorInput,
  type ErrorReference,
} from './errors.js';
