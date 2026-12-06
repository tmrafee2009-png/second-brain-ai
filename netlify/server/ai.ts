import { GoogleGenAI } from "@google/genai";
import type {
  CqPart,
  CqPartScore,
  ExamDifficulty,
  ExplanationDetails,
  PresentationFormat,
  PresentationMode,
  VerificationMeta,
  VisualSpec,
} from "../../db/schema.js";
import {
  buildDifficultyRule,
  buildNoteExtractionPrompt,
  buildPresentationRule,
  VISUAL_SPEC_GUIDE,
} from "./prompts.js";
import {
  validateQuestionDeterministically,
  validateVisualSpec,
  verifyQuestionsWithAI,
  type CandidateQuestion,
  type ValidatedQuestion,
} from "./questionValidator.js";
import type { NumericalVerificationInput } from "./mathEval.js";

const ai = new GoogleGenAI({});
export const AI_MODEL = "gemini-3-flash-preview";

function parseJsonSafe<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const startObj = cleaned.indexOf("{");
    const startArr = cleaned.indexOf("[");
    const start =
      startObj === -1
        ? startArr
        : startArr === -1
          ? startObj
          : Math.min(startObj, startArr);
    const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error("AI returned malformed JSON");
  }
}

export interface NoteInput {
  id: number;
  title: string;
  chapter: string;
  content: string;
  keyPoints: string[];
  subjectNameBn?: string;
}

export type GeneratedQuestion = ValidatedQuestion;

export interface GeneratedExamPayload {
  title: string;
  questions: GeneratedQuestion[];
}

function normalizeExplanationDetails(
  raw: unknown,
  fallbackExplanation: string,
  presentationMode: PresentationMode
): ExplanationDetails {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const stepByStepSolution =
    typeof obj.stepByStepSolution === "string" && obj.stepByStepSolution.trim()
      ? obj.stepByStepSolution.trim()
      : fallbackExplanation;
  const whyCorrect =
    typeof obj.whyCorrect === "string" && obj.whyCorrect.trim()
      ? obj.whyCorrect.trim()
      : fallbackExplanation;
  const distractorAnalysis = Array.isArray(obj.distractorAnalysis)
    ? obj.distractorAnalysis
        .filter(
          (d): d is Record<string, unknown> =>
            Boolean(
              d &&
                typeof d === "object" &&
                typeof (d as Record<string, unknown>).optionIndex === "number" &&
                typeof (d as Record<string, unknown>).reason === "string"
            )
        )
        .map((d) => ({
          optionIndex: Number(d.optionIndex),
          reason: String(d.reason).trim(),
        }))
        .filter((d) => d.optionIndex >= 0 && d.optionIndex <= 3 && d.reason)
    : undefined;

  let explanationVisual: VisualSpec | null = null;
  if (presentationMode !== "text_only" && obj.explanationVisual) {
    const v = validateVisualSpec(obj.explanationVisual);
    if (v.valid && v.sanitized) {
      explanationVisual = v.sanitized;
    }
  }

  return {
    stepByStepSolution,
    whyCorrect,
    distractorAnalysis:
      distractorAnalysis && distractorAnalysis.length > 0 ? distractorAnalysis : undefined,
    formulaUsed:
      typeof obj.formulaUsed === "string" && obj.formulaUsed.trim()
        ? obj.formulaUsed.trim()
        : undefined,
    commonMistake:
      typeof obj.commonMistake === "string" && obj.commonMistake.trim()
        ? obj.commonMistake.trim()
        : undefined,
    explanationVisual,
  };
}

