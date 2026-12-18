import { inferLocator, isSensitiveInput, sameLocator, type ElementSnapshot, type FlowQaLocator } from './locator.js';

export type FlowQaStep =
  | { type: 'open'; path: string }
  | { type: 'click'; locator: FlowQaLocator }
  | { type: 'fill'; locator: FlowQaLocator; value: string }
  | { type: 'assertVisible'; locator: FlowQaLocator; visible: boolean }
  | { type: 'assertText'; locator: FlowQaLocator; expected: string; match: 'equals' | 'contains' }
  | { type: 'assertUrl'; path: string };

export type RawRecordedEvent =
  | { kind: 'navigate'; path: string; timestamp?: number }
  | { kind: 'click'; target: ElementSnapshot; timestamp?: number }
  | { kind: 'fill'; target: ElementSnapshot; value: string; timestamp?: number }
  | { kind: 'assertVisible'; target: ElementSnapshot; visible?: boolean; timestamp?: number }
  | { kind: 'assertText'; target: ElementSnapshot; expected: string; match?: 'equals' | 'contains'; timestamp?: number }
  | { kind: 'assertUrl'; path: string; timestamp?: number };

export interface FlowQaSuiteDocument {
  schemaVersion: 'flow-qa/suite-1';
  platform: 'web';
  id: string;
  title: string;
  requirements: Array<{ id: string; text: string }>;
  cases: Array<{
    id: string;
    title: string;
    requirementIds: string[];
    preconditions: string[];
    questions: string[];
    steps: FlowQaStep[];
  }>;
}

export const REDACTED_VALUE = '***REDACTED***';

function normalizePath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '/';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return `${parsed.pathname || '/'}${parsed.search}${parsed.hash}`;
    } catch {
      return '/';
    }
  }
  const safe = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return safe.startsWith('//') ? `/${safe.replace(/^\/+/, '')}` : safe;
}

export function normalizeRecordedSteps(events: readonly RawRecordedEvent[]): FlowQaStep[] {
  const steps: FlowQaStep[] = [];

  for (const ev of events) {
    if (ev.kind === 'navigate') {
      const p = normalizePath(ev.path);
      const prev = steps[steps.length - 1];
      if (prev && prev.type === 'open' && prev.path === p) continue;
      steps.push({ type: 'open', path: p });
      continue;
    }

    if (ev.kind === 'assertUrl') {
      steps.push({ type: 'assertUrl', path: normalizePath(ev.path) });
      continue;
    }

    const locator = inferLocator(ev.target);
    if (!locator) continue;

    if (ev.kind === 'click') {
      steps.push({ type: 'click', locator });
    } else if (ev.kind === 'fill') {
      const maskedValue = isSensitiveInput(ev.target) ? REDACTED_VALUE : ev.value;
      const prev = steps[steps.length - 1];
      // Merge consecutive typing/fill events targeting the same input locator
      if (prev && prev.type === 'fill' && sameLocator(prev.locator, locator)) {
        prev.value = maskedValue;
      } else {
        steps.push({ type: 'fill', locator, value: maskedValue });
      }
    } else if (ev.kind === 'assertVisible') {
      steps.push({ type: 'assertVisible', locator, visible: ev.visible ?? true });
    } else if (ev.kind === 'assertText') {
      const expected = ev.expected.trim();
      if (!expected) continue;
      steps.push({ type: 'assertText', locator, expected, match: ev.match ?? 'contains' });
    }
  }

  return steps;
}

export function hasExplicitAssertion(steps: readonly FlowQaStep[]): boolean {
  return steps.some(s => s.type === 'assertVisible' || s.type === 'assertText' || s.type === 'assertUrl');
}

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export interface BuildSuiteOptions {
  suiteId?: string;
  suiteTitle?: string;
  caseId?: string;
  caseTitle?: string;
  requirementText?: string;
  steps: readonly FlowQaStep[];
}

export function buildFlowQaSuite(options: BuildSuiteOptions): FlowQaSuiteDocument {
  const suiteId = sanitizeId(options.suiteId ?? 'recorded-flow', 'recorded-flow');
  const caseId = sanitizeId(options.caseId ?? 'TC-001', 'tc-001').toUpperCase();
  const steps = options.steps.slice();

  return {
    schemaVersion: 'flow-qa/suite-1',
    platform: 'web',
    id: suiteId,
    title: options.suiteTitle?.trim() || 'Recorded Web Flow',
    requirements: [
      {
        id: 'R1',
        text: options.requirementText?.trim() || 'Recorded user journey completes with expected UI state.',
      },
    ],
    cases: [
      {
        id: caseId,
        title: options.caseTitle?.trim() || 'Recorded scenario',
        requirementIds: ['R1'],
        preconditions: [],
        questions: [],
        steps,
      },
    ],
  };
}
