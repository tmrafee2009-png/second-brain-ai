export type TextSegment =
  | { type: "text"; value: string }
  | { type: "math"; value: string; displayMode: boolean };

const BARE_LATEX_COMMANDS = new Set([
  "frac",
  "dfrac",
  "tfrac",
  "cfrac",
  "sqrt",
  "vec",
  "hat",
  "bar",
  "overline",
  "underline",
  "dot",
  "ddot",
  "mathbf",
  "mathrm",
  "mathit",
  "mathcal",
  "mathbb",
  "text",
  "textbf",
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "arcsin",
  "arccos",
  "arctan",
  "sinh",
  "cosh",
  "tanh",
  "log",
  "ln",
  "lg",
  "exp",
  "lim",
  "sum",
  "prod",
  "int",
  "iint",
  "iiint",
  "oint",
  "alpha",
  "beta",
  "gamma",
  "delta",
  "epsilon",
  "varepsilon",
  "zeta",
  "eta",
  "theta",
  "vartheta",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nu",
  "xi",
  "pi",
  "varpi",
  "rho",
  "varrho",
  "sigma",
  "varsigma",
  "tau",
  "upsilon",
  "phi",
  "varphi",
  "chi",
  "psi",
  "omega",
  "Gamma",
  "Delta",
  "Theta",
  "Lambda",
  "Xi",
  "Pi",
  "Sigma",
  "Upsilon",
  "Phi",
  "Psi",
  "Omega",
  "infty",
  "pm",
  "mp",
  "times",
  "div",
  "cdot",
  "ast",
  "star",
  "leq",
  "le",
  "geq",
  "ge",
  "neq",
  "ne",
  "approx",
  "simeq",
  "cong",
  "equiv",
  "propto",
  "sim",
  "rightarrow",
  "to",
  "leftarrow",
  "leftrightarrow",
  "Rightarrow",
  "Leftarrow",
  "Leftrightarrow",
  "implies",
  "iff",
  "partial",
  "nabla",
  "forall",
  "exists",
  "in",
  "notin",
  "subset",
  "subseteq",
  "supset",
  "supseteq",
  "cup",
  "cap",
  "emptyset",
  "angle",
  "measuredangle",
  "triangle",
  "perp",
  "parallel",
  "degree",
  "circ",
  "binom",
  "choose",
  "left",
  "right",
  "matrix",
  "pmatrix",
  "bmatrix",
  "vmatrix",
  "cases",
]);

/**
 * Normalizes double-escaped LaTeX delimiters and commands (e.g. \\frac -> \frac, \\( -> \()
 * while preserving LaTeX matrix/align row breaks (e.g. `1 & 2 \\ 3 & 4`).
 */
export function normalizeEscapedLatex(input: string): string {
  return input
    .replace(/(^|[^\\])\\\\([()[\]])/g, "$1\\$2")
    .replace(/(^|[^\\])\\\\([a-zA-Z]{2,})/g, "$1\\$2");
}