function normalizeCandidateQuestion(
  raw: Record<string, unknown>,
  subjectName: string,
  presentationMode: PresentationMode
): CandidateQuestion {
  const qType = raw.questionType === "cq" ? "cq" : "mcq";
  const rawFmt = String(raw.presentationFormat ?? "text").toLowerCase();
  const presentationFormat: PresentationFormat =
    rawFmt === "diagram" ||
    rawFmt === "graph" ||
    rawFmt === "equation" ||
    rawFmt === "mixed"
      ? rawFmt
      : "text";

  const baseExplanation = String(raw.explanation ?? "").trim();
  const explanationDetails = normalizeExplanationDetails(
    raw.explanationDetails,
    baseExplanation,
    presentationMode
  );
  const fullExplanation =
    baseExplanation || explanationDetails.stepByStepSolution || explanationDetails.whyCorrect;

  let visualSpec: VisualSpec | null = null;
  if (presentationMode !== "text_only" && raw.visualSpec) {
    const v = validateVisualSpec(raw.visualSpec);
    if (v.valid && v.sanitized) {
      visualSpec = v.sanitized;
    } else {
      // Keep raw visualSpec so deterministic validator catches mismatch if format claimed diagram/graph
      visualSpec = raw.visualSpec as VisualSpec;
    }
  }

  if (qType === "cq") {
    const labels: Array<"ক" | "খ" | "গ" | "ঘ"> = ["ক", "খ", "গ", "ঘ"];
    const defaultMarks = [1, 2, 3, 4];
    const rawParts = Array.isArray(raw.cqParts) ? raw.cqParts : [];
    const parts: CqPart[] = rawParts.slice(0, 4).map((item, idx) => {
      const p = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      return {
        label: labels[idx] ?? "ক",
        question: String(p.question ?? "").trim(),
        marks: Number(p.marks) || defaultMarks[idx] || 1,
        modelAnswer: String(p.modelAnswer ?? "").trim(),
      };
    });
    return {
      questionType: "cq",
      prompt: String(raw.prompt ?? "").trim(),
      cqParts: parts,
      explanation: fullExplanation,
      explanationDetails,
      presentationFormat,
      visualSpec,
      verificationSpec: null,
      topic: String(raw.topic ?? subjectName).trim() || subjectName,
      marks: parts.reduce((acc, p) => acc + p.marks, 0) || 10,
    };
  }

  const opts = Array.isArray(raw.options)
    ? raw.options.slice(0, 4).map((o) => String(o ?? "").trim())
    : ["", "", "", ""];
  while (opts.length < 4) opts.push("—");

  const idx =
    typeof raw.correctOptionIndex === "number" &&
    Number.isInteger(raw.correctOptionIndex) &&
    raw.correctOptionIndex >= 0 &&
    raw.correctOptionIndex <= 3
      ? raw.correctOptionIndex
      : -1;

  let verificationSpec: NumericalVerificationInput | null = null;
  if (raw.verificationSpec && typeof raw.verificationSpec === "object") {
    const vs = raw.verificationSpec as Record<string, unknown>;
    if (typeof vs.expression === "string" && typeof vs.expectedValue === "number") {
      const vars: Record<string, number> = {};
      if (vs.variables && typeof vs.variables === "object") {
        for (const [k, val] of Object.entries(vs.variables as Record<string, unknown>)) {
          if (typeof val === "number" && Number.isFinite(val)) {
            vars[k] = val;
          }
        }
      }
      verificationSpec = {
        expression: vs.expression,
        variables: vars,
        expectedValue: vs.expectedValue,
        unit: typeof vs.unit === "string" ? vs.unit : undefined,
        tolerance: typeof vs.tolerance === "number" ? vs.tolerance : undefined,
      };
    }
  }

  return {
    questionType: "mcq",
    prompt: String(raw.prompt ?? "").trim(),
    options: opts,
    correctOptionIndex: idx,
    explanation: fullExplanation,
    explanationDetails,
    presentationFormat,
    visualSpec,
    verificationSpec,
    topic: String(raw.topic ?? subjectName).trim() || subjectName,
    marks: 1,
  };
}

