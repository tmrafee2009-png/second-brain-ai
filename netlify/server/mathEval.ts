/**
 * Safe recursive-descent mathematical expression evaluator & numerical option verifier.
 * Used to programmatically verify numerical physics, chemistry, and mathematics questions
 * without relying on eval() or LLM arithmetic confidence.
 */

const BN_TO_EN_DIGITS: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁻": "-",
  "⁺": "+",
};

export function normalizeNumericText(input: string): string {
  let out = "";
  for (const ch of input) {
    if (BN_TO_EN_DIGITS[ch] !== undefined) out += BN_TO_EN_DIGITS[ch];
    else if (SUPERSCRIPT_DIGITS[ch] !== undefined) out += SUPERSCRIPT_DIGITS[ch];
    else out += ch;
  }
  return out
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/g, "pi");
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 20) {
    throw new Error(`Invalid factorial operand: ${n}`);
  }
  let res = 1;
  for (let i = 2; i <= n; i += 1) res *= i;
  return res;
}

type Token =
  | { type: "num"; value: number }
  | { type: "id"; value: string }
  | { type: "op"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comma" };

function tokenize(expr: string): Token[] {
  const s = normalizeNumericText(expr).trim();
  const tokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      while (i < s.length && /[0-9.]/.test(s[i])) {
        numStr += s[i];
        i += 1;
      }
      // Scientific notation e.g. 1.6e-19 or 3E8
      if (i < s.length && (s[i] === "e" || s[i] === "E")) {
        const next = s[i + 1];
        if (next && (/[0-9]/.test(next) || ((next === "+" || next === "-") && /[0-9]/.test(s[i + 2] ?? "")))) {
          numStr += s[i];
          i += 1;
          if (s[i] === "+" || s[i] === "-") {
            numStr += s[i];
            i += 1;
          }
          while (i < s.length && /[0-9]/.test(s[i])) {
            numStr += s[i];
            i += 1;
          }
        }
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) {
        throw new Error(`Invalid number literal: ${numStr}`);
      }
      tokens.push({ type: "num", value: val });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let id = "";
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i];
        i += 1;
      }
      tokens.push({ type: "id", value: id });
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i += 1;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i += 1;
      continue;
    }
    if (ch === "*" && s[i + 1] === "*") {
      tokens.push({ type: "op", value: "^" });
      i += 2;
      continue;
    }
    if ("+-*/^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Unsupported character in expression: "${ch}"`);
  }

  return tokens;
}

const MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => {
    if (x < 0) throw new Error("sqrt of negative number");
    return Math.sqrt(x);
  },
  abs: (x) => Math.abs(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  sind: (x) => Math.sin((x * Math.PI) / 180),
  cosd: (x) => Math.cos((x * Math.PI) / 180),
  tand: (x) => Math.tan((x * Math.PI) / 180),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  atan2: (y, x) => Math.atan2(y, x),
  asind: (x) => (Math.asin(x) * 180) / Math.PI,
  acosd: (x) => (Math.acos(x) * 180) / Math.PI,
  atand: (x) => (Math.atan(x) * 180) / Math.PI,
  ln: (x) => Math.log(x),
  log: (x) => Math.log(x),
  log10: (x) => Math.log10(x),
  exp: (x) => Math.exp(x),
  pow: (a, b) => Math.pow(a, b),
  min: (...args) => Math.min(...args),
  max: (...args) => Math.max(...args),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  fact: (x) => factorial(x),
};

