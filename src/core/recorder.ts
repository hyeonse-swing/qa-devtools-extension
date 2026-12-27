import { inferLocator, isSensitiveInput, sameLocator, type ElementSnapshot, type FlowQaLocator } from './locator.js';

export type FlowQaStep =
  | { type: 'open'; path: string }
  | { type: 'act'; instruction: string }
  | { type: 'click'; locator: FlowQaLocator }
  | { type: 'fill'; locator: FlowQaLocator; value: string }
  | { type: 'assertVisible'; locator: FlowQaLocator; visible: boolean }
  | { type: 'assertText'; locator: FlowQaLocator; expected: string; match: 'equals' | 'contains' }
  | { type: 'assertUrl'; expected: string };

export type RawRecordedEvent =
  | { kind: 'navigate'; path: string; timestamp?: number }
  | { kind: 'click'; target: ElementSnapshot; timestamp?: number }
  | { kind: 'fill'; target: ElementSnapshot; value: string; timestamp?: number }
  | { kind: 'select'; target: ElementSnapshot; value: string; timestamp?: number }
  | { kind: 'press'; target: ElementSnapshot; key: string; timestamp?: number }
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
export const MAX_RECORDED_STEPS = 500;

function normalizePath(raw: string, includeDetails: boolean): string {
  const trimmed = (includeDetails ? raw : raw.split(/[?#]/, 1)[0]).trim();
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

function describeLocatorForInstruction(locator: FlowQaLocator): string {
  if (locator.by === 'label' || locator.by === 'text') {
    return `"${locator.value}"`;
  }
  if (locator.by === 'role') {
    return locator.name ? `${locator.value} "${locator.name}"` : locator.value;
  }
  if (locator.by === 'testId') {
    return `[data-testid="${locator.value}"]`;
  }
  return locator.value;
}

function clampBuffer<T>(items: T[], maxItems: number): T[] {
  const cap = Number.isFinite(maxItems) && maxItems > 0 ? Math.floor(maxItems) : MAX_RECORDED_STEPS;
  if (items.length <= cap) return items;
  return items.slice(items.length - cap);
}

function structuralLocator(target: ElementSnapshot): FlowQaLocator | null {
  const value = target.structuralSelector ?? target.tagName;
  if (!value || value.length > 1000 ||
      !/^[a-z][a-z0-9-]*(?::nth-of-type\([1-9]\d*\))?(?: [a-z][a-z0-9-]*(?::nth-of-type\([1-9]\d*\))?)*$/i.test(value)) {
    return null;
  }
  return { by: 'css', value };
}

function appendNormalizedEvent(steps: FlowQaStep[], ev: RawRecordedEvent, includeDetails: boolean): void {
  if (ev.kind === 'navigate') {
    const p = normalizePath(ev.path, includeDetails);
    const prev = steps[steps.length - 1];
    if (prev && prev.type === 'open' && prev.path === p) return;
    steps.push({ type: 'open', path: p });
    return;
  }

  if (ev.kind === 'assertUrl') {
    steps.push({ type: 'assertUrl', expected: normalizePath(ev.path, includeDetails) });
    return;
  }

  const locator = includeDetails ? inferLocator(ev.target) : structuralLocator(ev.target);
  if (!locator) return;

  if (ev.kind === 'click') {
    steps.push({ type: 'click', locator });
  } else if (ev.kind === 'fill' || ev.kind === 'select') {
    const maskedValue = !includeDetails || isSensitiveInput(ev.target) ? REDACTED_VALUE : ev.value;
    const prev = steps[steps.length - 1];
    // Merge consecutive typing/fill/select events targeting the same input locator
    if (prev && prev.type === 'fill' && sameLocator(prev.locator, locator)) {
      prev.value = maskedValue;
    } else {
      steps.push({ type: 'fill', locator, value: maskedValue });
    }
  } else if (ev.kind === 'press') {
    const key = ev.key.trim().slice(0, 40);
    if (!key) return;
    steps.push({
      type: 'act',
      instruction: `Press ${key} in ${describeLocatorForInstruction(locator)}`,
    });
  } else if (ev.kind === 'assertVisible') {
    steps.push({ type: 'assertVisible', locator, visible: ev.visible ?? true });
  } else if (ev.kind === 'assertText') {
    if (!includeDetails) {
      steps.push({ type: 'assertVisible', locator, visible: true });
      return;
    }
    const expected = ev.expected.trim();
    if (!expected) return;
    steps.push({ type: 'assertText', locator, expected, match: ev.match ?? 'contains' });
  }
}

export function normalizeRecordedSteps(
  events: readonly RawRecordedEvent[],
  maxSteps = MAX_RECORDED_STEPS,
  includeDetails = false,
): FlowQaStep[] {
  const steps: FlowQaStep[] = [];
  for (const ev of events) {
    appendNormalizedEvent(steps, ev, includeDetails);
  }
  return clampBuffer(steps, maxSteps);
}

export function appendRecordedStep(
  existing: readonly FlowQaStep[],
  event: RawRecordedEvent,
  maxSteps = MAX_RECORDED_STEPS,
  includeDetails = false,
): FlowQaStep[] {
  const next = existing.map(step => (step.type === 'fill' ? { ...step } : step));
  appendNormalizedEvent(next, event, includeDetails);
  return clampBuffer(next, maxSteps);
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
  const steps = clampBuffer(options.steps.slice(), MAX_RECORDED_STEPS);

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
