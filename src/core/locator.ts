export interface FlowQaLocator {
  by: 'testId' | 'role' | 'label' | 'text' | 'css';
  value: string;
  name?: string;
}

export interface ElementSnapshot {
  tagName: string;
  testId?: string | null;
  role?: string | null;
  ariaLabel?: string | null;
  labelText?: string | null;
  text?: string | null;
  placeholder?: string | null;
  inputType?: string | null;
  nameAttr?: string | null;
  autocomplete?: string | null;
  cssSelector?: string | null;
}

const SENSITIVE_LONG_RE = /(?:password|passwd|secret|token|credit)/i;
const SENSITIVE_TOKEN_RE =
  /(?:^|[^a-zA-Z])(?:(?:pwd|cvv|cvc|card|ssn|otp|pin|auth)|(?:PWD|CVV|CVC|CARD|SSN|OTP|PIN|AUTH)|(?:Pwd|Cvv|Cvc|Card|Ssn|Otp|Pin|Auth))(?:$|[^a-z])|(?:[a-z])(?:Pwd|Cvv|Cvc|Card|Ssn|Otp|Pin|Auth)(?:$|[^a-z])/;
const SENSITIVE_AUTOCOMPLETE_RE = /(?:current-password|new-password|one-time-code|cc-number|cc-csc|cc-exp)/i;

const IMPLICIT_ROLES: Record<string, string> = {
  button: 'button',
  a: 'link',
  input: 'textbox',
  textarea: 'textbox',
  select: 'combobox',
};

function clean(value: string | null | undefined, maxLen = 120): string {
  if (!value) return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function matchesSensitiveName(value: string): boolean {
  return SENSITIVE_LONG_RE.test(value) || SENSITIVE_TOKEN_RE.test(value);
}

export function isSensitiveInput(snapshot: ElementSnapshot): boolean {
  const inputType = clean(snapshot.inputType).toLowerCase();
  if (inputType === 'password') return true;
  const ac = clean(snapshot.autocomplete).toLowerCase();
  if (ac && SENSITIVE_AUTOCOMPLETE_RE.test(ac)) return true;
  const nameAttr = clean(snapshot.nameAttr);
  if (nameAttr && matchesSensitiveName(nameAttr)) return true;
  const label = clean(snapshot.labelText) || clean(snapshot.ariaLabel) || clean(snapshot.placeholder);
  if (label && matchesSensitiveName(label)) return true;
  return false;
}

export function inferLocator(snapshot: ElementSnapshot): FlowQaLocator | null {
  const testId = clean(snapshot.testId, 80);
  if (testId) {
    return { by: 'testId', value: testId };
  }

  const tag = clean(snapshot.tagName).toLowerCase();
  const explicitRole = clean(snapshot.role).toLowerCase();
  const inputType = clean(snapshot.inputType).toLowerCase();
  const derivedRole =
    explicitRole ||
    (tag === 'input' && inputType === 'checkbox'
      ? 'checkbox'
      : tag === 'input' && inputType === 'radio'
        ? 'radio'
        : tag === 'input' && (inputType === 'submit' || inputType === 'button')
          ? 'button'
          : IMPLICIT_ROLES[tag] ?? '');

  const accessibleName = clean(snapshot.ariaLabel) || clean(snapshot.labelText) || clean(snapshot.text);
  if (
    derivedRole &&
    accessibleName &&
    (derivedRole === 'button' ||
      derivedRole === 'link' ||
      derivedRole === 'checkbox' ||
      derivedRole === 'radio' ||
      derivedRole === 'tab' ||
      derivedRole === 'menuitem' ||
      derivedRole === 'switch' ||
      derivedRole === 'option')
  ) {
    return { by: 'role', value: derivedRole, name: accessibleName };
  }

  const label = clean(snapshot.labelText) || clean(snapshot.ariaLabel) || clean(snapshot.placeholder);
  if (label && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
    return { by: 'label', value: label };
  }

  const text = clean(snapshot.text);
  if (text) {
    return { by: 'text', value: text };
  }

  if (derivedRole && accessibleName) {
    return { by: 'role', value: derivedRole, name: accessibleName };
  }

  const cssSelector = clean(snapshot.cssSelector, 240);
  if (cssSelector) {
    return { by: 'css', value: cssSelector };
  }

  return null;
}

export function sameLocator(a: FlowQaLocator, b: FlowQaLocator): boolean {
  return a.by === b.by && a.value === b.value && (a.name ?? '') === (b.name ?? '');
}