async function runValidationAndRegenerationLoop(params: {
  subjectName: string;
  notesText: string;
  candidates: CandidateQuestion[];
  difficulty: ExamDifficulty;
  language: "bn" | "en";
  presentationMode: PresentationMode;
  onStatus?: (msg: string) => void;
}): Promise<ValidatedQuestion[]> {
  const {
    subjectName,
    notesText,
    difficulty,
    language,
    presentationMode,
    onStatus,
  } = params;

  const MAX_ROUNDS = 2;
  const current = [...params.candidates];
  const finalResults: Array<ValidatedQuestion | null> = new Array(current.length).fill(null);

  for (let round = 0; round <= MAX_ROUNDS; round += 1) {
    const pendingIndices = current
      .map((_, i) => i)
      .filter((i) => finalResults[i] === null);

    if (pendingIndices.length === 0) break;

    onStatus?.(
      round === 0
        ? "প্রশ্নের গাণিতিক হিসাব, একক ও বৈজ্ঞানিক নির্ভুলতা যাচাই করা হচ্ছে..."
        : `সংশোধিত প্রশ্নগুলো পুনরায় যাচাই করা হচ্ছে (ধাপ ${round})...`
    );

    const detChecks = new Map<
      number,
      ReturnType<typeof validateQuestionDeterministically>
    >();
    const passedDetForAi: Array<{
      index: number;
      question: CandidateQuestion;
      sanitizedVisual: VisualSpec | null;
    }> = [];

    for (const idx of pendingIndices) {
      const q = current[idx];
      const det = validateQuestionDeterministically(q, presentationMode);
      detChecks.set(idx, det);
      if (det.valid) {
        passedDetForAi.push({
          index: idx,
          question: q,
          sanitizedVisual: det.sanitizedVisual,
        });
      }
    }

    // Layer 3: Independent blind AI verification
    let aiVerdicts = new Map<
      number,
      { index: number; isValid: boolean; solverOptionIndex: number | null; issues: string[] }
    >();
    let aiAuditFailed = false;

    if (passedDetForAi.length > 0) {
      try {
        aiVerdicts = await verifyQuestionsWithAI({
          ai,
          model: AI_MODEL,
          subjectName,
          questions: passedDetForAi,
          parseJsonSafe,
        });
      } catch (err) {
        console.warn("Blind AI verification failed, marking remaining as unverified:", err);
        aiAuditFailed = true;
      }
    }

    const rejected: Array<{ index: number; question: CandidateQuestion; reasons: string[] }> = [];

    for (const idx of pendingIndices) {
      const q = current[idx];
      const det = detChecks.get(idx)!;
      const reasons = [...det.issues];

      if (det.valid && !aiAuditFailed) {
        const verdict = aiVerdicts.get(idx);
        if (!verdict) {
          reasons.push("Independent solver did not return a verdict.");
        } else {
          if (!verdict.isValid) {
            reasons.push(
              ...(verdict.issues.length > 0
                ? verdict.issues
                : ["Independent solver flagged conceptual or sufficiency flaw."])
            );
          }
          if (
            q.questionType === "mcq" &&
            verdict.solverOptionIndex !== null &&
            verdict.solverOptionIndex !== q.correctOptionIndex
          ) {
            reasons.push(
              `Independent solver chose option index ${verdict.solverOptionIndex} instead of ${q.correctOptionIndex}.`
            );
          }
        }
      }

      if (reasons.length === 0 && !aiAuditFailed) {
        const meta: VerificationMeta = {
          method: det.programmaticCheck?.checked
            ? "programmatic_and_ai"
            : "ai_independent",
          programmaticCheck: det.programmaticCheck,
          regenerationAttempts: round,
        };
        finalResults[idx] = {
          ...q,
          presentationFormat: det.effectiveFormat,
          visualSpec: det.sanitizedVisual,
          explanationDetails: q.explanationDetails ?? null,
          verificationStatus: "verified",
          verificationMeta: meta,
        };
      } else if (round === MAX_ROUNDS || (det.valid && aiAuditFailed)) {
        const meta: VerificationMeta = {
          method: det.programmaticCheck?.checked
            ? "programmatic_and_ai"
            : "structural_only",
          programmaticCheck: det.programmaticCheck,
          issues:
            reasons.length > 0
              ? reasons
              : ["Independent AI verification unavailable due to API error."],
          regenerationAttempts: round,
        };
        finalResults[idx] = {
          ...q,
          presentationFormat: det.effectiveFormat,
          visualSpec: det.sanitizedVisual,
          explanationDetails: q.explanationDetails ?? null,
          verificationStatus: "unverified",
          verificationMeta: meta,
        };
      } else {
        rejected.push({ index: idx, question: q, reasons });
      }
    }

    if (rejected.length === 0 || round === MAX_ROUNDS) {
      break;
    }

    onStatus?.(
      `${rejected.length}টি প্রশ্নে অসঙ্গতি পাওয়ায় বাতিল করে নতুন নির্ভুল প্রশ্ন তৈরি করা হচ্ছে...`
    );

    try {
      const replacements = await regenerateRejectedQuestions({
        subjectName,
        notesText,
        rejected,
        difficulty,
        language,
        presentationMode,
      });

      for (let j = 0; j < rejected.length; j += 1) {
        const targetIndex = rejected[j].index;
        if (replacements[j]) {
          current[targetIndex] = replacements[j];
        }
      }
    } catch (err) {
      console.warn("Regeneration failed:", err);
      for (const rej of rejected) {
        const det = detChecks.get(rej.index)!;
        finalResults[rej.index] = {
          ...rej.question,
          presentationFormat: det.effectiveFormat,
          visualSpec: det.sanitizedVisual,
          explanationDetails: rej.question.explanationDetails ?? null,
          verificationStatus: "unverified",
          verificationMeta: {
            method: "structural_only",
            programmaticCheck: det.programmaticCheck,
            issues: rej.reasons,
            regenerationAttempts: round,
          },
        };
      }
      break;
    }
  }

  return finalResults.map((item, idx) => {
    if (item) return item;
    const q = current[idx];
    return {
      ...q,
      presentationFormat: q.presentationFormat ?? "text",
      visualSpec: q.visualSpec ?? null,
      explanationDetails: q.explanationDetails ?? null,
      verificationStatus: "unverified",
      verificationMeta: {
        method: "structural_only",
        issues: ["Validation incomplete"],
      },
    };
  });
}