function readBalancedGroup(
  s: string,
  start: number,
  openCh: string,
  closeCh: string
): number | null {
  if (s[start] !== openCh) return null;
  let depth = 0;
  for (let i = start; i < s.length; i += 1) {
    if (s[i] === "\\" && i + 1 < s.length) {
      i += 1;
      continue;
    }
    if (s[i] === openCh) depth += 1;
    else if (s[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return null;
}

function consumeBareLatexFrom(s: string, start: number): number | null {
  if (s[start] !== "\\") return null;

  // \begin{env}...\end{env}
  const beginMatch = s.slice(start).match(/^\\begin\{([a-zA-Z*]+)\}/);
  if (beginMatch) {
    const envName = beginMatch[1];
    const endToken = `\\end{${envName}}`;
    const endIdx = s.indexOf(endToken, start + beginMatch[0].length);
    if (endIdx !== -1) {
      return endIdx + endToken.length;
    }
  }

  const cmdMatch = s.slice(start).match(/^\\([a-zA-Z]+)/);
  if (!cmdMatch) return null;
  const cmd = cmdMatch[1];
  if (!BARE_LATEX_COMMANDS.has(cmd)) return null;

  let pos = start + cmdMatch[0].length;
  let braceArgCount = 0;

  // Consume optional [...] and mandatory {...} args, plus chained ^... / _...
  while (pos < s.length) {
    // Skip spaces only if immediately followed by { or [
    let look = pos;
    while (look < s.length && s[look] === " ") look += 1;

    if (s[look] === "{") {
      const end = readBalancedGroup(s, look, "{", "}");
      if (end !== null) {
        pos = end;
        braceArgCount += 1;
        continue;
      }
      // Unclosed brace after a command requiring braces -> treat as malformed plain text
      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac" || cmd === "sqrt") {
        return null;
      }
    }
    if (s[look] === "[" && (cmd === "sqrt" || cmd === "frac" || cmd === "left")) {
      const end = readBalancedGroup(s, look, "[", "]");
      if (end !== null) {
        pos = end;
        continue;
      }
    }
    if (s[pos] === "^" || s[pos] === "_") {
      if (s[pos + 1] === "{") {
        const end = readBalancedGroup(s, pos + 1, "{", "}");
        if (end !== null) {
          pos = end;
          continue;
        }
      } else if (pos + 1 < s.length && /[a-zA-Z0-9+\-]/.test(s[pos + 1])) {
        pos += 2;
        continue;
      }
    }
    // Tightly chained LaTeX command (e.g. \frac{1}{2}\sqrt{3} or \sin\theta)
    if (s[pos] === "\\") {
      const nextEnd = consumeBareLatexFrom(s, pos);
      if (nextEnd !== null && nextEnd > pos) {
        pos = nextEnd;
        continue;
      }
    }
    break;
  }

  if ((cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") && braceArgCount < 2) {
    return null;
  }
  if (cmd === "sqrt" && braceArgCount < 1) {
    return null;
  }

  return pos;
}

function findUnescaped(s: string, needle: string, from: number): number {
  for (let i = from; i < s.length; i += 1) {
    if (s[i] === "\\" && i + 1 < s.length) {
      i += 1;
      continue;
    }
    if (s.startsWith(needle, i)) return i;
  }
  return -1;
}

function looksLikeCurrencyPair(inner: string): boolean {
  if (!inner) return true;
  // e.g. "$5 and ..." or "$10 কিন্তু ..." -> number followed by space and a prose word
  if (/^\d+(?:[.,]\d+)?\s+[a-zA-Z\u0980-\u09FF]/.test(inner)) {
    return true;
  }
  const hasMathCue = /[\\^_=+*/<>|{}()]/.test(inner);
  if (!hasMathCue && /^\d+(?:[.,]\d+)?\s/.test(inner)) {
    return true;
  }
  return false;
}

/**
 * Single-pass tokenizer splitting mixed Bengali/English text and LaTeX formulas.
 * Supports $$...$$, \[...\], \(...\), $...$, bare LaTeX (\frac, \sqrt, matrices, Greek),
 * and braced super/subscripts like x^{2} or v_{0}.
 */
export function tokenizeMathAndText(rawInput: string): TextSegment[] {
  const s = normalizeEscapedLatex(rawInput);
  const segments: TextSegment[] = [];
  let textBuf = "";
  let i = 0;

  const flushText = () => {
    if (textBuf) {
      segments.push({ type: "text", value: textBuf });
      textBuf = "";
    }
  };

  while (i < s.length) {
    // Preserve escaped dollar sign \$ as literal $
    if (s[i] === "\\" && s[i + 1] === "$") {
      textBuf += "$";
      i += 2;
      continue;
    }

    // 1. Block math: $$...$$
    if (s.startsWith("$$", i)) {
      const close = findUnescaped(s, "$$", i + 2);
      if (close !== -1) {
        const inner = s.slice(i + 2, close).trim();
        if (inner) {
          flushText();
          segments.push({ type: "math", value: inner, displayMode: true });
          i = close + 2;
          continue;
        }
      }
    }

    // 2. Block math: \[...\]
    if (s.startsWith("\\[", i)) {
      const close = s.indexOf("\\]", i + 2);
      if (close !== -1) {
        const inner = s.slice(i + 2, close).trim();
        if (inner) {
          flushText();
          segments.push({ type: "math", value: inner, displayMode: true });
          i = close + 2;
          continue;
        }
      }
    }

    // 3. Inline math: \(...\)
    if (s.startsWith("\\(", i)) {
      const close = s.indexOf("\\)", i + 2);
      if (close !== -1) {
        const inner = s.slice(i + 2, close).trim();
        if (inner) {
          flushText();
          segments.push({ type: "math", value: inner, displayMode: false });
          i = close + 2;
          continue;
        }
      }
    }

    // 4. Inline math: $...$
    if (s[i] === "$" && !s.startsWith("$$", i)) {
      const nextLine = s.indexOf("\n\n", i + 1);
      const searchLimit = nextLine === -1 ? s.length : nextLine;
      const slice = s.slice(0, searchLimit);
      const close = findUnescaped(slice, "$", i + 1);
      if (close !== -1 && !slice.startsWith("$$", close)) {
        const inner = slice.slice(i + 1, close);
        if (inner.trim() && !looksLikeCurrencyPair(inner)) {
          flushText();
          segments.push({ type: "math", value: inner.trim(), displayMode: false });
          i = close + 1;
          continue;
        }
      }
    }

    // 5. Bare / undelimited LaTeX expression (e.g. \sqrt{\frac{5}{2}}, \frac{5}{3}, \begin{pmatrix}...)
    if (s[i] === "\\") {
      const end = consumeBareLatexFrom(s, i);
      if (end !== null && end > i) {
        const expr = s.slice(i, end).trim();
        const isBlockMatrix = /^\\begin\{(pmatrix|bmatrix|vmatrix|matrix|aligned|cases)/.test(
          expr
        );
        flushText();
        segments.push({
          type: "math",
          value: expr,
          displayMode: isBlockMatrix && s.trim() === expr,
        });
        i = end;
        continue;
      }
    }

    // 6. Simple braced exponent/subscript outside delimiters, e.g. x^{2}, 10^{-4}, v_{max}
    if (
      /[a-zA-Z0-9)]/.test(s[i]) &&
      (s[i + 1] === "^" || s[i + 1] === "_") &&
      s[i + 2] === "{"
    ) {
      const prevCh = i > 0 ? s[i - 1] : "";
      if (!/[a-zA-Z0-9_]/.test(prevCh) || /\d/.test(s[i])) {
        const end = readBalancedGroup(s, i + 2, "{", "}");
        if (end !== null) {
          let finalEnd = end;
          if (
            (s[finalEnd] === "^" || s[finalEnd] === "_") &&
            s[finalEnd + 1] === "{"
          ) {
            const end2 = readBalancedGroup(s, finalEnd + 1, "{", "}");
            if (end2 !== null) finalEnd = end2;
          }
          flushText();
          segments.push({
            type: "math",
            value: s.slice(i, finalEnd),
            displayMode: false,
          });
          i = finalEnd;
          continue;
        }
      }
    }

    textBuf += s[i];
    i += 1;
  }

  flushText();
  return segments;
}
