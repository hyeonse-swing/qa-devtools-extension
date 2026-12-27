export type BrowserErrorType = 'javascript' | 'promise' | 'console' | 'http' | 'network' | 'resource';

export interface CapturedErrorInput {
  type: BrowserErrorType;
  message: string;
  stack?: string;
  pageUrl?: string;
  statusCode?: number;
  method?: string;
  requestUrl?: string;
  occurredAt?: string;
  sequence?: number;
  elapsedMs?: number;
}

export interface BrowserErrorEventV1 {
  schemaVersion: 1;
  eventId: string;
  project: string;
  environment: string;
  release: string;
  sdkVersion: string;
  occurredAt: string;
  viewId: string;
  sequence: number;
  elapsedMs: number;
  type: BrowserErrorType;
  message: string;
  page: string;
  runtime: 'browser';
  stack?: string;
  network?: {
    method: string;
    url: string;
    status?: number;
    durationMs?: number;
  };
}

export interface BrowserErrorExportV1 {
  schemaVersion: 1;
  exportedAt: string;
  partial: boolean;
  events: BrowserErrorEventV1[];
}

export interface ErrorReference {
  project: string;
  eventId: string;
}

export const MAX_CAPTURED_ERRORS = 200;

let captureSequence = 0;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const ERROR_TYPES = new Set<BrowserErrorType>(['javascript', 'promise', 'console', 'http', 'network', 'resource']);

function sanitizeUrl(raw: string | undefined, includeDetails: boolean): string {
  try {
    const url = new URL(raw ?? '');
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return `${url.origin}${includeDetails ? url.pathname : '/'}`;
    }
  } catch {
    // Relative and malformed URL values do not enter the export.
  }
  return 'http://127.0.0.1/';
}

export function normalizeCapturedError(
  raw: CapturedErrorInput,
  options: { project: string; environment?: string; release?: string; eventId?: string; viewId?: string; includeDetails?: boolean },
): BrowserErrorEventV1 {
  captureSequence += 1;
  const eventId =
    options.eventId?.trim() ||
    `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const hasNetwork = Boolean(raw.requestUrl || raw.method || typeof raw.statusCode === 'number');
  const includeDetails = options.includeDetails === true;
  const type = ERROR_TYPES.has(raw.type) ? raw.type : 'javascript';
  const method = typeof raw.method === 'string' ? raw.method.toUpperCase() : 'GET';
  const resolvedType: BrowserErrorType =
    type === 'network' && typeof raw.statusCode === 'number' && raw.statusCode >= 400
      ? 'http'
      : type;

  return {
    schemaVersion: 1,
    eventId,
    project: options.project.trim() || 'devtools-capture',
    environment: options.environment?.trim() || 'local',
    release: options.release?.trim() || '0.0.0-devtools',
    sdkVersion: '0.1.4-devtools',
    occurredAt: new Date().toISOString(),
    viewId: options.viewId?.trim() || 'devtools-view-1',
    sequence: captureSequence,
    elapsedMs: 0,
    type: resolvedType,
    message: includeDetails && typeof raw.message === 'string' && raw.message.trim()
      ? raw.message.trim().slice(0, 1000)
      : `Browser error (${resolvedType})`,
    page: sanitizeUrl(raw.pageUrl, includeDetails),
    runtime: 'browser',
    ...(includeDetails && typeof raw.stack === 'string' && raw.stack.trim()
      ? { stack: raw.stack.trim().slice(0, 4000) } : {}),
    ...(hasNetwork
      ? {
          network: {
            method: SAFE_METHODS.has(method) ? method : 'GET',
            url: sanitizeUrl(raw.requestUrl ?? raw.pageUrl, includeDetails),
            ...(typeof raw.statusCode === 'number' && Number.isFinite(raw.statusCode)
              ? { status: raw.statusCode }
              : {}),
            durationMs: 0,
          },
        }
      : {}),
  };
}

export function appendCapturedError(
  existing: readonly BrowserErrorEventV1[],
  next: BrowserErrorEventV1,
  maxEvents = MAX_CAPTURED_ERRORS,
): BrowserErrorEventV1[] {
  const cap = Number.isFinite(maxEvents) && maxEvents > 0 ? Math.floor(maxEvents) : MAX_CAPTURED_ERRORS;
  const combined = [...existing, next];
  if (combined.length <= cap) return combined;
  return combined.slice(combined.length - cap);
}

export function buildErrorLogExport(
  events: readonly BrowserErrorEventV1[],
  maxEvents = MAX_CAPTURED_ERRORS,
): BrowserErrorExportV1 {
  const cap = Number.isFinite(maxEvents) && maxEvents > 0 ? Math.floor(maxEvents) : MAX_CAPTURED_ERRORS;
  const bounded = events.length > cap ? events.slice(events.length - cap) : events.slice();
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    partial: true,
    events: bounded,
  };
}

export function formatEventReference(event: Pick<BrowserErrorEventV1, 'project' | 'eventId'>): string {
  const ref: ErrorReference = {
    project: event.project,
    eventId: event.eventId,
  };
  return JSON.stringify(ref);
}