async function regenerateRejectedQuestions(params: {
  subjectName: string;
  notesText: string;
  rejected: Array<{ index: number; question: CandidateQuestion; reasons: string[] }>;
  difficulty: ExamDifficulty;
  language: "bn" | "en";
  presentationMode: PresentationMode;
}): Promise<CandidateQuestion[]> {
  const { subjectName, notesText, rejected, difficulty, language, presentationMode } =
    params;

  const langRule =
    language === "en"
      ? "Write in clear academic English."
      : "Write in crisp, standard Bangladesh NCTB HSC Bangla (প্রমিত বাংলা).";

  const prompt = `You are repairing/replacing rejected exam questions for "${subjectName}".
${langRule}
${buildDifficultyRule(difficulty)}
${buildPresentationRule(presentationMode)}

Each item below was REJECTED by our mathematical & scientific auditor for the listed reasons.
Generate a clean, completely verified replacement question of the EXACT SAME "questionType" ("mcq" or "cq") for each rejected item, fixing all flaws (or replacing with a fresh unambiguous question grounded in the notes).
${presentationMode !== "text_only" ? VISUAL_SPEC_GUIDE : ""}

REJECTED ITEMS:
${JSON.stringify(
  rejected.map((r) => ({
    slot: r.index,
    questionType: r.question.questionType,
    topic: r.question.topic,
    flawedPrompt: r.question.prompt,
    rejectionReasons: r.reasons,
  })),
  null,
  2
)}

Return ONLY valid JSON:
{
  "questions": [ /* EXACTLY ${rejected.length} repaired/replacement questions in the same order */ ]
}

SAVED NOTES CONTEXT:
${notesText.slice(0, 8000)}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.3,
    },
  });

  const parsed = parseJsonSafe<{ questions?: Array<Record<string, unknown>> }>(
    response.text ?? "{}"
  );

  return (parsed.questions ?? []).map((q) =>
    normalizeCandidateQuestion(q, subjectName, presentationMode)
  );
}

export async function generateExamWithAI(params: {
  subjectName: string;
  notes: NoteInput[];
  examType: "mcq" | "cq" | "combined";
  mcqCount: number;
  cqCount: number;
  difficulty: ExamDifficulty;
  presentationMode?: PresentationMode;
  language: "bn" | "en";
  customFocus?: string;
  onStatus?: (msg: string) => void;
}): Promise<GeneratedExamPayload> {
  const {
    subjectName,
    notes,
    examType,
    mcqCount,
    cqCount,
    difficulty,
    presentationMode = "auto",
    language,
    customFocus,
    onStatus,
  } = params;

  const langRule =
    language === "en"
      ? "Write all questions, options, stems, model answers, and explanations in clear academic English (Bangladesh HSC English standard)."
      : "Write all questions, উদ্দীপক (stems), options, model answers, and explanations in crisp, standard Bangladesh NCTB HSC Bangla (প্রমিত বাংলা). Keep mathematical symbols, chemical formulas, SI units, and standard scientific terms crisp and accurate (e.g., √, ², α, ∇, H₂SO₄, m/s).";

  const notesText = notes
    .map(
      (n) =>
        `--- [নোট #${n.id}] (${n.subjectNameBn ?? subjectName} | ${n.chapter}) ---\nশিরোনাম: ${n.title}\nমূল পয়েন্ট: ${n.keyPoints.join(" ; ")}\nবিস্তারিত তথ্য:\n${n.content.slice(0, 3500)}`
    )
    .join("\n\n");

  const actualMcq = examType === "cq" ? 0 : mcqCount;
  const actualCq = examType === "mcq" ? 0 : cqCount;

  const prompt = `You are an expert Bangladesh NCTB HSC / BUET / Medical Science question setter preparing a personalized, rigorously verified exam for Rafee from his Second Brain notes.

SUBJECT: ${subjectName}
${langRule}
${buildDifficultyRule(difficulty)}
${buildPresentationRule(presentationMode)}
${customFocus ? `STUDENT'S EXTRA FOCUS REQUEST: ${customFocus}` : ""}

REQUIRED QUESTIONS:
- Generate EXACTLY ${actualMcq} MCQ questions (questionType: "mcq", marks: 1 each)
- Generate EXACTLY ${actualCq} CQ (সৃজনশীল) questions (questionType: "cq", marks: 10 each)
- Ground questions in Rafee's notes below (create fresh numerical values, experimental setups, or multi-concept applications of the formulas/principles in his notes; NEVER invent non-existent scientific laws or constants).
- Avoid repetitive templates; test genuine conceptual insight, graph/diagram reading (where appropriate), unit consistency, and multi-step reasoning.

${presentationMode !== "text_only" ? VISUAL_SPEC_GUIDE : ""}

FOR EACH MCQ:
- "questionType": "mcq"
- "presentationFormat": "text" | "diagram" | "graph" | "equation" | "mixed"
- "visualSpec": null (when "text" or "equation") OR a valid VisualSpec matching "prompt" exactly
- "prompt": Clear, unambiguous question containing ALL needed data & conditions
- "options": Array of EXACTLY 4 distinct options (do NOT prefix with ক/খ/গ/ঘ; ensure NO duplicate values)
- "correctOptionIndex": integer 0, 1, 2, or 3 (MUST be uniquely and indisputably correct)
- "verificationSpec": For ANY numerical calculation MCQ, provide:
  { "expression": "valid math expression using + - * / ^ sqrt sin cos tan sind cosd tand ln log10 exp abs pi", "variables": { "u": 20, "t": 2 }, "expectedValue": 40, "unit": "m", "tolerance": 0.02 }
  (Omit or set null for non-numerical conceptual MCQs)
- "explanation": Concise 2-4 sentence summary
- "explanationDetails": {
    "stepByStepSolution": "Full step-by-step derivation/reasoning with formulas and units",
    "whyCorrect": "Conceptual explanation of why the correct option is right",
    "distractorAnalysis": [
      { "optionIndex": 0, "reason": "Why option 0 is wrong (for every non-correct option)" }
    ],
    "formulaUsed": "Core equation(s) or principle used",
    "commonMistake": "Classic student trap / sign / unit mistake to avoid",
    "explanationVisual": null
  }
- "topic": Short chapter/subtopic label (3-6 words)
- "marks": 1

FOR EACH CQ (সৃজনশীল - ১০ নম্বর):
- "questionType": "cq"
- "presentationFormat": "text" | "diagram" | "graph" | "equation" | "mixed"
- "visualSpec": null OR a valid VisualSpec illustrating the উদ্দীপক
- "prompt": Rich, realistic HSC/admission-caliber উদ্দীপক (stem with complete numerical/scientific data)
- "cqParts": Array of EXACTLY 4 objects in order:
  1. { "label": "ক", "question": "জ্ঞানমূলক প্রশ্ন", "marks": 1, "modelAnswer": "সঠিক ১-২ বাক্যের আদর্শ উত্তর" }
  2. { "label": "খ", "question": "অনুধাবনমূলক প্রশ্ন", "marks": 2, "modelAnswer": "২ প্যারায় জ্ঞান + ব্যাখ্যাসহ আদর্শ উত্তর" }
  3. { "label": "গ", "question": "প্রয়োগমূলক প্রশ্ন (উদ্দীপক নির্ভর)", "marks": 3, "modelAnswer": "ধাপে ধাপে সূত্র, মান বসানো ও এককসহ সম্পূর্ণ আদর্শ উত্তর" }
  4. { "label": "ঘ", "question": "উচ্চতর দক্ষতামূলক প্রশ্ন (উদ্দীপক বিশ্লেষণ ও মতামত)", "marks": 4, "modelAnswer": "গাণিতিক/তাত্ত্বিক বিশ্লেষণ ও সুস্পষ্ট সিদ্ধান্তসহ সম্পূর্ণ আদর্শ উত্তর" }
- "explanation": Concise marking rubric for the examiner
- "explanationDetails": {
    "stepByStepSolution": "Complete solution guide for গ & ঘ",
    "whyCorrect": "Core conceptual takeaways",
    "commonMistake": "Common pitfalls students make in গ & ঘ"
  }
- "topic": Short chapter/subtopic label
- "marks": 10

Return ONLY a valid JSON object matching this exact structure:
{
  "title": "Concise exam title in ${language === "en" ? "English" : "Bangla"}",
  "questions": [ ... ]
}

RAFEE'S SAVED NOTES:
${notesText}`;

  onStatus?.("AI প্রশ্নপত্র ও ধাপে ধাপে সমাধান তৈরি করছে...");

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.35,
    },
  });

  const text = response.text ?? "";
  const parsed = parseJsonSafe<{
    title?: string;
    questions?: Array<Record<string, unknown>>;
  }>(text);

  if (!parsed?.questions || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error("Could not generate valid exam questions from the provided notes.");
  }

  const candidates = parsed.questions.map((q) =>
    normalizeCandidateQuestion(q, subjectName, presentationMode)
  );

  const validated = await runValidationAndRegenerationLoop({
    subjectName,
    notesText,
    candidates,
    difficulty,
    language,
    presentationMode,
    onStatus,
  });

  return {
    title: parsed.title || `${subjectName} — মডেল টেস্ট`,
    questions: validated,
  };
}

export interface CqGradeResult {
  questionId: number;
  earnedMarks: number;
  aiFeedback: string;
  cqPartScores: Record<string, CqPartScore>;
}

export async function gradeExamWithAI(params: {
  subjectName: string;
  language: "bn" | "en";
  mcqSummary: { total: number; correct: number; wrongTopics: string[] };
  cqSubmissions: Array<{
    questionId: number;
    prompt: string;
    cqParts: CqPart[];
    userAnswers: Record<string, string>;
  }>;
}): Promise<{ cqGrades: CqGradeResult[]; overallSummary: string }> {
  const { subjectName, language, mcqSummary, cqSubmissions } = params;

  const langInstruction =
    language === "en"
      ? "Write all feedback and summary in clear, encouraging English."
      : "Write all feedback and overall summary in warm, encouraging, precise Bangladesh HSC examiner Bangla (প্রমিত বাংলা), addressing the student as রাফি (Rafee).";

  const prompt = `You are a strict yet supportive Dhaka Education Board HSC 2027 Science examiner grading Rafee's exam script for "${subjectName}".
${langInstruction}

MCQ PERFORMANCE:
- Total MCQs: ${mcqSummary.total}
- Correct MCQs: ${mcqSummary.correct}
- Topics missed in MCQ: ${mcqSummary.wrongTopics.length > 0 ? mcqSummary.wrongTopics.join(", ") : "None"}

CQ (সৃজনশীল) SUBMISSIONS TO GRADE:
${
  cqSubmissions.length === 0
    ? "No CQ questions in this exam."
    : JSON.stringify(
        cqSubmissions.map((c) => ({
          questionId: c.questionId,
          stem: c.prompt,
          parts: c.cqParts.map((p) => ({
            label: p.label,
            question: p.question,
            maxMarks: p.marks,
            modelAnswer: p.modelAnswer,
            studentAnswer: (c.userAnswers?.[p.label] ?? "").trim() || "(উত্তর লেখা হয়নি / Blank)",
          })),
        })),
        null,
        2
      )
}

GRADING RULES FOR CQ:
- If a part is blank or says "(উত্তর লেখা হয়নি / Blank)", award 0 marks and briefly tell Rafee what key concept/formula to write next time.
- Award fair partial credit (in 0.5 increments, e.g., 0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4) strictly within [0, maxMarks] based on HSC board marking standards (formula, steps, units, conceptual clarity).
- Sum the 4 parts accurately into earnedMarks.
- Write a helpful overallSummary (3-4 sentences) praising strengths and listing the exact weak topics Rafee should revise in his Second Brain.

Return ONLY valid JSON:
{
  "cqGrades": [
    {
      "questionId": 123,
      "earnedMarks": 7.5,
      "aiFeedback": "Overall concise remark for this CQ",
      "cqPartScores": {
        "ক": { "marks": 1, "maxMarks": 1, "feedback": "..." },
        "খ": { "marks": 1.5, "maxMarks": 2, "feedback": "..." },
        "গ": { "marks": 2.5, "maxMarks": 3, "feedback": "..." },
        "ঘ": { "marks": 2.5, "maxMarks": 4, "feedback": "..." }
      }
    }
  ],
  "overallSummary": "..."
}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.25,
    },
  });

  const parsed = parseJsonSafe<{
    cqGrades: CqGradeResult[];
    overallSummary: string;
  }>(response.text ?? "{}");

  return {
    cqGrades: Array.isArray(parsed.cqGrades) ? parsed.cqGrades : [],
    overallSummary:
      parsed.overallSummary ||
      "পরীক্ষা সম্পন্ন হয়েছে! ভুল উত্তরগুলোর ব্যাখ্যা দেখে আবার অনুশীলন করো।",
  };
}

