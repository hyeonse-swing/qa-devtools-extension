export {
  inferLocator,
  isSensitiveInput,
  sameLocator,
  type ElementSnapshot,
  type FlowQaLocator,
} from './locator.js';
export {
  buildFlowQaSuite,
  hasExplicitAssertion,
  normalizeRecordedSteps,
  REDACTED_VALUE,
  type BuildSuiteOptions,
  type FlowQaStep,
  type FlowQaSuiteDocument,
  type RawRecordedEvent,
} from './recorder.js';
export {
  buildErrorLogExport,
  formatEventReference,
  normalizeCapturedError,
  type BrowserErrorEventV1,
  type BrowserErrorExportV1,
  type BrowserErrorType,
  type CapturedErrorInput,
  type ErrorReference,
} from './errors.js';
