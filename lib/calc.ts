// Calculator input for amount fields. An expression is what the number pad types,
// e.g. "120+45*2". The result is whole paise, so the money rules stay as they are.

export type PadKey =
  | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
  | '.' | '+' | '-' | '*' | '/' | 'back' | 'clear';

const NUMBER = /^\d{1,7}(\.\d{0,2})?$/;
const OPERATOR = /[+\-*/]$/;

export function hasOperator(expr: string): boolean {
  return /[+\-*/]/.test(expr);
}

/** What the expression is after one key press. Ignores presses that would make no sense. */
export function pressKey(expr: string, key: PadKey): string {
  if (key === 'clear') return '';
  if (key === 'back') return expr.slice(0, -1);

  const current = expr.split(/[+\-*/]/).pop() ?? '';

  if (key === '+' || key === '-' || key === '*' || key === '/') {
    if (!expr) return '';
    return expr.replace(/[+\-*/.]$/, '') + key;
  }
  if (key === '.') {
    if (current.includes('.')) return expr;
    return expr + (current ? '.' : '0.');
  }
  const [whole, fraction] = current.split('.');
  if (fraction !== undefined ? fraction.length >= 2 : whole.length >= 7) return expr;
  if (current === '0') return expr.slice(0, -1) + key;
  return expr + key;
}

/**
 * "120+45*2" -> 21000 paise. × and ÷ go before + and −. A trailing operator is
 * ignored. Returns null if there is no usable amount (empty, divide by zero,
 * below zero, or far too large).
 */
export function evaluateAmount(input: string): number | null {
  const expr = input.replace(/[₹,\s]/g, '').replace(OPERATOR, '');
  if (!expr) return null;
  const tokens = expr.split(/([+\-*/])/);

  let total = 0;
  let term = 0;
  let sign = 1;
  for (let i = 0; i < tokens.length; i += 2) {
    if (!NUMBER.test(tokens[i])) return null;
    const value = Number(tokens[i]);
    const op = i === 0 ? null : tokens[i - 1];
    if (op === '*') term *= value;
    else if (op === '/') term /= value;
    else {
      total += sign * term;
      sign = op === '-' ? -1 : 1;
      term = Math.round(value * 100);
    }
  }
  const paise = Math.round(total + sign * term);
  return Number.isFinite(paise) && paise >= 0 && paise <= 1e12 ? paise : null;
}

/** "1234567+5" -> "12,34,567 + 5", for showing what has been typed. */
export function formatExpression(expr: string): string {
  return expr
    .split(/([+\-*/])/)
    .map((token) => {
      if (token === '+') return ' + ';
      if (token === '-') return ' − ';
      if (token === '*') return ' × ';
      if (token === '/') return ' ÷ ';
      const dot = token.indexOf('.');
      const whole = dot === -1 ? token : token.slice(0, dot);
      const rest = dot === -1 ? '' : token.slice(dot);
      const last3 = whole.slice(-3);
      const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
      return (head ? `${head},${last3}` : last3) + rest;
    })
    .join('');
}