export interface ExtractableFileInput {
  base64Data: string;
  mimeType: string;
  fileName?: string;
}

export interface ExtractedNotePayload {
  title: string;
  chapter: string;
  content: string;
  keyPoints: string[];
  tags: string[];
  uncertainties: string[];
  visuals: VisualSpec[];
}

function sanitizeExtractedVisuals(rawVisuals: unknown): VisualSpec[] {
  if (!Array.isArray(rawVisuals)) return [];
  const valid: VisualSpec[] = [];
  for (const item of rawVisuals.slice(0, 3)) {
    const res = validateVisualSpec(item);
    if (res.valid && res.sanitized) {
      valid.push(res.sanitized);
    }
  }
  return valid;
}

export async function extractNoteFromFilesWithAI(params: {
  files: ExtractableFileInput[];
  subjectName: string;
}): Promise<ExtractedNotePayload> {
  const hasPdf = params.files.some((f) => f.mimeType === "application/pdf");
  const prompt = buildNoteExtractionPrompt({
    subjectName: params.subjectName,
    fileCount: params.files.length,
    hasPdf,
    isHandwrittenOrMulti: params.files.length > 1 || !hasPdf,
  });

  const fileParts = params.files.flatMap((file, idx) => {
    const label = file.mimeType === "application/pdf" ? "PDF Document" : "Page/Image";
    const namePart = file.fileName ? ` (${file.fileName})` : "";
    return [
      {
        text: `--- Source ${idx + 1} of ${params.files.length}${namePart} [${label}] ---`,
      },
      {
        inlineData: {
          data: file.base64Data,
          mimeType: file.mimeType,
        },
      },
    ];
  });

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: [
      {
        role: "user",
        parts: [...fileParts, { text: prompt }],
      },
    ],
    config: {
      responseMimeType: "application/json",
      temperature: 0.15,
    },
  });

  const parsed = parseJsonSafe<Partial<ExtractedNotePayload>>(response.text ?? "{}");

  return {
    title: parsed.title?.trim() || (hasPdf ? "PDF থেকে সংগৃহীত নোট" : "স্ক্যান করা নোট"),
    chapter: parsed.chapter?.trim() || "সাধারণ অধ্যায়",
    content: parsed.content?.trim() || "",
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map(String).filter(Boolean).slice(0, 8)
      : [],
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.map(String).filter(Boolean).slice(0, 5)
      : [hasPdf ? "PDF নোট" : "ছবি থেকে নোট"],
    uncertainties: Array.isArray(parsed.uncertainties)
      ? parsed.uncertainties.map(String).filter(Boolean).slice(0, 8)
      : [],
    visuals: sanitizeExtractedVisuals(parsed.visuals),
  };
}

