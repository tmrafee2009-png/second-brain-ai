import type { GoogleGenAI } from "@google/genai";
import type {
  CqPart,
  ExplanationDetails,
  PresentationFormat,
  PresentationMode,
  VerificationMeta,
  VisualSpec,
  VisualTone,
} from "../../db/schema.js";
import {
  verifyNumericalMcq,
  type NumericalVerificationInput,
} from "./mathEval.js";

export interface CandidateQuestion {
  questionType: "mcq" | "cq";
  prompt: string;
  options?: string[];
  correctOptionIndex?: number;
  cqParts?: CqPart[];
  explanation: string;
  explanationDetails?: ExplanationDetails | null;
  presentationFormat?: PresentationFormat;
  visualSpec?: VisualSpec | null;
  verificationSpec?: NumericalVerificationInput | null;
  topic: string;
  marks: number;
}

export interface ValidatedQuestion extends CandidateQuestion {
  presentationFormat: PresentationFormat;
  visualSpec: VisualSpec | null;
  explanationDetails: ExplanationDetails | null;
  verificationStatus: "verified" | "unverified";
  verificationMeta: VerificationMeta;
}

const ALLOWED_TONES = new Set<VisualTone>([
  "emerald",
  "vermilion",
  "navy",
  "ochre",
  "neutral",
]);

function normalizeTone(t: unknown): VisualTone {
  return typeof t === "string" && ALLOWED_TONES.has(t as VisualTone)
    ? (t as VisualTone)
    : "emerald";
}

export function sanitizeSvgContent(raw: string): {
  valid: boolean;
  svgContent: string;
  viewBox?: string;
} {
  let cleaned = String(raw ?? "").trim();
  if (!cleaned) return { valid: false, svgContent: "" };

  // Remove dangerous tags and event handlers
  cleaned = cleaned
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[\s\S]*?>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/data\s*:\s*text\/html/gi, "");

  // Extract viewBox if wrapped in <svg ...>...</svg>
  let viewBox: string | undefined;
  const svgOpenMatch = cleaned.match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i);
  if (svgOpenMatch) {
    const attrs = svgOpenMatch[1];
    const vbMatch = attrs.match(/viewBox\s*=\s*["']([^"']+)["']/i);
    if (vbMatch) {
      viewBox = vbMatch[1].trim();
    }
    cleaned = svgOpenMatch[2].trim();
  }

  // Must contain at least one valid SVG drawing primitive
  const hasPrimitive =
    /<(path|rect|circle|ellipse|line|polyline|polygon|text|g|defs|marker|use)\b/i.test(
      cleaned
    );
  if (!hasPrimitive || cleaned.length < 15) {
    return { valid: false, svgContent: "" };
  }

  return { valid: true, svgContent: cleaned, viewBox };
}