export function evaluateMathExpression(
  expression: string,
  variables: Record<string, number> = {}
): number {
  const tokens = tokenize(expression);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value in { "+": 1, "-": 1 }) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (peek()?.type === "op" && (peek() as { type: "op"; value: string }).value in { "*": 1, "/": 1 }) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseUnary();
      if (op === "/") {
        if (right === 0) throw new Error("Division by zero");
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    const tok = peek();
    if (tok?.type === "op" && (tok.value === "+" || tok.value === "-")) {
      consume();
      const val = parseUnary();
      return tok.value === "-" ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    const tok = peek();
    if (tok?.type === "op" && tok.value === "^") {
      consume();
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error("Unexpected end of expression");

    if (tok.type === "num") {
      consume();
      return tok.value;
    }

    if (tok.type === "lparen") {
      consume();
      const val = parseExpression();
      if (peek()?.type !== "rparen") {
        throw new Error("Missing closing parenthesis");
      }
      consume();
      return val;
    }

    if (tok.type === "id") {
      consume();
      const name = tok.value;
      if (peek()?.type === "lparen") {
        consume();
        const args: number[] = [];
        if (peek()?.type !== "rparen") {
          args.push(parseExpression());
          while (peek()?.type === "comma") {
            consume();
            args.push(parseExpression());
          }
        }
        if (peek()?.type !== "rparen") {
          throw new Error(`Missing ')' after function ${name}`);
        }
        consume();
        const fn = MATH_FUNCS[name] ?? MATH_FUNCS[name.toLowerCase()];
        if (!fn) {
          throw new Error(`Unknown math function: ${name}`);
        }
        return fn(...args);
      }

      if (Object.prototype.hasOwnProperty.call(variables, name)) {
        return variables[name];
      }
      if (name === "pi" || name === "PI") return Math.PI;
      if (name === "e") return Math.E;
      throw new Error(`Undefined variable: ${name}`);
    }

    throw new Error(`Unexpected token in expression`);
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error("Unexpected trailing tokens in expression");
  }
  if (!Number.isFinite(result)) {
    throw new Error("Expression evaluated to non-finite result");
  }
  return result;
}

/**
 * Extracts a single clean numerical value from an MCQ option string, if possible.
 * Supports Bangla/English digits, scientific notation (e.g. 3.2 × 10⁻⁴), fractions (3/4), and roots (2√3).
 */
export function parseNumericFromOption(optionText: string): number | null {
  const norm = normalizeNumericText(optionText)
    .replace(/,/g, "")
    .trim();

  // Handle "a * 10^b" or "a * 10b" (from superscript e.g. 3.2 * 10-4)
  const sciMatch = norm.match(/([+-]?\d+(?:\.\d+)?)\s*\*\s*10\s*\^?\s*\(?([+-]?\d+)\)?/);
  if (sciMatch) {
    const mantissa = Number(sciMatch[1]);
    const exp = Number(sciMatch[2]);
    if (Number.isFinite(mantissa) && Number.isFinite(exp)) {
      return mantissa * Math.pow(10, exp);
    }
  }

  // Handle standalone "10^b"
  const pow10Match = norm.match(/(?:^|\s)10\s*\^?\s*\(?([+-]?\d+)\)?(?:\s|$|[a-zA-Z])/);
  if (pow10Match && !norm.includes("*")) {
    const exp = Number(pow10Match[1]);
    if (Number.isFinite(exp)) return Math.pow(10, exp);
  }

  // Handle "a√b" or "√b"
  const rootMatch = norm.match(/([+-]?\d+(?:\.\d+)?)?\s*√\s*\(?(\d+(?:\.\d+)?)\)?/);
  if (rootMatch) {
    const coeff = rootMatch[1] ? Number(rootMatch[1]) : 1;
    const rad = Number(rootMatch[2]);
    if (Number.isFinite(coeff) && Number.isFinite(rad) && rad >= 0) {
      return coeff * Math.sqrt(rad);
    }
  }

  // Handle fraction "a/b" (avoiding units like m/s by requiring digits on both sides with optional spaces)
  const fracMatch = norm.match(/^([+-]?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)(?:\s|$|[^0-9/])/);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return num / den;
    }
  }

  // Standard leading or first numeric token
  const numMatch = norm.match(/([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i);
  if (numMatch) {
    const val = Number(numMatch[1]);
    return Number.isFinite(val) ? val : null;
  }

  return null;
}

export function numbersNearlyEqual(a: number, b: number, relTol = 0.025, absTol = 1e-4): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const diff = Math.abs(a - b);
  if (diff <= absTol) return true;
  const scale = Math.max(Math.abs(a), Math.abs(b));
  return diff <= scale * relTol;
}

export interface NumericalVerificationInput {
  expression: string;
  variables?: Record<string, number>;
  expectedValue: number;
  unit?: string;
  tolerance?: number;
}

export function verifyNumericalMcq(params: {
  spec: NumericalVerificationInput;
  options: string[];
  correctOptionIndex: number;
}): {
  passed: boolean;
  computedValue?: number;
  reason?: string;
} {
  const { spec, options, correctOptionIndex } = params;
  let computed: number;
  try {
    computed = evaluateMathExpression(spec.expression, spec.variables ?? {});
  } catch (err) {
    return {
      passed: false,
      reason: `Programmatic math evaluation failed for "${spec.expression}": ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }

  const relTol = spec.tolerance && spec.tolerance > 0 ? spec.tolerance : 0.025;
  const absTol = Math.max(1e-4, Math.abs(computed) * 1e-6);

  if (!numbersNearlyEqual(computed, spec.expectedValue, relTol, absTol)) {
    return {
      passed: false,
      computedValue: computed,
      reason: `Calculated value (${computed}) disagrees with stated expectedValue (${spec.expectedValue})`,
    };
  }

  const correctOptionText = options[correctOptionIndex] ?? "";
  const parsedCorrect = parseNumericFromOption(correctOptionText);
  if (parsedCorrect !== null) {
    if (!numbersNearlyEqual(computed, parsedCorrect, Math.max(relTol, 0.03), absTol)) {
      return {
        passed: false,
        computedValue: computed,
        reason: `Calculated answer (${computed}) does not match selected option "${correctOptionText}" (${parsedCorrect})`,
      };
    }

    // Check if any distractor accidentally has the same numerical value and unit
    const correctUnitKey = correctOptionText
      .replace(/[0-9০-৯.,+\-×*÷^√/\s()]/g, "")
      .toLowerCase();
    for (let i = 0; i < options.length; i += 1) {
      if (i === correctOptionIndex) continue;
      const otherVal = parseNumericFromOption(options[i]);
      const otherUnitKey = options[i]
        .replace(/[0-9০-৯.,+\-×*÷^√/\s()]/g, "")
        .toLowerCase();
      if (
        otherVal !== null &&
        numbersNearlyEqual(computed, otherVal, 0.005, 1e-6) &&
        otherUnitKey === correctUnitKey
      ) {
        return {
          passed: false,
          computedValue: computed,
          reason: `Option ${i} ("${options[i]}") duplicates correct answer value (${otherVal})`,
        };
      }
    }
  }

  return { passed: true, computedValue: computed };
}