export async function synthesizeCombinedNoteWithAI(params: {
  subjectName: string;
  parts: ExtractedNotePayload[];
}): Promise<ExtractedNotePayload> {
  const combinedInput = params.parts
    .map(
      (p, idx) =>
        `=== Batch ${idx + 1} ===\nTitle: ${p.title}\nChapter: ${p.chapter}\nContent:\n${p.content}\nKeyPoints: ${p.keyPoints.join(" | ")}\nUncertainties: ${p.uncertainties.join(" | ")}`
    )
    .join("\n\n");

  const existingVisuals = params.parts.flatMap((p) => p.visuals);

  const prompt = `You are merging ${params.parts.length} sequential extracted note batches into ONE single, coherent, deduplicated HSC 2027 Bangla Science study note for "${params.subjectName}".

RULES:
- Preserve page/section continuity across all batches.
- Remove duplicate explanations or repeated headings while retaining every unique formula, equation, constant, definition, and table.
- Preserve ALL uncertainty flags (⚠️ [অস্পষ্ট অংশ: ...]) and do NOT invent missing information.
- Keep numbered structure, clear headings, and Markdown tables where useful.

Return ONLY valid JSON:
{
  "title": "Unified concise Bangla title",
  "chapter": "Chapter name in Bangla",
  "content": "Merged, deduplicated study note",
  "keyPoints": ["3 to 8 key points in Bangla"],
  "tags": ["2 to 5 short Bangla tags"],
  "uncertainties": ["Preserved uncertainty notes if any"]
}

EXTRACTED BATCHES:
${combinedInput}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.2,
    },
  });

  const parsed = parseJsonSafe<Partial<ExtractedNotePayload>>(response.text ?? "{}");
  return {
    title: parsed.title?.trim() || params.parts[0]?.title || "স্ক্যান করা নোট",
    chapter: parsed.chapter?.trim() || params.parts[0]?.chapter || "সাধারণ অধ্যায়",
    content:
      parsed.content?.trim() ||
      params.parts.map((p) => p.content).filter(Boolean).join("\n\n"),
    keyPoints: Array.isArray(parsed.keyPoints)
      ? parsed.keyPoints.map(String).filter(Boolean).slice(0, 8)
      : Array.from(new Set(params.parts.flatMap((p) => p.keyPoints))).slice(0, 8),
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.map(String).filter(Boolean).slice(0, 5)
      : Array.from(new Set(params.parts.flatMap((p) => p.tags))).slice(0, 5),
    uncertainties: Array.isArray(parsed.uncertainties)
      ? parsed.uncertainties.map(String).filter(Boolean).slice(0, 8)
      : Array.from(new Set(params.parts.flatMap((p) => p.uncertainties))),
    visuals: existingVisuals.slice(0, 3),
  };
}

export async function extractNoteFromImageWithAI(params: {
  base64Data: string;
  mimeType: string;
  subjectName: string;
}) {
  return extractNoteFromFilesWithAI({
    files: [{ base64Data: params.base64Data, mimeType: params.mimeType }],
    subjectName: params.subjectName,
  });
}

export async function polishNoteWithAI(params: {
  subjectName: string;
  title: string;
  content: string;
}): Promise<{
  keyPoints: string[];
  tags: string[];
  polishedContent: string;
  visuals: VisualSpec[];
}> {
  const prompt = `You are Rafee's HSC 2027 Science (Bangla Version) Second Brain AI organizer.
Subject: ${params.subjectName}
Title: ${params.title}
Raw Note:
${params.content}

Clean up and structure this note cleanly for HSC board exam revision (do NOT remove any facts, formulas, ⚠️ [অস্পষ্ট অংশ: ...] flags, or details — only improve clarity, formatting, and organization in Bangla).
Extract the 3-6 most exam-important keyPoints and 2-5 concise Bangla tags.
Optionally include 0-1 educational VisualSpec in "visuals" ONLY if a diagram, graph, flowchart, or comparison table genuinely clarifies the concept (never force a diagram!).

${VISUAL_SPEC_GUIDE}

Return ONLY valid JSON:
{
  "polishedContent": "...",
  "keyPoints": ["..."],
  "tags": ["..."],
  "visuals": []
}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.25,
    },
  });

  const parsed = parseJsonSafe<{
    polishedContent: string;
    keyPoints: string[];
    tags: string[];
    visuals?: unknown;
  }>(response.text ?? "{}");

  return {
    polishedContent: parsed.polishedContent || params.content,
    keyPoints: Array.isArray(parsed.keyPoints) ? parsed.keyPoints.slice(0, 6) : [],
    tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 5) : [],
    visuals: sanitizeExtractedVisuals(parsed.visuals),
  };
}