export function validateVisualSpec(raw: unknown): {
  valid: boolean;
  sanitized: VisualSpec | null;
  reason?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { valid: false, sanitized: null, reason: "Missing visualSpec object" };
  }
  const spec = raw as Record<string, unknown>;
  const kind = spec.kind;
  const title = typeof spec.title === "string" ? spec.title.trim() : undefined;
  const caption =
    typeof spec.caption === "string" ? spec.caption.trim() : undefined;

  if (kind === "graph") {
    const xDomain = Array.isArray(spec.xDomain) ? spec.xDomain.map(Number) : [];
    const yDomain = Array.isArray(spec.yDomain) ? spec.yDomain.map(Number) : [];
    if (
      xDomain.length !== 2 ||
      yDomain.length !== 2 ||
      !Number.isFinite(xDomain[0]) ||
      !Number.isFinite(xDomain[1]) ||
      !Number.isFinite(yDomain[0]) ||
      !Number.isFinite(yDomain[1]) ||
      xDomain[0] >= xDomain[1] ||
      yDomain[0] >= yDomain[1]
    ) {
      return { valid: false, sanitized: null, reason: "Invalid graph domains" };
    }
    const rawSeries = Array.isArray(spec.series) ? spec.series : [];
    const series = rawSeries
      .map((s) => {
        if (!s || typeof s !== "object") return null;
        const sr = s as Record<string, unknown>;
        const pts = Array.isArray(sr.points)
          ? sr.points
              .filter(
                (p): p is [number, number] =>
                  Array.isArray(p) &&
                  p.length >= 2 &&
                  Number.isFinite(Number(p[0])) &&
                  Number.isFinite(Number(p[1]))
              )
              .map((p) => [Number(p[0]), Number(p[1])] as [number, number])
          : [];
        if (pts.length < 2) return null;
        return {
          label: typeof sr.label === "string" ? sr.label.trim() : undefined,
          color: normalizeTone(sr.color),
          style: sr.style === "dashed" ? ("dashed" as const) : ("solid" as const),
          points: pts,
          showDots: Boolean(sr.showDots),
        };
      })
      .filter((s): s is NonNullable<typeof s> => s !== null);

    if (series.length === 0) {
      return { valid: false, sanitized: null, reason: "Graph has no valid series" };
    }

    const markers = Array.isArray(spec.markers)
      ? spec.markers
          .filter(
            (m): m is Record<string, unknown> =>
              Boolean(
                m &&
                  typeof m === "object" &&
                  Number.isFinite(Number((m as Record<string, unknown>).x)) &&
                  Number.isFinite(Number((m as Record<string, unknown>).y))
              )
          )
          .map((m) => ({
            x: Number(m.x),
            y: Number(m.y),
            label: String(m.label ?? "").trim(),
            color: normalizeTone(m.color),
          }))
      : undefined;

    return {
      valid: true,
      sanitized: {
        kind: "graph",
        title,
        caption,
        xLabel: String(spec.xLabel ?? "x").trim() || "x",
        yLabel: String(spec.yLabel ?? "y").trim() || "y",
        xDomain: [xDomain[0], xDomain[1]],
        yDomain: [yDomain[0], yDomain[1]],
        grid: spec.grid !== false,
        series,
        markers,
      },
    };
  }

  if (kind === "geometry") {
    const b = spec.bounds as Record<string, unknown> | undefined;
    const minX = Number(b?.minX);
    const maxX = Number(b?.maxX);
    const minY = Number(b?.minY);
    const maxY = Number(b?.maxY);
    if (
      !Number.isFinite(minX) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxY) ||
      minX >= maxX ||
      minY >= maxY
    ) {
      return { valid: false, sanitized: null, reason: "Invalid geometry bounds" };
    }
    const rawElements = Array.isArray(spec.elements) ? spec.elements : [];
    if (rawElements.length === 0) {
      return { valid: false, sanitized: null, reason: "Geometry has no elements" };
    }
    return {
      valid: true,
      sanitized: {
        kind: "geometry",
        title,
        caption,
        bounds: { minX, maxX, minY, maxY },
        showAxes: Boolean(spec.showAxes),
        elements: rawElements as Extract<VisualSpec, { kind: "geometry" }>["elements"],
      },
    };
  }

  if (kind === "flowchart") {
    const rawNodes = Array.isArray(spec.nodes) ? spec.nodes : [];
    const nodes = rawNodes
      .filter(
        (n): n is Record<string, unknown> =>
          Boolean(n && typeof n === "object" && String((n as Record<string, unknown>).label ?? "").trim())
      )
      .map((n, idx) => ({
        id: String(n.id ?? `n${idx + 1}`).trim(),
        label: String(n.label).trim(),
        sublabel: typeof n.sublabel === "string" ? n.sublabel.trim() : undefined,
        tone: normalizeTone(n.tone),
      }));

    if (nodes.length < 2) {
      return { valid: false, sanitized: null, reason: "Flowchart needs at least 2 nodes" };
    }
    const nodeIds = new Set(nodes.map((n) => n.id));
    const rawEdges = Array.isArray(spec.edges) ? spec.edges : [];
    const edges = rawEdges
      .filter(
        (e): e is Record<string, unknown> =>
          Boolean(
            e &&
              typeof e === "object" &&
              nodeIds.has(String((e as Record<string, unknown>).from ?? "").trim()) &&
              nodeIds.has(String((e as Record<string, unknown>).to ?? "").trim())
          )
      )
      .map((e) => ({
        from: String(e.from).trim(),
        to: String(e.to).trim(),
        label: typeof e.label === "string" ? e.label.trim() : undefined,
      }));

    return {
      valid: true,
      sanitized: {
        kind: "flowchart",
        title,
        caption,
        direction: spec.direction === "vertical" ? "vertical" : "horizontal",
        nodes,
        edges,
      },
    };
  }

  if (kind === "table") {
    const headers = Array.isArray(spec.headers)
      ? spec.headers.map((h) => String(h ?? "").trim()).filter(Boolean)
      : [];
    const rows = Array.isArray(spec.rows)
      ? spec.rows
          .filter((r): r is unknown[] => Array.isArray(r))
          .map((r) => r.map((cell) => String(cell ?? "").trim()))
      : [];
    if (headers.length === 0 || rows.length === 0) {
      return { valid: false, sanitized: null, reason: "Table requires headers and rows" };
    }
    return {
      valid: true,
      sanitized: {
        kind: "table",
        title,
        caption,
        headers,
        rows,
      },
    };
  }

  if (kind === "svg") {
    const res = sanitizeSvgContent(String(spec.svgContent ?? ""));
    if (!res.valid) {
      return { valid: false, sanitized: null, reason: "SVG failed safety/structure check" };
    }
    const viewBox =
      typeof spec.viewBox === "string" && /^\s*-?\d+(\.\d+)?\s+-?\d+(\.\d+)?\s+\d+(\.\d+)?\s+\d+(\.\d+)?\s*$/.test(spec.viewBox)
        ? spec.viewBox.trim()
        : res.viewBox ?? "0 0 480 280";
    return {
      valid: true,
      sanitized: {
        kind: "svg",
        title,
        caption,
        viewBox,
        svgContent: res.svgContent,
      },
    };
  }

  return { valid: false, sanitized: null, reason: `Unsupported visual kind: ${String(kind)}` };
}

