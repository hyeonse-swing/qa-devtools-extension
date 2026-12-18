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

function sanitizeUrl(raw: string | undefined): string {
  if (!raw) return 'http://127.0.0.1/';
  try {
    const u = new URL(raw);
    // Strip credentials and query parameters by default to avoid accidental token leakage
    return `${u.origin}${u.pathname}`;
  } catch {
    return raw.split('?')[0].slice(0, 240);
  }
}

export function normalizeCapturedError(
  raw: CapturedErrorInput,
  options: { project: string; environment?: string; release?: string; eventId?: string; viewId?: string },
): BrowserErrorEventV1 {
  captureSequence += 1;
  const eventId =
    options.eventId?.trim() ||
    `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const hasNetwork = Boolean(raw.requestUrl || raw.method || typeof raw.statusCode === 'number');
  const resolvedType: BrowserErrorType =
    raw.type === 'network' && typeof raw.statusCode === 'number' && raw.statusCode >= 400
      ? 'http'
      : raw.type;

  return {
    schemaVersion: 1,
    eventId,
    project: options.project.trim() || 'devtools-capture',
    environment: options.environment?.trim() || 'local',
    release: options.release?.trim() || '0.0.0-devtools',
    sdkVersion: '0.1.2-devtools',
    occurredAt: raw.occurredAt ?? new Date().toISOString(),
    viewId: options.viewId?.trim() || 'devtools-view-1',
    sequence: raw.sequence ?? captureSequence,
    elapsedMs: raw.elapsedMs ?? 0,
    type: resolvedType,
    message: raw.message.trim().slice(0, 1000) || 'Unknown browser error',
    page: sanitizeUrl(raw.pageUrl),
    runtime: 'browser',
    ...(raw.stack?.trim() ? { stack: raw.stack.trim().slice(0, 4000) } : {}),
    ...(hasNetwork
      ? {
          network: {
            method: (raw.method ?? 'GET').toUpperCase(),
            url: sanitizeUrl(raw.requestUrl ?? raw.pageUrl),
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