export async function generateFlashcardsWithAI(params: {
  subjectName: string;
  notes: NoteInput[];
  count: number;
}): Promise<
  Array<{ cardType: "gyanmulok" | "onudhabon" | "formula"; front: string; back: string }>
> {
  const notesText = params.notes
    .map((n) => `[${n.chapter}] ${n.title}\n${n.content.slice(0, 2500)}`)
    .join("\n\n");

  const prompt = `Generate EXACTLY ${params.count} high-yield HSC 2027 Science Bangla Version revision flashcards strictly from Rafee's notes below.
Subject: ${params.subjectName}
Mix these 3 card types:
- "gyanmulok" (১ নম্বরের জ্ঞানমূলক প্রশ্ন ও সংক্ষিপ্ত উত্তর)
- "onudhabon" (২ নম্বরের অনুধাবনমূলক প্রশ্ন ও ২-৩ বাক্যের স্পষ্ট উত্তর)
- "formula" (গুরুত্বপূর্ণ সূত্র, শর্ত বা সমীকরণ)

Return ONLY valid JSON:
{
  "cards": [
    { "cardType": "gyanmulok", "front": "প্রশ্ন", "back": "উত্তর" }
  ]
}

NOTES:
${notesText}`;

  const response = await ai.models.generateContent({
    model: AI_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.4,
    },
  });

  const parsed = parseJsonSafe<{
    cards: Array<{ cardType: string; front: string; back: string }>;
  }>(response.text ?? "{}");

  return (parsed.cards ?? []).map((c) => ({
    cardType:
      c.cardType === "onudhabon" || c.cardType === "formula"
        ? c.cardType
        : "gyanmulok",
    front: String(c.front ?? ""),
    back: String(c.back ?? ""),
  }));
}