function normalizeOptionText(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function validateQuestionDeterministically(
  q: CandidateQuestion,
  presentationMode: PresentationMode
): {
  valid: boolean;
  issues: string[];
  sanitizedVisual: VisualSpec | null;
  effectiveFormat: PresentationFormat;
  programmaticCheck?: VerificationMeta["programmaticCheck"];
} {
  const issues: string[] = [];
  const prompt = String(q.prompt ?? "").trim();

  if (prompt.length < 15) {
    issues.push("Question prompt is too short or missing a meaningful question.");
  }

  if (q.questionType === "mcq") {
    const opts = Array.isArray(q.options) ? q.options.map((o) => String(o ?? "").trim()) : [];
    if (opts.length !== 4) {
      issues.push(`MCQ must have exactly 4 options (got ${opts.length}).`);
    }
    if (opts.some((o) => !o || o === "—")) {
      issues.push("MCQ contains an empty or placeholder option.");
    }
    const uniqueOpts = new Set(opts.map(normalizeOptionText));
    if (uniqueOpts.size < opts.length) {
      issues.push("MCQ contains duplicate options.");
    }
    if (
      typeof q.correctOptionIndex !== "number" ||
      !Number.isInteger(q.correctOptionIndex) ||
      q.correctOptionIndex < 0 ||
      q.correctOptionIndex > 3
    ) {
      issues.push("MCQ correctOptionIndex must be an integer 0..3.");
    }
  } else {
    const parts = Array.isArray(q.cqParts) ? q.cqParts : [];
    if (parts.length !== 4) {
      issues.push(`CQ must have 4 parts ক..ঘ (got ${parts.length}).`);
    }
    for (const p of parts) {
      if (!String(p.question ?? "").trim() || !String(p.modelAnswer ?? "").trim()) {
        issues.push(`CQ part ${p.label} is missing question or modelAnswer.`);
      }
    }
  }

  // Presentation format & visual validation
  let effectiveFormat: PresentationFormat =
    q.presentationFormat === "diagram" ||
    q.presentationFormat === "graph" ||
    q.presentationFormat === "equation" ||
    q.presentationFormat === "mixed"
      ? q.presentationFormat
      : "text";

  let sanitizedVisual: VisualSpec | null = null;
  if (presentationMode === "text_only") {
    effectiveFormat = effectiveFormat === "equation" ? "equation" : "text";
    sanitizedVisual = null;
  } else if (q.visualSpec) {
    const vRes = validateVisualSpec(q.visualSpec);
    if (vRes.valid && vRes.sanitized) {
      sanitizedVisual = vRes.sanitized;
      if (effectiveFormat === "text" || effectiveFormat === "equation") {
        effectiveFormat = sanitizedVisual.kind === "graph" ? "graph" : "mixed";
      }
    } else {
      if (effectiveFormat === "diagram" || effectiveFormat === "graph") {
        issues.push(`Visual element invalid: ${vRes.reason ?? "unknown error"}`);
      }
      sanitizedVisual = null;
      effectiveFormat = "text";
    }
  } else if (effectiveFormat === "diagram" || effectiveFormat === "graph") {
    issues.push(`Question declares format "${effectiveFormat}" but provides no visualSpec.`);
  }

  // Programmatic numerical calculation verification
  let programmaticCheck: VerificationMeta["programmaticCheck"] | undefined;
  if (
    q.questionType === "mcq" &&
    q.verificationSpec &&
    typeof q.verificationSpec.expression === "string" &&
    q.verificationSpec.expression.trim() &&
    typeof q.verificationSpec.expectedValue === "number" &&
    Array.isArray(q.options) &&
    typeof q.correctOptionIndex === "number"
  ) {
    const numCheck = verifyNumericalMcq({
      spec: q.verificationSpec,
      options: q.options,
      correctOptionIndex: q.correctOptionIndex,
    });
    programmaticCheck = {
      checked: true,
      passed: numCheck.passed,
      computedValue: numCheck.computedValue,
      expectedValue: q.verificationSpec.expectedValue,
      expression: q.verificationSpec.expression,
      unit: q.verificationSpec.unit,
    };
    if (!numCheck.passed && numCheck.reason) {
      issues.push(numCheck.reason);
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    sanitizedVisual,
    effectiveFormat,
    programmaticCheck,
  };
}

export interface BlindVerificationVerdict {
  index: number;
  isValid: boolean;
  solverOptionIndex: number | null;
  issues: string[];
}

export async function verifyQuestionsWithAI(params: {
  ai: GoogleGenAI;
  model: string;
  subjectName: string;
  questions: Array<{ index: number; question: CandidateQuestion; sanitizedVisual: VisualSpec | null }>;
  parseJsonSafe: <T>(raw: string) => T;
}): Promise<Map<number, BlindVerificationVerdict>> {
  const { ai, model, subjectName, questions, parseJsonSafe } = params;
  const resultMap = new Map<number, BlindVerificationVerdict>();
  if (questions.length === 0) return resultMap;

  // Strip correctOptionIndex & explanations so the critic solves completely independently!
  const blindPayload = questions.map(({ index, question, sanitizedVisual }) => ({
    index,
    questionType: question.questionType,
    topic: question.topic,
    prompt: question.prompt,
    options: question.questionType === "mcq" ? question.options : undefined,
    cqParts:
      question.questionType === "cq"
        ? (question.cqParts ?? []).map((p) => ({
            label: p.label,
            question: p.question,
            marks: p.marks,
          }))
        : undefined,
    visualSpec: sanitizedVisual ?? undefined,
  }));

  const prompt = `You are an independent, rigorous Physics/Chemistry/Math/Biology/ICT exam auditor verifying questions for "${subjectName}" (HSC / BUET / Medical admission standard).

For EACH question in the JSON list below, solve it INDEPENDENTLY from scratch (you are NOT shown the generator's answer).
Check strictly:
1. Are all given numbers, units, signs, equations, and conditions scientifically accurate and sufficient to solve uniquely?
2. Is there any ambiguity, missing constraint, contradictory data, or invented scientific claim?
3. If a visualSpec (diagram/graph/table/SVG) is attached, do its labels, coordinates, values, and relationships match the written question without contradicting it?
4. For MCQ: which option index (0, 1, 2, or 3) is the ONLY defensible correct answer? If 0 options or 2+ options could be correct, mark isValid = false!

Return ONLY valid JSON:
{
  "verdicts": [
    {
      "index": 0,
      "isValid": true,
      "solverOptionIndex": 2,
      "issues": []
    }
  ]
}

QUESTIONS TO AUDIT:
${JSON.stringify(blindPayload, null, 2)}`;

  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  });

  const parsed = parseJsonSafe<{ verdicts?: BlindVerificationVerdict[] }>(
    response.text ?? "{}"
  );

  for (const v of parsed.verdicts ?? []) {
    if (typeof v.index === "number") {
      resultMap.set(v.index, {
        index: v.index,
        isValid: Boolean(v.isValid),
        solverOptionIndex:
          typeof v.solverOptionIndex === "number" ? v.solverOptionIndex : null,
        issues: Array.isArray(v.issues) ? v.issues.map(String).filter(Boolean) : [],
      });
    }
  }

  return resultMap;
}