export async function createTutorStream(params: {
  history: Array<{ role: "user" | "assistant"; content: string }>;
  userMessage: string;
  notes: NoteInput[];
  subjectName?: string;
}) {
  const notesContext =
    params.notes.length > 0
      ? params.notes
          .map(
            (n) =>
              `[নোট #${n.id} | ${n.subjectNameBn ?? params.subjectName ?? "সাধারণ"} | ${n.chapter}] ${n.title}\n${n.content.slice(0, 2200)}`
          )
          .join("\n\n")
      : "এখনও কোনো নোট নির্বাচিত হয়নি — তবে সাধারণ HSC 2027 বিজ্ঞান সিলেবাস অনুসারে সাহায্য করো।";

  const systemInstruction = `তুমি রাফির (Rafee) ব্যক্তিগত "Second Brain AI" টিউটর। রাফি বাংলাদেশের ২০২৭ সালের HSC বিজ্ঞান বিভাগের (বাংলা ভার্সন) একজন পরীক্ষার্থী।

তোমার কাজের ধরন:
১. সবসময় প্রমিত, স্পষ্ট ও সহজবোধ্য বাংলায় উত্তর দাও (তবে রাফি ইংরেজি ১ম/২য় পত্র বা ইংরেজিতে প্রশ্ন করলে ইংরেজিতে উত্তর দাও)।
২. রাফির সংরক্ষিত নোটগুলোকে সর্বোচ্চ অগ্রাধিকার দাও। কোনো নোট থেকে তথ্য নিলে উত্তরে [নোট #ID] উল্লেখ করো।
৩. পদার্থবিজ্ঞান, রসায়ন, উচ্চতর গণিত, জীববিজ্ঞান ও ICT-এর সূত্র, একক, গাণিতিক ধাপ এবং বোর্ড পরীক্ষার কৌশল পরিষ্কারভাবে বুলেট পয়েন্ট ও ধাপ আকারে দেখাও।
৪. রাফি চাইলে সাথে সাথে কুইজ, ২ নম্বরের অনুধাবনমূলক বা ৪ নম্বরের উচ্চতর দক্ষতার ব্যাখ্যা, অথবা মনে রাখার ছন্দ/টেকনিক তৈরি করে দাও।
৫. উত্তর অযথা দীর্ঘ না করে পরীক্ষামুখী, গোছানো ও নির্ভুল রাখো।

রাফির প্রাসঙ্গিক সংরক্ষিত নোটসমূহ:
${notesContext}`;

  const contents = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    })),
    {
      role: "user" as const,
      parts: [{ text: params.userMessage }],
    },
  ];

  return ai.models.generateContentStream({
    model: AI_MODEL,
    contents,
    config: {
      systemInstruction,
      temperature: 0.45,
    },
  });
}
